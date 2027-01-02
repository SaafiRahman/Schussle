// What you own from cases. The server is the truth (my_shop, open_case in schema.sql); a copy is
// kept on this device so your outfit stays on while offline or before the server answers.
import { CASE_POOL, LIVE_ITEMS, PACK_ITEMS, STREAK_ITEMS } from './cosmetics.ts';
import { EMOTE } from './config.ts';
import * as online from './net/online.ts';

const KEY = 'skidle.owned', EMOTES_KEY = 'skidle.emotes';

export interface Shop {
  /** Case items you own (item keys, e.g. helmet.viking) and their finishes (helmet.viking:gold). Starter items aren't in here. */
  readonly owned: ReadonlySet<string>;
  /** Cases opened since the last epic or better. */
  /** Globes you can open without paying. */
  free: number;
  /** … and Epic globes. */
  epic: number;
  /** You bought the supporter pack. */
  readonly supporter: boolean;
  /** The emote you do after a run and on the podium: an id, 'none', or null (never picked: the free one). */
  readonly emote: string | null;
  ownsEmote(id: string): boolean;
  /** Do this one from now on. False: not saved. */
  setEmote(id: string): Promise<boolean>;
  /** Buy it, and do it from now on. null = couldn't reach the server. */
  buyEmote(id: string): ReturnType<typeof online.buyEmote>;
  /** Ask the server what you own. True if it answered. */
  load(): Promise<boolean>;
  /** Open a case: null = couldn't reach the server. */
  openCase(epic?: boolean): Promise<online.CaseResult | null>;
}

export function setupShop(): Shop {
  const owned = new Set<string>();
  let free = 0;
  let epic = 0;
  let supporter = false;
  const emotes = new Set<string>();
  let emote: string | null = null;
  let saved: string | null = null; // … as the server has it
  let sending: Promise<unknown> = Promise.resolve(); // changes go one after the other, so the last tap wins
  try {
    const e = JSON.parse(localStorage.getItem(EMOTES_KEY) ?? '{}') as { owned?: unknown; on?: unknown };
    if (Array.isArray(e.owned)) for (const k of e.owned) if (typeof k === 'string') emotes.add(k);
    if (typeof e.on === 'string') emote = saved = e.on;
  } catch {
    /* no storage or bad data */
  }
  const ownsEmote = (id: string) => EMOTE.prices[id] === 0 || id === 'none' || emotes.has(id);
  const saveEmotes = () => {
    try {
      localStorage.setItem(EMOTES_KEY, JSON.stringify({ owned: [...emotes], on: emote }));
    } catch {
      /* storage blocked */
    }
  };
  try {
    for (const k of JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown[]) if (typeof k === 'string') owned.add(k);
  } catch {
    /* no storage or bad data */
  }
  // Trying things out (local version with ?supporter): the pack, the streak rewards and everything in the globes are yours for this visit.
  const tryPack = () => {
    if (import.meta.env?.DEV === true && PACK_ITEMS.length && !['buy', null].includes(new URLSearchParams(location.search).get('supporter'))) for (const p of [...PACK_ITEMS, ...LIVE_ITEMS, ...STREAK_ITEMS, ...CASE_POOL]) owned.add(p.key);
  };
  tryPack();
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...owned]));
    } catch {
      /* storage blocked */
    }
  };
  return {
    owned,
    get free() {
      return free;
    },
    set free(n) {
      free = n;
    },
    get epic() {
      return epic;
    },
    set epic(n) {
      epic = n;
    },
    get supporter() {
      return supporter;
    },
    get emote() {
      return emote !== null && ownsEmote(emote) ? emote : null;
    },
    ownsEmote,
    async setEmote(id) {
      emote = id; // at once; taken back if the server says no
      let skipped = false; // another was tapped before this one's turn: no need to send it
      const sent = sending.then(() => (skipped = emote !== id) || online.setEmote(id)).catch(() => false);
      sending = sent;
      const ok = await sent;
      if (skipped) return true;
      if (ok) saved = id;
      else if (emote === id) emote = saved;
      saveEmotes();
      return ok;
    },
    async buyEmote(id) {
      const before = emote;
      const sent = sending.then(() => online.buyEmote(id)).catch(() => null);
      sending = sent;
      const r = await sent;
      if (r?.ok || r?.error === 'owned') emotes.add(id); // (owned: bought on another device)
      if (r?.ok) {
        saved = id;
        if (emote === before) emote = id; // (else another was tapped meanwhile: that one's on its way)
      }
      saveEmotes();
      return r;
    },
    async load() {
      const r = await online.myShop();
      if (!r || !Array.isArray(r.items)) return false;
      owned.clear();
      for (const k of [...r.items, ...(r.finishes ?? [])]) if (typeof k === 'string') owned.add(k);
      free = r.free ?? 0;
      epic = r.epic ?? 0;
      supporter = r.supporter === true;
      if (Array.isArray(r.emotes)) { // (missing: a database from before emotes)
        emotes.clear();
        for (const k of r.emotes) emotes.add(k);
        emote = saved = r.emote ?? null;
        saveEmotes();
      }
      save();
      tryPack();
      return true;
    },
    async openCase(big = false) {
      const r = await online.openCase(big);
      if (r?.ok) {
        owned.add(r.item);
        if (r.finish) owned.add(`${r.item}:${r.finish}`);
        free = r.free ?? 0;
        epic = r.epic ?? 0;
        save();
      }
      return r;
    },
  };
}
