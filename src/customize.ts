// The Customize screen (10k / 11l): pick a category, wear an item, choose its colour. Items you own
// are worn and saved at once. Locked ones (they come from snow globes) are only shown, greyed out.
import { EMOTE, LIVE, LIVE_SET, SUPPORTER, UI } from './config.ts';
import { COIN } from './coins.ts';
import { EMOTES, FREE_EMOTE, NO_EMOTE, emoteOf } from './render/emotes.ts';
import { CATEGORIES, FINISHES, PACK_ITEMS, packShown, finishKey, takesFinish, coloursOf, hexCss, isOwned, loadLoadout, ownedOnly, randomLoadout, saveLoadout, trailCss, type Category, type CategoryId, type FinishId, type Loadout } from './cosmetics.ts';
import { partThumb } from './render/thumbs.ts';
import type { Shop } from './shop.ts';
import { supporterMark, titleTag } from './titleTag.ts';
import { shareLine, whenShares } from './titleTip.ts';
import { trailPic } from './trailShapes.ts';
import { gameDate } from './net/online.ts';

const CAL_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4" width="15" height="13.5" rx="2.5"/><path d="M2.5 8.5h15M6.5 2.5v3M13.5 2.5v3" fill="none"/><rect x="5.5" y="11" width="3" height="3" rx=".6" class="f"/></svg>';
import { listedTitles, statLabel, statValue, titleName, type TitlesState } from './titles.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface Customizer {
  /** What you wear (owned items only). */
  loadout(): Loadout;
  /** Fill the screen (call when it opens). */
  open(): void;
  /** Ownership changed (the server answered): take off anything you don't own. */
  sync(): void;
  /** Wear an item you own (e.g. just won from a case). */
  wear(cat: CategoryId, item: string, finish?: FinishId | null): void;
  randomize(): void;
  /** The supporter pack's tab. note: something to say there (its button comes back to life). */
  showPack(note?: string): void;
  readonly packOpen: boolean;
  /** The emote to show on the preview skier, and since when (performance.now()). Null: none. */
  readonly emote: { id: string; since: number } | null;
  /** The screen is closing: the pack comes off again. */
  leave(): void;
}

export interface ShopHooks {
  shop: Shop;
  titles: TitlesState;
  /** The shown title changed (update the name pill etc.). */
  tryTrail(): void; // hear a trail you just picked
  titleChanged(): void;
  /** Your coins (null: not known), and the new balance after buying an emote. */
  coins(): number | null;
  paid(coins: number): void;
  /** An emote was just bought (the sound). */
  bought(): void;
  /** The pack's button: go and pay. */
  buyPack(): void;
}

