// The Snow Globes screen (the shop; "case" in code and on the server): every skin comes from a globe
// bought with coins. Shows what's inside with the odds, opens one on the server (it rolls; see
// open_case in schema.sql), then the 3D globe moves to the centre, shakes, cracks (each crack
// can light it up a rarity), goes silent and bursts to show what you got. Duplicates turn back into coins.
import { CASES } from './config.ts';
import { CASE_POOL, FINISHES, finishKey, finishOf, trailCss, type Finish, type FinishId, type CategoryId, type PoolItem, type Rarity } from './cosmetics.ts';
import { trailPic } from './trailShapes.ts';
import { partThumb } from './render/thumbs.ts';
import { COIN } from './coins.ts';
import type { Shop } from './shop.ts';
import type { Sound } from './audio.ts';
import { Globe3D, openingTime, type GlobeCrack, type GlobeOpening } from './render/globe3d.ts';
import { Prize3D } from './render/prize3d.ts';
import * as online from './net/online.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const fmt = (n: number) => n.toLocaleString('en-US');
const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
/** Crack/flash colour per rarity (matches the rarity colours in style.css). */
const RARITY_COLOUR: Record<Rarity, number> = { common: 0xdfe8f5, rare: 0x1e8fff, epic: 0x9b4fe0, legendary: 0xe0a000 };

/** Chance of each rarity (only rarities that have items in the pool), 0…1. epic: in an Epic globe. */
export function caseOdds(epic = false): { rarity: Rarity; chance: number; count: number }[] {
  const live = RARITIES.map((r) => ({ rarity: r, w: CASES.odds[r], count: CASE_POOL.filter((p) => p.item.rarity === r).length })).filter((x) => x.w > 0 && x.count > 0 && (!epic || x.rarity === 'epic' || x.rarity === 'legendary'));
  const total = live.reduce((n, x) => n + x.w, 0);
  return live.map((x) => ({ rarity: x.rarity, chance: x.w / total, count: x.count }));
}

export interface CasesHooks {
  shop: Shop;
  sound: Sound;
  balance(): number | null;
  /** The server told us the new balance. */
  setBalance(c: number | null): void;
  /** Wear a new item at once ("Equip"). */
  equip(cat: CategoryId, item: string, finish: FinishId | null): void;
}

export interface CasesUI {
  /** epic: show the Epic globe (left out: that one if you have one waiting). */
  open(epic?: boolean): void;
  /** True while a globe opens or the prize is up (keys go to it). */
  readonly busy: boolean;
  /** The balance changed elsewhere (redraw the button). */
  refresh(): void;
  /** Space/Enter: skip to the burst, or close the prize. */
  key(code: string): boolean;
}

/** A tile picture: the gear model, or a strip for trails. */
function tile(p: PoolItem, big = false): string {
  const pic = p.cat.id === 'trail'
    ? trailPic({ item: p.item.id, colour: p.item.colours ? p.cat.colours[1] ?? p.cat.colours[0] : null })
    : `<img alt="" data-thumb="${p.key}" />`;
  return `<div class="case-tile ${p.item.rarity}${big ? ' big' : ''}"><div class="pic">${pic}</div><b>${esc(p.item.name)}</b><span>${esc(p.cat.name)}</span></div>`;
}
function fillThumbs(root: Element): void {
  root.querySelectorAll<HTMLImageElement>('img[data-thumb]').forEach((img) => {
    const p = CASE_POOL.find((x) => x.key === img.dataset.thumb);
    if (p) void partThumb(p.cat.id, p.item.id, p.cat.materials, null, finishOf(img.dataset.finish as FinishId)?.id ?? null).then((url) => (img.src = url));
  });
}

