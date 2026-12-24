// Feedback and bug reports: a popup form (Settings → Send feedback) that sends to send_feedback in
// supabase/schema.sql. Read what comes in with npm run feedback. Along with the message it sends a
// few details that help fix bugs (device, browser, screen, day, game version): see info() below,
// and the privacy page.
// Our answers (npm run feedback -- --reply ID "text") show in a popup on the menu once, and stay under the bell (src/news.ts).
import { myReplies, seenReply, sendFeedback, type Reply } from './net/online.ts';
import { PATCH_NOTES } from './patchNotes.ts';

type Kind = 'bug' | 'idea' | 'other';
const PLACEHOLDER: Record<Kind, string> = {
  bug: 'What happened, and what were you doing when it did?',
  idea: 'What would make Schussle better?',
  other: "What's on your mind?",
};
const ERRORS: Record<string, string> = {
  empty: 'Write a few words first.',
  limit: "That's 10 messages today. Thanks! Send more tomorrow.",
  name: "Couldn't send right now. Try again in a moment.",
  offline: "Couldn't send. Check your connection and try again.",
};

export interface FeedbackUI {
  open(kind?: Kind): void;
  close(): void;
  readonly isOpen: boolean;
  /** Show answers to their feedback, one at a time, once `free` says nothing else is up. */
  showReplies(free: () => boolean): void;
  /** Close the answer on screen. False: none is. */
  closeReply(): boolean;
  /** Every answer they've had. */
  readonly replies: Reply[];
  openReply(id: number): void;
}

export function setupFeedback(opts: {
  /** Extra details for bug reports (the day, the track, graphics mode…). */
  extra: () => Record<string, unknown>;
  /** Hide with the slide-out animation (main.ts leavePopup). */
  leave: (el: HTMLElement) => void;
  /** The list of answers, or what they've seen of it, changed. */
  onReplies: () => void;
  /** A gift came with an answer: what they have now. */
  onGift: (now: { coins: number; free: number }) => void;
  globe: string; // the snow globe's picture
}): FeedbackUI {
  const root = document.getElementById('feedback')!;
  const form = root.querySelector('form')!;
  const text = document.getElementById('feedback-text') as HTMLTextAreaElement;
  const contact = document.getElementById('feedback-contact') as HTMLInputElement;
  const err = document.getElementById('feedback-err')!;
  const send = document.getElementById('feedback-send')!;
  const kinds = [...root.querySelectorAll<HTMLButtonElement>('.fb-kind button')];
  let kind: Kind = 'bug';
  let sending = false;

  const pick = (k: Kind) => {
    kind = k;
    kinds.forEach((b) => {
      b.classList.toggle('on', b.dataset.kind === k);
      b.setAttribute('aria-checked', String(b.dataset.kind === k));
    });
    text.placeholder = PLACEHOLDER[k];
  };
  kinds.forEach((b) => b.addEventListener('click', () => pick(b.dataset.kind as Kind)));

  const info = (): Record<string, unknown> => ({
    version: PATCH_NOTES[0]?.id ?? null,
    device: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse',
    browser: navigator.userAgent.slice(0, 300),
    screen: `${innerWidth}x${innerHeight}@${Math.round(devicePixelRatio * 100) / 100}`,
    ...opts.extra(),
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    if (text.value.trim().length < 3) {
      err.textContent = ERRORS.empty;
      text.focus();
      return;
    }
    sending = true;
    err.textContent = '';
    send.textContent = 'SENDING…';
    const res = await sendFeedback(kind, text.value, contact.value.trim(), info());
    sending = false;
    send.textContent = 'SEND';
    if (res !== 'ok') {
      err.textContent = ERRORS[res ?? 'offline'] ?? ERRORS.offline;
      return;
    }
    text.value = '';
    root.classList.add('sent');
    setTimeout(() => {
      close();
      setTimeout(() => root.classList.remove('sent'), 400);
    }, 1400);
  });
  document.getElementById('feedback-cancel')!.addEventListener('click', () => close());
  root.addEventListener('click', (e) => e.target === root && close()); // the dimmed area around the card

  function close(): void {
    if (root.hidden || root.classList.contains('leaving')) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    opts.leave(root);
  }

  const reply = document.getElementById('reply')!;
  let replies: Reply[] = [];
  let shown: Reply | null = null; // on screen
  function openReply(r: Reply | undefined): void {
    if (!r) return;
    shown = r;
    document.getElementById('reply-yours')!.textContent = r.message;
    document.getElementById('reply-text')!.textContent = r.reply;
    const gift = document.getElementById('reply-gift')!, coins = r.coins ?? 0, globes = r.globes ?? 0;
    gift.hidden = coins + globes === 0;
    gift.innerHTML = `<b>${r.seen ? 'Your thank-you' : 'A thank-you for you'}</b>` + (coins ? `<span><i class="coin" aria-hidden="true"></i>+${coins.toLocaleString('en-US')}</span>` : '')
      + (globes ? `<span>${opts.globe}+${globes} snow globe${globes === 1 ? '' : 's'}</span>` : '');
    document.getElementById('reply-ok')!.firstElementChild!.textContent = !r.seen && coins + globes > 0 ? 'CLAIM' : 'GOT IT';
    reply.hidden = false;
  }
  function closeReply(): boolean {
    if (reply.hidden || reply.classList.contains('leaving')) return false;
    if (shown && !shown.seen) {
      shown.seen = true;
      const gift = (shown.coins ?? 0) + (shown.globes ?? 0) > 0;
      void seenReply(shown.id).then((now) => now && gift && opts.onGift(now));
      opts.onReplies();
    }
    shown = null;
    opts.leave(reply);
    return true;
  }
  document.getElementById('reply-ok')!.addEventListener('click', () => closeReply());

  return {
    closeReply,
    showReplies(free) {
      void myReplies().then((r) => {
        replies = r ?? [];
        opts.onReplies();
        const timer = setInterval(() => {
          const next = replies.find((x) => !x.seen);
          if (!next) return clearInterval(timer);
          if (reply.hidden && free()) openReply(next);
        }, 1000);
      });
    },
    get replies() {
      return replies;
    },
    openReply: (id) => openReply(replies.find((r) => r.id === id)),
    open(k = kind) {
      pick(k);
      err.textContent = '';
      root.classList.remove('sent');
      root.hidden = false;
      text.focus();
    },
    close,
    get isOpen() {
      return !root.hidden;
    },
  };
}
