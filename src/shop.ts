// What you own from cases. The server is the truth (my_shop, open_case in schema.sql); a copy is
// kept on this device so your outfit stays on while offline or before the server answers.
import { SUPPORTER } from './config.ts';
import { CASE_POOL, PACK_ITEMS, STREAK_ITEMS } from './cosmetics.ts';
import * as online from './net/online.ts';

const KEY = 'skidle.owned';

export interface Shop {
  /** Case items you own (item keys, e.g. helmet.viking) and their finishes (helmet.viking:gold). Starter items aren't in here. */
  readonly owned: ReadonlySet<string>;
  /** Cases opened since the last epic or better. */
  readonly pity: number;
  /** Globes you can open without paying. */
  free: number;
  /** You bought the supporter pack. */
  readonly supporter: boolean;
  /** Ask the server what you own. True if it answered. */
  load(): Promise<boolean>;
  /** Open a case: null = couldn't reach the server. */
  openCase(): Promise<online.CaseResult | null>;
}

export function setupShop(): Shop {
  const owned = new Set<string>();
  let pity = 0;
  let free = 0;
  let supporter = false;
  try {
    for (const k of JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown[]) if (typeof k === 'string') owned.add(k);
  } catch {
    /* no storage or bad data */
  }
  // Trying things out (local version with ?supporter): the pack, the streak rewards and everything in the globes are yours for this visit.
  const tryPack = () => {
    if (!SUPPORTER.live && PACK_ITEMS.length && !['buy', null].includes(new URLSearchParams(location.search).get('supporter'))) for (const p of [...PACK_ITEMS, ...STREAK_ITEMS, ...CASE_POOL]) owned.add(p.key);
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
    get pity() {
      return pity;
    },
    get free() {
      return free;
    },
    set free(n) {
      free = n;
    },
    get supporter() {
      return supporter;
    },
    async load() {
      const r = await online.myShop();
      if (!r || !Array.isArray(r.items)) return false;
      owned.clear();
      for (const k of [...r.items, ...(r.finishes ?? [])]) if (typeof k === 'string') owned.add(k);
      pity = r.pity ?? 0;
      free = r.free ?? 0;
      supporter = r.supporter === true;
      save();
      tryPack();
      return true;
    },
    async openCase() {
      const r = await online.openCase();
      if (r?.ok) {
        owned.add(r.item);
        if (r.finish) owned.add(`${r.item}:${r.finish}`);
        pity = r.pity;
        free = r.free ?? 0;
        save();
      }
      return r;
    },
  };
}
