// The Customize screen (10k / 11l): pick a category, wear an item, choose its colour. Everything is
// free to wear for now; a pick is worn and saved at once. The skier in the scene is the preview.
import { CATEGORIES, hexCss, loadLoadout, randomLoadout, saveLoadout, trailCss, type Category, type CategoryId, type Loadout } from './cosmetics.ts';
import { partThumb } from './render/thumbs.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface Customizer {
  loadout(): Loadout;
  /** Fill the screen (call when it opens). */
  open(): void;
  randomize(): void;
}

/** onChange runs with the new loadout every time something is picked. */
export function setupCustomize(onChange: (l: Loadout) => void): Customizer {
  let loadout = loadLoadout();
  let cat: Category = CATEGORIES[0];
  let token = 0;

  const cats = $('custom-cats');
  const items = $('custom-items');
  const swatches = $('custom-swatches');

  function set(id: CategoryId, item: string, colour: number | null): void {
    loadout = { ...loadout, [id]: { item, colour } };
    saveLoadout(loadout);
    onChange(loadout);
    render();
  }

  function render(): void {
    const t = ++token;
    cats.innerHTML = CATEGORIES.map((c) => {
      const worn = c.items.find((i) => i.id === loadout[c.id].item)?.name ?? '';
      return `<button type="button" data-c="${c.id}" class="${c === cat ? 'on' : ''}">${c.name}<small>${esc(worn)}</small></button>`;
    }).join('');
    $('custom-title').textContent = cat.title;
    $('custom-count').textContent = `${cat.items.length} ${cat.items.length === 1 ? 'style' : 'styles'} · all free for now`;
    const slot = loadout[cat.id];
    items.innerHTML = cat.items.map((it) => {
      const on = it.id === slot.item;
      const thumb = cat.id === 'trail'
        ? `<div class="trail-bar" style="background:${trailCss({ item: it.id, colour: it.colours ? slot.colour : null })}"></div>`
        : '<img alt="" />';
      return `<button type="button" data-i="${it.id}" class="${on ? 'on' : ''}"><div class="thumb">${thumb}</div>` +
        `<b>${esc(it.name)}</b><span class="rarity ${it.rarity}">${it.rarity}</span><em>${on ? 'Equipped' : 'Wear'}</em></button>`;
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
    // Trail strip under the preview: the trail you're wearing.
    const tr = loadout.trail;
    $('custom-trail').style.background = trailCss(tr);
    $('custom-trail-label').textContent = `${CATEGORIES[0].items.find((i) => i.id === tr.item)?.name ?? ''} trail`;
  }

  cats.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    cat = CATEGORIES.find((c) => c.id === b.dataset.c) ?? cat;
    render();
    b.blur();
  });
  items.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    set(cat.id, b.dataset.i!, loadout[cat.id].colour);
  });
  swatches.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    set(cat.id, loadout[cat.id].item, cat.colours[Number(b.dataset.s)]);
  });

  return {
    loadout: () => loadout,
    open: render,
    randomize(): void {
      loadout = randomLoadout();
      saveLoadout(loadout);
      onChange(loadout);
      render();
    },
  };
}
