// Which keys do what (computer only): the racing keys can be changed in Settings. Saved on this
// device. Every key hint on screen with data-key="<action>" shows the action's first key.
import { FLY_ON } from './config.ts';

export type Action = 'left' | 'right' | 'tuck' | 'carve' | 'restart' | 'respawn' | 'fly';

const EVERY: { id: Action; name: string }[] = [
  { id: 'left', name: 'Steer left' },
  { id: 'right', name: 'Steer right' },
  { id: 'tuck', name: 'Tuck' },
  { id: 'carve', name: 'Carve' },
  { id: 'restart', name: 'Restart' },
  { id: 'respawn', name: 'Last gate' },
  { id: 'fly', name: 'Last gate, at speed' },
];
export const ACTIONS = EVERY.filter((a) => a.id !== 'fly' || FLY_ON);

/** Up to this many keys per action. */
export const SLOTS = 3;

const DEFAULTS: Record<Action, string[]> = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  tuck: ['KeyW', 'ArrowUp'],
  carve: ['KeyS', 'ArrowDown', 'Space'],
  restart: ['KeyR'],
  respawn: ['Backspace'],
  fly: ['KeyF'],
};

/** Keys kept for the menus and the game itself: they can't be bound. */
const RESERVED = new Set(['Escape', 'Enter', 'NumpadEnter', 'Tab', 'KeyM', 'KeyH', 'MetaLeft', 'MetaRight', 'ContextMenu', 'CapsLock']);
export const canBind = (code: string): boolean => !!code && !RESERVED.has(code) && !/^F\d+$/.test(code);

const STORE = 'skidle.keys';
const copy = (b: Record<Action, string[]>) => Object.fromEntries(ACTIONS.map((a) => [a.id, [...b[a.id]]])) as Record<Action, string[]>;

function load(): Record<Action, string[]> {
  const b = copy(DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<Record<Action, unknown>> | null;
    if (saved && typeof saved === 'object') {
      for (const a of ACTIONS) {
        const v = saved[a.id];
        if (Array.isArray(v)) b[a.id] = v.filter((c): c is string => typeof c === 'string' && canBind(c)).slice(0, SLOTS);
      }
    }
  } catch { /* defaults */ }
  return b;
}

let binds = load();
const listeners = new Set<() => void>();

const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(binds));
  } catch { /* not saved: fine for this visit */ }
  showKeys();
  listeners.forEach((f) => f());
};

/** The keys bound to an action. */
export const keysFor = (a: Action): readonly string[] => binds[a] ?? [];
/** Whether this key does that action. */
export const isKey = (a: Action, code: string): boolean => !!binds[a]?.includes(code);
/** The action a key does, if any. */
export const actionOf = (code: string): Action | null => ACTIONS.find((a) => binds[a.id].includes(code))?.id ?? null;
/** Whether any key is changed from the defaults. */
export const isDefault = (): boolean => ACTIONS.every((a) => binds[a.id].join() === DEFAULTS[a.id].join());

/** Put a key in an action's slot (taken from any other action that had it); null clears the slot. */
export function bind(a: Action, slot: number, code: string | null): void {
  if (code !== null && !canBind(code)) return;
  const next = copy(binds);
  if (code !== null) for (const o of ACTIONS) next[o.id] = next[o.id].filter((c) => c !== code);
  const list = next[a];
  if (code === null) list.splice(slot, 1);
  else if (slot < list.length) list[slot] = code;
  else list.push(code);
  next[a] = list.slice(0, SLOTS);
  binds = next;
  save();
}

export function resetKeys(): void {
  binds = copy(DEFAULTS);
  save();
}

/** Call when the keys change. */
export const onKeysChange = (f: () => void): void => void listeners.add(f);

const NAMES: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Backspace: '⌫', Space: 'Space', Delete: 'Del',
  ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt',
  Insert: 'Ins', PageUp: 'PgUp', PageDown: 'PgDn', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '\\',
};
/** How a key is shown: KeyA → A, ArrowLeft → ←, Numpad4 → Num 4. */
export function keyLabel(code: string | undefined): string {
  if (!code) return '–';
  if (NAMES[code]) return NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6).replace('Add', '+').replace('Subtract', '-').replace('Multiply', '*').replace('Divide', '/').replace('Decimal', '.')}`;
  return code;
}
/** An action's first key, as shown. */
export const firstKey = (a: Action): string => keyLabel(binds[a][0]);

/** Fill every key hint on the page (elements with data-key="<action>"). */
export function showKeys(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => {
    const a = el.dataset.key as Action;
    if (binds[a]) el.textContent = firstKey(a);
  });
}

/** The Controls card in Settings: each action's keys; click one, then press the new key. */
export function setupKeybindUI(list: HTMLElement, hint: HTMLElement): void {
  let waiting: { a: Action; slot: number } | null = null;
  const HINT = 'Click a key to change it';

  const draw = () => {
    list.innerHTML = ACTIONS.map((a) => {
      const keys = binds[a.id];
      const slots = Array.from({ length: Math.min(SLOTS, keys.length + 1) }, (_, i) => {
        const on = waiting?.a === a.id && waiting.slot === i;
        const label = on ? '…' : i < keys.length ? keyLabel(keys[i]) : '+';
        return `<button type="button" class="kb${i >= keys.length ? ' add' : ''}${on ? ' on' : ''}" data-a="${a.id}" data-slot="${i}" aria-label="${a.name}: ${i < keys.length ? keyLabel(keys[i]) : 'add a key'}">${label}</button>`;
      }).join('');
      return `<div class="kb-row"><span>${a.name}</span><div class="kb-keys">${slots}</div></div>`;
    }).join('');
    hint.textContent = waiting ? 'Press a key · Delete removes it · Esc cancels' : HINT;
    hint.classList.toggle('on', !!waiting);
  };
  const stop = () => {
    waiting = null;
    document.body.classList.remove('binding');
    draw();
  };

  list.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button.kb');
    if (!b) return;
    const a = b.dataset.a as Action;
    const slot = Number(b.dataset.slot);
    b.blur();
    if (waiting?.a === a && waiting.slot === slot) return stop();
    waiting = { a, slot };
    document.body.classList.add('binding');
    draw();
  });
  // Capture: the key goes to the binding, not to the game or the menus.
  window.addEventListener('keydown', (e) => {
    if (!waiting) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const { a, slot } = waiting;
    if (e.code === 'Escape') return stop();
    if (e.code === 'Delete') {
      if (slot < binds[a].length && binds[a].length > 1) bind(a, slot, null); // every action keeps a key
      return stop();
    }
    if (!canBind(e.code)) {
      hint.textContent = `${keyLabel(e.code)} is kept for the menus. Try another key`;
      return;
    }
    bind(a, slot, e.code);
    stop();
  }, true);
  // Leaving the screen (or clicking elsewhere) stops waiting.
  window.addEventListener('pointerdown', (e) => waiting && !(e.target as Element).closest?.('#keybinds') && stop(), true);
  window.addEventListener('blur', () => waiting && stop());
  onKeysChange(draw);
  draw();
}