export function setupCases(h: CasesHooks): CasesUI {
  const { shop, sound } = h;
  let spinning = false;
  let prizeUp = false;
  let note = '';
  let epic = false; // the Epic globe is picked
  const price = () => (epic ? CASES.epicPrice : CASES.price);
  const waiting = () => (epic ? shop.epic : shop.free); // free ones of this kind
  // Whether you can open cases: unknown until the server answers (the balance can arrive after the
  // screen opens), 'name' if you have no leaderboard name, 'offline' if the server can't be reached.
  let account: 'loading' | 'ok' | 'name' | 'offline' = 'loading';

  // The 3D snow globe (render/globe3d.ts): made the first time the screen opens, drawn only while it's open.
  let globe3d: Globe3D | null = null;
  const globe = () => (globe3d ??= new Globe3D($('globe-canvas') as HTMLCanvasElement));
  // The prize as a 3D model you can spin; null if the browser can't give us another canvas (a picture then).
  let prize3d: Prize3D | null | undefined;
  let spun = false; // has dragged a prize this visit (hides the hint)
  const prizeView = (): Prize3D | null => {
    if (prize3d === undefined) {
      try {
        prize3d = new Prize3D(() => {
          spun = true;
          prize.querySelector('.prize-hint')?.classList.add('gone');
        });
      } catch {
        prize3d = null;
      }
    }
    return prize3d;
  };
  const prize = $('case-prize');
  const section = $('cases');
  const globeBox = $('globe');

  const kinds = $('cases-kinds');
  kinds.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-k]');
    if (!b || spinning || prizeUp || epic === (b.dataset.k === 'epic')) return;
    epic = !epic;
    note = '';
    $('cases-pool').scrollTop = 0;
    render();
  });
  function render(): void {
    section.classList.toggle('epic', epic);
    globe3d?.setEpic(epic);
    kinds.innerHTML = [false, true].map((k) => {
      const n = k ? shop.epic : shop.free;
      return `<button type="button" data-k="${k ? 'epic' : 'snow'}" class="${k === epic ? 'on' : ''}" aria-pressed="${k === epic}"><b>${k ? 'Epic globe' : 'Snow globe'}</b><small>${n > 0 ? `${n} free` : COIN + fmt(k ? CASES.epicPrice : CASES.price)}</small></button>`;
    }).join('');
    const odds = caseOdds(epic);
    const have = CASE_POOL.filter((p) => shop.owned.has(p.key)).length;
    $('cases-odds').innerHTML = odds.map((o) =>
      `<div class="odds-row ${o.rarity}"><i></i><b>${o.rarity}</b><span>${o.count} ${o.count === 1 ? 'item' : 'items'}</span><em>${(o.chance * 100).toFixed(o.chance < 0.1 ? 1 : 0)}%</em></div>`).join('') +
      `<div class="odds-row finish"><i></i><b>Special finish</b><span class="fins">${FINISHES.map((f) => `<u title="${f.name}" style="background:${f.css}"></u>`).join('')}</span><em>${Math.round(CASES.finishChance * 100)}%</em></div>`;
    const fins = CASE_POOL.reduce((n, p) => n + FINISHES.filter((f) => shop.owned.has(finishKey(p.cat.id, p.item.id, f.id))).length, 0);
    $('cases-count').textContent = `${have} of ${CASE_POOL.length} collected${fins ? ` · ${fins} ${fins === 1 ? 'finish' : 'finishes'}` : ''}`;
    const order = (p: PoolItem) => RARITIES.indexOf(p.item.rarity);
    const pool = CASE_POOL.filter((p) => odds.some((o) => o.rarity === p.item.rarity)).sort((a, b) => order(b) - order(a));
    $('cases-pool').innerHTML = pool.map((p) => {
      const own = shop.owned.has(p.key);
      return `<div class="pool-item ${p.item.rarity} ${own ? 'own' : ''}" title="${esc(p.item.name)} · ${p.item.rarity}">${tile(p)}${own ? '<i class="tick">✓</i>' : ''}<span class="fins">${FINISHES.filter((f) => shop.owned.has(finishKey(p.cat.id, p.item.id, f.id))).map((f) => `<u title="${f.name}" style="background:${f.css}"></u>`).join('')}</span></div>`;
    }).join('');
    fillThumbs($('cases-pool'));
    const good = odds.reduce((n, o) => n + (o.rarity === 'epic' || o.rarity === 'legendary' ? o.chance : 0), 0);
    $('cases-chance').textContent = epic ? 'Every time' : `${Math.round(good * 100)}% chance`;
    const bal = h.balance();
    if (bal !== null) account = 'ok';
    const cta = $('cases-open') as HTMLButtonElement;
    const short = bal === null || waiting() > 0 ? 0 : price() - bal;
    cta.disabled = spinning || bal === null || short > 0;
    cta.innerHTML = bal !== null
      ? short > 0 ? `<span>${fmt(short)} MORE COINS</span>` : `<span>SHAKE</span><kbd class="price">${waiting() > 0 ? 'FREE' : COIN + fmt(price())}</kbd>`
      : `<span>${account === 'name' ? 'PICK A NAME FIRST' : account === 'offline' ? 'OFFLINE' : 'LOADING…'}</span>`;
    $('cases-note').textContent = note || (account === 'name' ? 'Coins live on your leaderboard name: pick one on the leaderboard.'
      : account === 'offline' ? "Can't reach the server right now." : epic ? 'Always epic or legendary. No duplicates until you own every one of that rarity.' : 'Every skin comes from a snow globe. Duplicates turn back into coins.');
  }

  async function openCase(): Promise<void> {
    if (spinning || prizeUp) return;
    spinning = true;
    note = '';
    render();
    section.dataset.opening = ''; // the globe glides to the centre while the server rolls
    const r = await shop.openCase(epic);
    if (!r || !r.ok) {
      spinning = false;
      delete section.dataset.opening;
      if (r && r.coins !== undefined) h.setBalance(r.coins);
      note = !r ? "Couldn't reach the server. Try again." : r.error === 'name' ? 'Pick a name on the leaderboard first.' : r.error === 'coins' ? 'Not enough coins.' : "The server has no snow globe contents yet (run supabase/shop.sql in Supabase).";
      render();
      return;
    }
    const won = CASE_POOL.find((p) => p.key === r.item);
    if (!won) {
      spinning = false;
      delete section.dataset.opening;
      note = 'Got an item this version of the game doesn\'t know. Refresh the page.';
      render();
      return;
    }
    h.setBalance(r.coins - r.refund); // the globe is paid; a duplicate's refund lands with the prize
    sound.purchase();
    // Shake (rattling), crack, crack, crack, silence, burst; the prize card comes out of the burst.
    const rar = won.item.rarity;
    const fin = finishOf(r.finish as FinishId | null);
    const level = RARITIES.indexOf(rar);
    prizeView()?.load(won, fin?.id ?? null).catch(() => {}); // ready by the time the glass bursts
    // Every crack can light it up a rarity: white, blue, purple, gold. A special finish gets a crack of its own.
    const cracks: GlobeCrack[] = Array.from({ length: Math.max(3, level + 1) }, (_, i) => {
      const l = Math.min(i, level);
      return { wait: CASES.crackWait[i], colour: RARITY_COLOUR[RARITIES[l]], level: l, up: i > 0 && l === i };
    });
    if (fin) cracks.push({ wait: CASES.finishWait, colour: fin.glow, level: Math.max(2, level), up: true });
    glowUp(0, cracks[0].colour);
    let rattle = 0;
    const shakeRattle = (ms: number) => {
      rattle = window.setTimeout(() => {
        sound.reelTick();
        shakeRattle(Math.max(55, ms * 0.93));
      }, ms);
    };
    shakeRattle(160);
    const best = Math.max(level, fin ? 2 : 0);
    const show: GlobeOpening = {
      shake: CASES.shakeTime,
      cracks,
      settle: CASES.settle,
      hush: CASES.hush[best],
      onCrack: (i) => {
        clearTimeout(rattle);
        sound.crack(i);
        if (!cracks[i].up) return;
        sound.globeStep(cracks[i].level);
        glowUp(cracks[i].level, cracks[i].colour);
        jolt('step');
      },
      quick: best > 0 ? { crack: CASES.skipCrack, settle: CASES.skipSettle, hush: CASES.skipHush[best] } : null,
      onHush: (ms) => {
        sound.globeQuiet();
        sound.heartbeat();
        if (ms > 550) setTimeout(() => spinning && !section.hasAttribute('data-revealed') && sound.heartbeat(1.3), ms * 0.55);
      },
      onBurst: () => {
        clearTimeout(rattle);
        sound.globeQuiet();
        sound.shatter();
        const last = cracks[cracks.length - 1];
        glowUp(last.level, last.colour); // (skipped: it hadn't got there yet)
        globeBox.classList.remove('flash');
        void globeBox.offsetWidth;
        globeBox.classList.add('flash');
        jolt(last.level > 1 ? 'big' : 'small');
        section.dataset.revealed = ''; // the broken globe fades away; the item takes its place
        setTimeout(() => showPrize(won, r.duplicate, r.refund, r.coins, fin, r.had ?? false), 200);
      },
    };
    sound.globeRise(openingTime(show) - show.hush / 1000);
    globe().play(show);
  }

  /** The light the globe throws on the whole screen. */
  function glowUp(level: number, colour: number): void {
    section.style.setProperty('--glow', hex(colour));
    globeBox.style.setProperty('--rc', hex(colour));
    section.dataset.level = String(level);
  }
  /** Knock the picture about for a moment. */
  function jolt(kind: 'step' | 'small' | 'big'): void {
    globeBox.dataset.jolt = '';
    void globeBox.offsetWidth;
    globeBox.dataset.jolt = kind;
  }

  function showPrize(won: PoolItem, dup: boolean, refund: number, coins: number, fin: Finish | null, had: boolean): void {
    spinning = false;
    prizeUp = true;
    const r = won.item.rarity;
    const level = Math.max(RARITIES.indexOf(r), fin ? 2 : 0);
    sound.globeWin(level);
    if (dup) h.setBalance(coins);
    const again = waiting() > 0 || (h.balance() ?? 0) >= price();
    prize.className = `case-prize ${r}${fin ? ' has-finish' : ''}`;
    if (fin) prize.style.setProperty('--rc', hex(fin.glow)); // the glow behind it
    else prize.style.removeProperty('--rc');
    const flat = won.cat.id === 'trail'
      ? `<div class="trail-bar" style="background:${trailCss({ item: won.item.id, colour: won.item.colours ? won.cat.colours[1] ?? won.cat.colours[0] : null, finish: fin?.id })}"></div>`
      : `<img alt="" data-thumb="${won.key}" data-finish="${fin?.id ?? ''}" />`;
    prize.innerHTML = `<div class="burst"></div>${level > 1 ? '<div class="rays"></div>' : ''}<div class="prize-pic"></div>` +
      `<b class="prize-name">${esc(fin ? `${fin.name} ${won.item.name}` : won.item.name)}</b><div class="prize-rarity">${r} · ${esc(won.cat.name)}</div>` +
      (dup ? `<div class="prize-dup"><span>DUPLICATE</span><em>+<b data-refund="${refund}">0</b>${COIN} back</em></div>` : `<div class="prize-new">${fin ? (had ? 'NEW FINISH!' : 'NEW, WITH A FINISH!') : 'NEW!'}</div>`) +
      `<div class="prize-actions">${dup ? '' : '<button type="button" data-a="equip" class="cta-small">Equip</button>'}` +
      `<button type="button" data-a="again" class="again" ${again ? '' : 'disabled'}>Shake another ${waiting() > 0 ? '· free' : COIN + fmt(price())}</button>` +
      `<button type="button" data-a="done">Done <small class="keys">Space</small></button></div>`;
    const box = prize.querySelector<HTMLElement>('.prize-pic')!;
    const showFlat = () => {
      if (!box.isConnected) return;
      box.classList.add('flat');
      box.innerHTML = flat;
      fillThumbs(box);
    };
    const view = prizeView();
    prize.hidden = false;
    if (view) {
      box.append(view.canvas);
      if (!spun) box.insertAdjacentHTML('beforeend', '<span class="prize-hint">Drag to spin</span>');
      view.show(won, fin?.id ?? null).catch(showFlat);
    } else showFlat();
    setTimeout(() => prizeUp && globe3d?.stop(), 2700); // the last bits have come down by now
    // A duplicate: count the refund up, a coin ping per step.
    const n = prize.querySelector<HTMLElement>('[data-refund]');
    if (n) {
      const steps = 8;
      for (let i = 1; i <= steps; i++) setTimeout(() => {
        n.textContent = fmt(Math.round((refund * i) / steps));
        sound.coin(i);
      }, 450 + i * 70);
    }
    prize.dataset.cat = won.cat.id;
    prize.dataset.item = won.item.id;
    prize.dataset.finish = fin?.id ?? '';
    render();
  }

  /** Put the prize away; the globe is whole again (and goes back to its corner unless `again`). */
  function closePrize(again = false): void {
    prizeUp = false;
    prize.hidden = true;
    globeBox.classList.remove('flash');
    delete section.dataset.revealed;
    delete section.dataset.level;
    delete globeBox.dataset.jolt;
    if (!again) delete section.dataset.opening;
    globe().reset();
    globe().start();
    render();
  }

  $('cases-open').addEventListener('click', () => void openCase());
  prize.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-a]');
    if (!b || b.disabled) return;
    if (b.dataset.a === 'equip') {
      h.equip(prize.dataset.cat as CategoryId, prize.dataset.item!, finishOf(prize.dataset.finish as FinishId)?.id ?? null);
      b.disabled = true;
      b.textContent = 'Equipped';
      return;
    }
    const again = b.dataset.a === 'again';
    closePrize(again);
    if (again) void openCase();
  });
  globeBox.addEventListener('pointerdown', () => spinning && globe3d?.skip());

  return {
    open(which): void {
      note = '';
      if (!spinning && !prizeUp) epic = which ?? (shop.epic > 0 && shop.free === 0);
      globe().start();
      if (h.balance() === null) account = 'loading';
      render();
      void shop.load().then((ok) => ok && !spinning && !prizeUp && render());
      // Ask for the balance now rather than waiting for the game's own check after loading.
      void online.myCoins().then(async (c) => {
        if (c !== null) {
          h.setBalance(c);
          account = 'ok';
        } else account = (await online.myName()) ? 'offline' : 'name';
        if (!spinning && !prizeUp) render();
      });
    },
    refresh(): void {
      if (!spinning && !prizeUp) render();
    },
    get busy() {
      return spinning || prizeUp;
    },
    key(code) {
      if (spinning) {
        if (code === 'Space' || code === 'Enter') globe3d?.skip();
        return true;
      }
      if (prizeUp) {
        if (code === 'Space' || code === 'Enter' || code === 'Escape') closePrize();
        return true;
      }
      return false;
    },
  };
}
