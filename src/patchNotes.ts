// Patch notes, newest first. Add one entry per release batch (see the vault: Release Process).
// Returning players see the newest entry once in a popup; everyone can read all of them from the
// menu ("What's new"). id must be new for each entry: it's what marks it as seen.
export interface PatchNote {
  id: string; // unique, e.g. the release date: '2026-12-20'
  date: string; // shown as the eyebrow, e.g. 'Dec 20'
  title: string;
  message?: string[]; // paragraphs, a word from the developer (optional)
  notes: string[]; // what changed, one line each
  quiet?: boolean; // true: no popup when the game opens, only the red dot on the bell (an old note, or one not worth interrupting for)
}

export const PATCH_NOTES: PatchNote[] = [
  {
    id: '2026-12-20',
    date: 'Dec 20',
    title: 'Thank you',
    quiet: true, // a message for that day (user, 2026-12-21): no popup any more, just the dot
    message: [
      "I woke up this morning to almost 300 of you on today's mountain. I didn't expect anything like this overnight. I built Schussle hoping a few people would enjoy it, and seeing so many of you racing it means more than I can say. Thank you for playing, for sharing it and for sending feedback.",
      "With that many runs, the leaderboard only showed the top 100, so a lot of you couldn't find yourselves. That's fixed now.",
    ],
    notes: [
      'The leaderboard now shows every run of the day, not just the top 100. Scroll down and more loads.',
      'Your own row stays pinned at the bottom of the board until you scroll to it.',
      "From now on, updates come out in batches, and you'll find notes like these here each time.",
    ],
  },
];
