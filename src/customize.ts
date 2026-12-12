// The Customize screen (10k / 11l): pick a category, wear an item, choose its colour. Items you own
// are worn and saved at once. A locked item (it comes from cases) can be tried on: the skier in the
// scene wears it, with a bar pointing to the Cases screen; leaving puts your own outfit back.
import { CATEGORIES, hexCss, isOwned, loadLoadout, ownedOnly, randomLoadout, saveLoadout, trailCss, type Category, type CategoryId, type Loadout } from './cosmetics.ts';
import { partThumb } from './render/thumbs.ts';
import type { Shop } from './shop.ts';
import { TITLES, statLabel, statValue, titleName, type TitlesState } from './titles.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface Customizer {
  /** What you wear (owned items only; never a try-on). */
  loadout(): Loadout;
  /** Fill the screen (call when it opens). */
  open(): void;
  /** Leaving the screen: drop a try-on, back to your own outfit. */
  close(): void;
  /** Ownership changed (the server answered): take off anything you don't own. */
  sync(): void;
  /** Wear an item you own (e.g. just won from a case). */
  wear(cat: CategoryId, item: string): void;
  randomize(): void;
}

export interface ShopHooks {
  shop: Shop;
  titles: TitlesState;
  /** The shown title changed (update the name pill etc.). */
  titleChanged(): void;
  /** Go to the Cases screen. */
  openCases(): void;
}

