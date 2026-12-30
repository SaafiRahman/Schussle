// The chat of a live match, on computers: Enter to type, Enter to send, Esc to close. Messages come with the
// match's check-ins and fade away while you ski; opening it shows them all. The server cleans them (chat_clean in
// supabase/live.sql). Click a name to mute them for this visit, or to report them (npm run reports).
import { LIVE } from '../config.ts';
import { actionOf } from '../keybinds.ts';
import * as online from '../net/online.ts';
import type { LiveMessage } from '../net/online.ts';
import { css, esc } from './people.ts';
import { colourOf } from './skiers.ts';

export interface Chat {
  /** The last message you have, for the check-in (null: no chat here). */
  readonly since: number | null;
  take(list: LiveMessage[] | null | undefined): void;
  setOn(on: boolean): void;
}

const REPORTED: Record<string, string> = { ok: "Reported. Thanks, we'll look at it.", limit: "You've reported a lot today", gone: 'There is nothing to report' };
/** Who you've reported in this match. */
export const reported = new Set<string>();
export async function report(room: string, name: string): Promise<string> {
  const r = await online.liveReport(room, name);
  if (r === 'ok') reported.add(name);
  return REPORTED[r ?? ''] ?? "That didn't send. Try again.";
}

const MUTED = 'schussle.muted';
const WHY: Record<string, string> = { slow: 'Slow down a little', banned: "You can't chat right now, because of messages you sent", name: 'Pick a new name first', gone: "You're not in this match any more" };

export function setupChat(parent: HTMLElement, room: string, startOn: boolean, sync: () => void): Chat {
  const pc = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let on = startOn && pc, last = 0, noteOff = 0;
  let muted: string[] = [];
  try {
    muted = JSON.parse(sessionStorage.getItem(MUTED) ?? '[]');
  } catch {
    /* storage blocked: for this match only */
  }
  const box = document.createElement('div');
  box.id = 'live-chat';
  box.hidden = !on;
  box.innerHTML = `<ol aria-live="polite"></ol><p hidden></p><form><input type="text" maxlength="${LIVE.chatMax}" autocomplete="off" aria-label="Message everyone in the match" placeholder="Message everyone" /></form><button type="button"><kbd>Enter</kbd>Chat</button>`;
  parent.append(box);
  const list = box.querySelector('ol')!, note = box.querySelector('p')!, form = box.querySelector('form')!, input = box.querySelector('input')!;

  const isOpen = () => box.classList.contains('open');
  function open(): void {
    box.classList.add('open');
    input.focus();
    list.scrollTop = list.scrollHeight;
  }
  function close(): void {
    box.classList.remove('open');
    input.blur();
    list.scrollTop = list.scrollHeight;
  }
  function say(text: string, about?: string): void {
    note.textContent = text;
    if (about) note.insertAdjacentHTML('beforeend', ` <button type="button" data-name="${esc(about)}">Report</button>`);
    note.hidden = false;
    clearTimeout(noteOff);
    noteOff = window.setTimeout(() => (note.hidden = true), (about ? 3 : 1) * LIVE.newsTime * 1000);
  }

  // Before the game's own keys (and theirs never see what you type).
  window.addEventListener('keydown', (e) => {
    if (!on || e.target === input || (e.code !== 'Enter' && e.code !== 'NumpadEnter') || e.repeat || actionOf(e.code)) return;
    if ((e.target as Element | null)?.closest?.('input, textarea, select, button, a') || box.getClientRects().length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open();
  }, true);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.code === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(() => document.activeElement !== input && close(), 150)); // (a click on a name comes first)
  box.querySelector('button')!.addEventListener('click', open);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    input.value = '';
    close();
    if (!text) return;
    const r = await online.liveSay(room, text);
    if (r?.ok) return sync();
    if (r?.error === 'empty') return;
    say(WHY[r?.error ?? ''] ?? "That didn't send. Try again.");
    if (!input.value) input.value = text; // (so you don't have to type it again)
  });
  for (const el of [list, note]) el.addEventListener('mousedown', (e) => e.preventDefault()); // the field keeps the keys
  note.addEventListener('click', async (e) => {
    const name = (e.target as Element).closest<HTMLElement>('button[data-name]')?.dataset.name;
    if (!name) return;
    note.textContent = 'Reporting …';
    say(await report(room, name));
  });
  list.addEventListener('click', (e) => {
    const name = (e.target as Element).closest<HTMLElement>('button[data-name]')?.dataset.name;
    if (!name) return;
    muted = muted.includes(name) ? muted.filter((n) => n !== name) : [...muted, name];
    try {
      sessionStorage.setItem(MUTED, JSON.stringify(muted));
    } catch {
      /* storage blocked */
    }
    if (muted.includes(name)) say(`${name} is muted (click again to undo).`, reported.has(name) ? undefined : name);
    else say(`${name} isn't muted any more`);
    showMuted();
  });
  const showMuted = () => list.querySelectorAll<HTMLElement>('li[data-from]').forEach((li) => li.classList.toggle('muted', muted.includes(li.dataset.from!)));

  return {
    get since() { return on ? last : null; },
    take(got) {
      for (const m of got ?? []) {
        if (m.id <= last) continue;
        last = m.id;
        const li = document.createElement('li');
        if (!m.me) li.dataset.from = m.name;
        const c = m.me ? 'var(--yellow)' : m.i === undefined ? '#fff' : css(colourOf(m.i));
        li.innerHTML = `${m.me ? `<b style="color:${c}">You</b>` : `<button type="button" data-name="${esc(m.name)}" title="Mute" style="color:${c}">${esc(m.name)}</button>`} <span>${esc(m.text)}</span>`;
        list.append(li);
        setTimeout(() => li.classList.add('old'), LIVE.chatTime * 1000);
        while (list.children.length > LIVE.chatKeep) list.firstElementChild!.remove();
      }
      if (got?.length) {
        showMuted();
        list.scrollTop = list.scrollHeight;
      }
    },
    setOn(v) {
      on = v && pc;
      box.hidden = !on;
      if (!on && isOpen()) close();
    },
  };
}