/** onChange runs with the look to show every time something is picked. */
export function setupCustomize(onChange: (l: Loadout) => void, hooks: ShopHooks): Customizer {
  const { shop } = hooks;
  let loadout = ownedOnly(loadLoadout(), shop.owned); // what you wear
  let cat: Category = CATEGORIES[0];
  let titleTab = false; // the Title tab instead of a gear category
  let titleNote = '';
  let emoteTab = false; // the Emote tab
  let emoteShown: { id: string; since: number } | null = null; // the one being looked at
  let emoteNote = '';
  let emoteBusy: string | null = null; // the one being bought
  let packTab = false; // the supporter pack's tab: the skier tries it on
  let packNote = '';
  let token = 0;

  const cats = $('custom-cats');
  const items = $('custom-items');
  const swatches = $('custom-swatches');
  const noteBar = $('custom-note');

  const owns = (c: CategoryId, item: string) => isOwned(c, item, shop.owned);
  const ownsFinish = (c: CategoryId, item: string, f: FinishId) => shop.owned.has(finishKey(c, item, f));
  /** Wear it, if it's yours. */
  function pick(id: CategoryId, item: string, colour: number | null, finish: FinishId | null): void {
    if (owns(id, item) && (!finish || ownsFinish(id, item, finish))) set(id, item, colour, finish);
  }

  function set(id: CategoryId, item: string, colour: number | null, finish: FinishId | null = null): void {
    loadout = { ...loadout, [id]: finish ? { item, colour, finish } : { item, colour } };
    saveLoadout(loadout);
    onChange(loadout);
    render();
  }

  /** The Title tab: every title, earned ones to pick from, locked ones with your progress. */
  function renderTitles(): void {
    const T = hooks.titles;
    $('custom-title').textContent = 'Title';
    const all = listedTitles(T.earned), list = [...all.filter((t) => T.earned.has(t.id)), ...all.filter((t) => !T.earned.has(t.id))]; // yours first
    $('custom-count').textContent = `${T.earned.size} of ${list.length} earned`;
    const share = (id: string) => ((s) => (s ? `<small class="own">${esc(s)}</small>` : ''))(shareLine(id));
    whenShares(() => titleTab && renderTitles());
    const none = `<button type="button" data-t="" class="title-row ${T.current === null ? 'on' : ''}"><b>No title</b><span>Just your name</span><em>${T.current === null ? 'Shown' : 'Show'}</em></button>`;
    items.innerHTML = none + list.map((tt) => {
      const got = T.earned.has(tt.id);
      const n = Math.min(T.stats[tt.stat] ?? 0, tt.goal);
      const on = T.current === tt.id;
      const progress = got ? '' : `<div class="bar"><i style="width:${(100 * n) / tt.goal}%"></i></div><small>${statValue(tt.stat, n)} / ${statValue(tt.stat, tt.goal)} ${statLabel(tt.stat, tt.goal)}</small>`;
      return `<button type="button" data-t="${tt.id}" class="title-row ${on ? 'on' : ''} ${got ? '' : 'locked'}" ${got ? '' : 'aria-disabled="true"'}>` +
        `<div class="tt-line">${titleTag(tt, !got)}<small class="rarity ${tt.rarity}">${tt.rarity}</small>${share(tt.id)}</div><span>${esc(tt.how)}</span>${progress}<em>${got ? (on ? 'Shown' : 'Show') : '🔒'}</em></button>`;
    }).join('');
    items.classList.add('titles');
    $('custom-colours').hidden = true;
    $('custom-finishes').hidden = true;
    noteBar.hidden = !titleNote;
    if (titleNote) noteBar.innerHTML = `<div><b>Title</b><span>${esc(titleNote)}</span></div>`;
  }

  /** The Emote tab: tap one to see it (and do it, if it's yours); the ones that aren't get a Buy button below. */
  const doing = () => shop.emote ?? FREE_EMOTE;
  const priceOf = (id: string) => EMOTE.prices[id] ?? 0;
  function showEmote(id: string): void {
    emoteShown = id === NO_EMOTE ? null : { id, since: performance.now() };
  }
  function renderEmotes(): void {
    const list = EMOTES.filter((e) => e.id in EMOTE.prices).sort((a, b) => priceOf(a.id) - priceOf(b.id)), mine = doing(), looking = emoteShown?.id;
    $('custom-title').textContent = 'Emote';
    $('custom-count').textContent = `${list.filter((e) => shop.ownsEmote(e.id)).length} of ${list.length} owned`;
    const row = (id: string, name: string, what: string) => {
      const own = shop.ownsEmote(id), on = id === mine;
      return `<button type="button" data-e="${id}" class="title-row ${on ? 'on' : ''} ${id === looking && !own ? 'looking' : ''}"><b>${esc(name)}</b><span>${what}</span><em>${own ? (on ? 'Equipped' : 'Use') : `${priceOf(id).toLocaleString('en-US')} ${COIN}`}</em></button>`;
    };
    items.innerHTML = list.map((e) => row(e.id, e.name, shop.ownsEmote(e.id) ? (priceOf(e.id) ? 'Yours' : 'Free for everyone') : 'Tap to see it')).join('') + row(NO_EMOTE, 'No emote', 'Just stand there');
    items.classList.add('titles');
    $('custom-colours').hidden = true;
    $('custom-finishes').hidden = true;
    const wanted = looking && !shop.ownsEmote(looking) ? emoteOf(looking) : null, have = hooks.coins(), short = wanted && have !== null ? priceOf(wanted.id) - have : 0;
    noteBar.hidden = !wanted && !emoteNote;
    noteBar.innerHTML = wanted ? `<div><b>${esc(wanted.name)}</b><span>${esc(emoteNote) || (short > 0 ? `${short.toLocaleString('en-US')} more coins to go` : 'Plays after your runs')}</span></div>` +
      `<button type="button" class="emote-buy" ${short > 0 || emoteBusy ? 'disabled' : ''}>${emoteBusy === wanted.id ? 'Buying…' : `Buy · ${priceOf(wanted.id).toLocaleString('en-US')} ${COIN}`}</button>`
      : `<div><b>Emote</b><span>${esc(emoteNote)}</span></div>`;
    items.querySelector<HTMLElement>(looking ? `[data-e="${looking}"]` : '.on')?.scrollIntoView({ block: 'nearest' }); // the bar can cover it on a phone
  }
  async function buyEmote(id: string): Promise<void> {
    if (emoteBusy) return;
    emoteBusy = id;
    emoteNote = '';
    render();
    const r = await shop.buyEmote(id);
    emoteBusy = null;
    if (r?.coins != null) hooks.paid(r.coins);
    if (r?.ok) {
      emoteNote = `${emoteOf(id)?.name} is yours.`;
      hooks.bought();
      if (emoteShown?.id === id) showEmote(id); // from the start, to celebrate
    } else {
      emoteNote = r?.error === 'name' ? 'Pick a name on the leaderboard first: your coins and emotes are kept under it.' : r?.error === 'coins' ? 'Not enough coins yet.' : r?.error === 'owned' ? "It's yours already." : "Couldn't buy it. Nothing was paid. Check your connection and try again.";
    }
    if (emoteTab) render();
  }

  /** What you wear with the whole pack on. */
  const inPack = (): Loadout => PACK_ITEMS.reduce<Loadout>((l, p) => ({ ...l, [p.cat.id]: { item: p.item.id, colour: p.cat.id === 'trail' ? loadout.trail.colour : null } }), loadout);

  function renderPack(t: number): void {
    const own = shop.supporter;
    const price = `$${(SUPPORTER.price / 100).toFixed(2)}`;
    $('custom-title').textContent = 'Supporter pack';
    $('custom-count').textContent = own ? 'Yours' : '';
    items.classList.add('pack');
    items.innerHTML =
      `<p>${own ? 'Thank you! You keep Schussle going.' : 'Schussle is free and has no ads. If you like it, this keeps it going.'}</p>` +
      // The headline perk (user, 2026-12-22): above the button, not the last line.
      `<div class="pack-past"><i class="pack-cal">${CAL_ICON}</i><div><span>${own ? 'Every past mountain is yours' : 'Unlock every past mountain'}</span>` +
      `<small><b id="pack-past-count">Every mountain so far</b>, and one more each day. Race any of them and get on its board, forever.</small>` +
      `<small class="pack-past-free">The last ${UI.pastFreeDays} days stay free for everyone.</small></div></div>` +
      (own ? '<button type="button" class="cta pack-go" data-pack="wear"><span>WEAR THE SET</span></button>'
        : `<button type="button" class="cta pack-go" data-pack="buy"><span>GET IT · ${price}</span></button>`) +
      `<div class="pack-note" role="status">${esc(packNote)}</div>` +
      `<div class="pack-items">${PACK_ITEMS.map((p) => `<div><div class="thumb">${p.cat.id === 'trail' ? trailPic({ item: p.item.id, colour: loadout.trail.colour }) : `<img alt="" data-thumb="${p.key}" />`}</div><b>${esc(p.item.name)}</b><small>${p.cat.name}</small></div>`).join('')}</div>` +
      (LIVE_SET.on ? `<div class="pack-flame"><span>Host private live matches</span><small>Up to ${LIVE.maxPrivate} friends on the mountain you pick, and others can watch. They join free</small></div>` : '') +
      `<div class="pack-flame"><span>Your name${supporterMark(true)}</span><small>A flame by your name on the leaderboard</small></div>` +
      (own ? '' : `<small class="pack-small">One payment in US dollars, plus tax in some countries. It never makes you faster. Under 18? Ask a parent first. <a href="/terms.html" target="_blank" rel="noopener">Terms and refunds</a></small>`);
    // How many mountains there are so far (from the track index; the text above stands until then).
    void fetch('/tracks/index.json').then((r) => r.json()).then((ix: { dates?: string[] }) => {
      const n = (ix.dates ?? []).filter((d) => d < gameDate()).length, el = document.getElementById('pack-past-count');
      if (el && n > 1) el.textContent = `All ${n} mountains so far`;
    }).catch(() => {});
    items.querySelectorAll<HTMLImageElement>('img[data-thumb]').forEach((img) => {
      const p = PACK_ITEMS.find((x) => x.key === img.dataset.thumb)!;
      void partThumb(p.cat.id, p.item.id, p.cat.materials, null, null).then((url) => {
        if (t === token) img.src = url;
      });
    });
    $('custom-colours').hidden = true;
    $('custom-finishes').hidden = true;
    noteBar.hidden = true;
  }

  /** Into or out of the pack's tab: the preview skier puts it on or takes it off. */
  function openTab(pack: boolean): void {
    if (pack !== packTab) onChange(pack ? inPack() : loadout);
    packTab = pack;
    packNote = '';
  }

  function render(): void {
    const t = ++token;
    cats.innerHTML = CATEGORIES.map((c) => {
      const worn = c.items.find((i) => i.id === loadout[c.id].item)?.name ?? '';
      return `<button type="button" data-c="${c.id}" class="${c === cat && !titleTab && !emoteTab && !packTab ? 'on' : ''}">${c.name}<small>${esc(worn)}</small></button>`;
    }).join('') + `<button type="button" data-c="title" class="${titleTab ? 'on' : ''}">Title<small>${esc(titleName(hooks.titles.current) ?? 'None')}</small></button>` +
      `<button type="button" data-c="emote" class="${emoteTab ? 'on' : ''}">Emote<small>${esc(doing() === NO_EMOTE ? 'None' : emoteOf(doing())?.name ?? '')}</small></button>` +
      (packShown() ? `<button type="button" data-c="pack" class="pack-tab ${packTab ? 'on' : ''}">Supporter${supporterMark(true)}</button>` : '');
    items.classList.remove('pack');
    if (titleTab) return renderTitles();
    if (emoteTab) return renderEmotes();
    items.classList.remove('titles');
    const shown = packTab ? inPack() : loadout;
    // Trail strip under the preview: the trail you're wearing.
    $('custom-trail').style.background = trailCss(shown.trail);
    $('custom-trail-label').textContent = `${CATEGORIES[0].items.find((i) => i.id === shown.trail.item)?.name ?? ''} trail`;
    if (packTab) return renderPack(t);
    $('custom-title').textContent = cat.title;
    $('custom-count').textContent = `${cat.items.filter((i) => owns(cat.id, i.id)).length} of ${cat.items.length} owned`;
    const slot = loadout[cat.id];
    items.innerHTML = cat.items.map((it) => {
      const on = it.id === slot.item;
      const own = owns(cat.id, it.id);
      const tag = !own ? `<em class="price">🔒 ${it.supporter ? 'Supporter pack' : it.streak ? `${it.streak}-day streak` : it.live ? 'Live knockout' : 'In globes'}</em>` : `<em>${on ? 'Equipped' : 'Wear'}</em>`;
      const thumb = cat.id === 'trail'
        ? trailPic({ item: it.id, colour: it.colours && (on || !coloursOf(cat, it.id).includes(null)) ? slot.colour : null, finish: on ? slot.finish : null })
        : '<img alt="" />';
      return `<button type="button" data-i="${it.id}" class="${on ? 'on' : ''} ${own ? '' : 'locked'}"${own ? '' : ' aria-disabled="true"'}><div class="thumb">${thumb}</div>` +
        `<b>${esc(it.name)}</b><span class="rarity ${it.supporter ? 'supporter' : it.rarity}">${it.supporter ? 'supporter' : it.rarity}</span>${tag}</button>`;
    }).join('');
    // Gear pictures: rendered from the part models, in the colour you'd get.
    if (cat.id !== 'trail') {
      const c = cat;
      items.querySelectorAll('button').forEach((b) => {
        const img = b.querySelector('img')!;
        void partThumb(c.id, b.dataset.i!, c.materials, slot.colour, b.dataset.i === slot.item ? slot.finish : null).then((url) => {
          if (t === token) img.src = url;
        });
      });
    }
    // Colours: trails only for the styles that take one.
    const item = cat.items.find((i) => i.id === slot.item);
    const coloured = cat.id !== 'trail' || item?.colours === true;
    $('custom-colours').hidden = !coloured;
    swatches.innerHTML = coloursOf(cat, slot.item).map((h, i) =>
      `<button type="button" data-s="${i}" class="${h === null ? 'orig' : ''} ${h === slot.colour ? 'on' : ''}" style="${h === null ? '' : `background:${hexCss(h)}`}" title="${h === null ? 'Original' : ''}" aria-label="Colour ${i + 1}"></button>`).join('');
    // Finishes: special looks for the trim from snow globes, per item.
    const fins = takesFinish(cat.id, slot.item) ? FINISHES : [];
    $('custom-finishes').hidden = fins.length === 0;
    $('custom-finish-swatches').innerHTML = `<button type="button" data-f="" class="none ${slot.finish ? '' : 'on'}" title="No finish" aria-label="No finish"></button>` + fins.map((f) => {
      const own = ownsFinish(cat.id, slot.item, f.id);
      return `<button type="button" data-f="${f.id}" class="${f.id === slot.finish ? 'on' : ''} ${own ? '' : 'locked'}" style="background:${f.css}" title="${f.name}${own ? '' : ' (from snow globes)'}" aria-label="${f.name}${own ? '' : ', locked'}"></button>`;
    }).join('');
    noteBar.hidden = true;
    items.querySelector<HTMLElement>('button.on')?.scrollIntoView({ block: 'nearest' }); // keep the picked item in view
  }

  cats.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    titleTab = b.dataset.c === 'title';
    emoteTab = b.dataset.c === 'emote';
    emoteNote = '';
    if (emoteTab) showEmote(doing());
    openTab(b.dataset.c === 'pack');
    titleNote = '';
    if (titleTab) {
      void hooks.titles.load().then(() => titleTab && render());
    }
    cat = CATEGORIES.find((c) => c.id === b.dataset.c) ?? cat;
    render();
    b.blur();
  });
  items.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    if (packTab) {
      if (b.dataset.pack === 'wear') {
        loadout = inPack();
        saveLoadout(loadout);
        onChange(loadout);
        packNote = 'On you go.';
        render();
      } else if (b.dataset.pack === 'buy') {
        (b as HTMLButtonElement).disabled = true;
        items.querySelector('.pack-note')!.textContent = 'Opening the payment page…';
        hooks.buyPack();
      }
      return;
    }
    if (titleTab) {
      const id = b.dataset.t || null;
      if (id !== null && !hooks.titles.earned.has(id)) return;
      void hooks.titles.set(id).then((ok) => {
        titleNote = ok ? '' : "Couldn't change your title (pick a name on the leaderboard first, or check your connection).";
        if (ok) hooks.titleChanged();
        render();
      });
      return;
    }
    if (emoteTab) {
      const id = b.dataset.e!;
      emoteNote = '';
      showEmote(id);
      if (shop.ownsEmote(id) && id !== doing()) {
        void shop.setEmote(id).then((ok) => {
          emoteNote = ok ? '' : "Couldn't change your emote (pick a name on the leaderboard first, or check your connection).";
          if (emoteTab) render();
        });
      }
      render();
      return;
    }
    const item = b.dataset.i!;
    if (cat.items.find((i) => i.id === item)?.supporter && !owns(cat.id, item)) { // locked: show where it comes from
      openTab(true);
      return render();
    }
    let { colour, finish } = loadout[cat.id];
    if (cat.id === 'trail' && item !== loadout.trail.item) { // the Grim trail starts in its own colour; the others have none of their own
      if (coloursOf(cat, item).includes(null)) colour = null;
      else colour ??= cat.colours[0];
    }
    // Keep the finish only if the new item has it too.
    pick(cat.id, item, colour, finish && takesFinish(cat.id, item) && ownsFinish(cat.id, item, finish) ? finish : null);
    if (cat.id === 'trail' && owns('trail', item)) hooks.tryTrail();
  });
  noteBar.addEventListener('click', (e) => {
    if ((e.target as Element).closest('.emote-buy') && emoteShown) void buyEmote(emoteShown.id);
  });
  swatches.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const { item, finish } = loadout[cat.id];
    const colour = coloursOf(cat, item)[Number(b.dataset.s)];
    pick(cat.id, item, colour, finish ?? null);
  });
  $('custom-finish-swatches').addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const { item, colour } = loadout[cat.id];
    pick(cat.id, item, colour, (b.dataset.f || null) as FinishId | null);
  });
  return {
    loadout: () => loadout,
    open() {
      openTab(false);
      emoteNote = '';
      if (emoteTab) showEmote(doing());
      render();
    },
    showPack(note = '') {
      titleTab = emoteTab = false;
      openTab(true);
      packNote = note;
      render();
    },
    get packOpen() {
      return packTab;
    },
    get emote() {
      return emoteTab ? emoteShown : null;
    },
    leave: () => openTab(false),
    wear(id, item, finish) {
      set(id, item, loadout[id].colour, finish);
    },
    sync(): void {
      const l = ownedOnly(loadout, shop.owned);
      if (JSON.stringify(l) === JSON.stringify(loadout)) return render();
      loadout = l;
      saveLoadout(l);
      onChange(packTab ? inPack() : loadout);
      render();
    },
    randomize(): void {
      packTab = false;
      loadout = randomLoadout(shop.owned);
      saveLoadout(loadout);
      onChange(loadout);
      render();
    },
  };
}