/** onChange runs with the look to show every time something is picked or tried on. */
export function setupCustomize(onChange: (l: Loadout) => void, hooks: ShopHooks): Customizer {
  const { shop } = hooks;
  let loadout = ownedOnly(loadLoadout(), shop.owned); // what you wear
  let trying: { cat: CategoryId; item: string; colour: number | null } | null = null; // a locked item on try
  let cat: Category = CATEGORIES[0];
  let titleTab = false; // the Title tab instead of a gear category
  let titleNote = '';
  let token = 0;

  const cats = $('custom-cats');
  const items = $('custom-items');
  const swatches = $('custom-swatches');
  const buyBar = $('custom-buy');

  const look = (): Loadout => (trying ? { ...loadout, [trying.cat]: { item: trying.item, colour: trying.colour } } : loadout);
  const owns = (c: CategoryId, item: string) => isOwned(c, item, shop.owned);

  function set(id: CategoryId, item: string, colour: number | null): void {
    trying = null;
    loadout = { ...loadout, [id]: { item, colour } };
    saveLoadout(loadout);
    onChange(loadout);
    render();
  }
  function tryOn(id: CategoryId, item: string, colour: number | null): void {
    trying = { cat: id, item, colour };
    onChange(look());
    render();
  }

  function renderBuy(): void {
    if (!trying || trying.cat !== cat.id) {
      buyBar.hidden = true;
      return;
    }
    const it = cat.items.find((i) => i.id === trying!.item)!;
    buyBar.hidden = false;
    buyBar.innerHTML = `<div><b>${esc(it.name)}</b><span>Trying on · <span class="rarity ${it.rarity}">${it.rarity}</span> · found in snow globes</span></div>` +
      `<button type="button" class="buy">Snow globes</button>`;
  }

  /** The Title tab: every title, earned ones to pick from, locked ones with your progress. */
  function renderTitles(): void {
    const T = hooks.titles;
    $('custom-title').textContent = 'Title';
    $('custom-count').textContent = `${T.earned.size} of ${TITLES.length} earned`;
    const none = `<button type="button" data-t="" class="title-row ${T.current === null ? 'on' : ''}"><b>No title</b><span>Just your name</span><em>${T.current === null ? 'Shown' : 'Show'}</em></button>`;
    items.innerHTML = none + TITLES.map((tt) => {
      const got = T.earned.has(tt.id);
      const n = Math.min(T.stats[tt.stat] ?? 0, tt.goal);
      const on = T.current === tt.id;
      const progress = got ? '' : `<div class="bar"><i style="width:${(100 * n) / tt.goal}%"></i></div><small>${statValue(tt.stat, n)} / ${statValue(tt.stat, tt.goal)} ${statLabel(tt.stat, tt.goal)}</small>`;
      return `<button type="button" data-t="${tt.id}" class="title-row ${on ? 'on' : ''} ${got ? '' : 'locked'}" ${got ? '' : 'aria-disabled="true"'}>` +
        `<b>${esc(tt.name)}</b><span>${esc(tt.how)}</span>${progress}<em>${got ? (on ? 'Shown' : 'Show') : '🔒'}</em></button>`;
    }).join('');
    items.classList.add('titles');
    $('custom-colours').hidden = true;
    buyBar.hidden = !titleNote;
    if (titleNote) buyBar.innerHTML = `<div><b>Title</b><span>${esc(titleNote)}</span></div>`;
  }

  function render(): void {
    const t = ++token;
    cats.innerHTML = CATEGORIES.map((c) => {
      const worn = c.items.find((i) => i.id === loadout[c.id].item)?.name ?? '';
      return `<button type="button" data-c="${c.id}" class="${c === cat && !titleTab ? 'on' : ''}">${c.name}<small>${esc(worn)}</small></button>`;
    }).join('') + `<button type="button" data-c="title" class="${titleTab ? 'on' : ''}">Title<small>${esc(titleName(hooks.titles.current) ?? 'None')}</small></button>`;
    if (titleTab) return renderTitles();
    items.classList.remove('titles');
    $('custom-title').textContent = cat.title;
    const locked = cat.items.filter((i) => !owns(cat.id, i.id)).length;
    $('custom-count').textContent = `${cat.items.length} ${cat.items.length === 1 ? 'style' : 'styles'}${locked ? ` · ${locked} in globes` : ''}`;
    const slot = look()[cat.id];
    items.innerHTML = cat.items.map((it) => {
      const on = it.id === slot.item;
      const own = owns(cat.id, it.id);
      const tag = !own ? '<em class="price">🔒 In globes</em>' : `<em>${on ? 'Equipped' : 'Wear'}</em>`;
      const thumb = cat.id === 'trail'
        ? `<div class="trail-bar" style="background:${trailCss({ item: it.id, colour: it.colours ? slot.colour : null })}"></div>`
        : '<img alt="" />';
      return `<button type="button" data-i="${it.id}" class="${on ? 'on' : ''} ${own ? '' : 'locked'}"><div class="thumb">${thumb}</div>` +
        `<b>${esc(it.name)}</b><span class="rarity ${it.rarity}">${it.rarity}</span>${tag}</button>`;
    }).join('');
    // Gear pictures: rendered from the part models, in the colour you'd get.
    if (cat.id !== 'trail') {
      const c = cat;
      items.querySelectorAll('button').forEach((b) => {
        const img = b.querySelector('img')!;
        void partThumb(c.id, b.dataset.i!, c.materials, slot.colour).then((url) => {
          if (t === token) img.src = url;
        });
      });
    }
    // Colours: trails only for the styles that take one.
    const item = cat.items.find((i) => i.id === slot.item);
    const coloured = cat.id !== 'trail' || item?.colours === true;
    $('custom-colours').hidden = !coloured;
    swatches.innerHTML = cat.colours.map((h, i) =>
      `<button type="button" data-s="${i}" class="${h === null ? 'orig' : ''} ${h === slot.colour ? 'on' : ''}" style="${h === null ? '' : `background:${hexCss(h)}`}" title="${h === null ? 'Original' : ''}" aria-label="Colour ${i + 1}"></button>`).join('');
    renderBuy();
    items.querySelector<HTMLElement>('button.on')?.scrollIntoView({ block: 'nearest' }); // keep the picked item in view
    // Trail strip under the preview: the trail you're wearing (or trying on).
    const tr = look().trail;
    $('custom-trail').style.background = trailCss(tr);
    $('custom-trail-label').textContent = `${CATEGORIES[0].items.find((i) => i.id === tr.item)?.name ?? ''} trail`;
  }

  cats.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    titleTab = b.dataset.c === 'title';
    titleNote = '';
    if (titleTab) {
      void hooks.titles.load().then(() => titleTab && render());
      if (trying) {
        trying = null;
        onChange(loadout);
      }
    }
    cat = CATEGORIES.find((c) => c.id === b.dataset.c) ?? cat;
    render();
    b.blur();
  });
  items.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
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
    const item = b.dataset.i!;
    const colour = look()[cat.id].colour;
    if (owns(cat.id, item)) set(cat.id, item, colour);
    else tryOn(cat.id, item, colour);
  });
  swatches.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const colour = cat.colours[Number(b.dataset.s)];
    if (trying && trying.cat === cat.id) tryOn(cat.id, trying.item, colour);
    else set(cat.id, loadout[cat.id].item, colour);
  });
  buyBar.addEventListener('click', (e) => {
    if ((e.target as Element).closest('button.buy')) hooks.openCases();
  });

  return {
    loadout: () => loadout,
    open: render,
    close(): void {
      if (!trying) return;
      trying = null;
      onChange(loadout);
    },
    wear(id, item) {
      set(id, item, loadout[id].colour);
    },
    sync(): void {
      const l = ownedOnly(loadout, shop.owned);
      if (JSON.stringify(l) === JSON.stringify(loadout)) return render();
      loadout = l;
      saveLoadout(l);
      onChange(look());
      render();
    },
    randomize(): void {
      trying = null;
      loadout = randomLoadout(shop.owned);
      saveLoadout(loadout);
      onChange(loadout);
      render();
    },
  };
}
