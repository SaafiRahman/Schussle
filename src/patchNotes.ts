// Patch notes, newest first. Add one entry per release batch (see the vault: Release Process).
// Returning players see the newest entry once in a popup; everyone can read all of them from the
// menu ("What's new"). id must be new for each entry: it's what marks it as seen.
export interface PatchNote {
  id: string; // unique, e.g. the release date: '2026-12-20'
  version?: string; // the game version it came with ('1.1'; VERSION in config.ts)
  date: string; // shown as the eyebrow, e.g. 'Dec 20'
  title: string;
  tldr?: string; // one line at the top for people who won't read the rest (user, 2026-12-22)
  message?: string[]; // paragraphs, a word from the developer (optional)
  notes: string[]; // what changed, one line each
  quiet?: boolean; // true: no popup when the game opens, only the red dot on the bell (an old note, or one not worth interrupting for)
}

export const PATCH_NOTES: PatchNote[] = [
  {
    id: '2026-12-23', // the release date: change it (and date) if it goes out on another day
    version: '1.1',
    date: 'Dec 23',
    title: 'A dead heat',
    tldr: 'Times now go to the thousandth, you can ski the last 7 days of mountains (the supporter pack unlocks every mountain, forever), and you can send feedback from Settings.',
    message: [
      "On Dec 20, martijn and Kryck007 both finished the mountain in 25.65 seconds. As far as anyone could see, it was a tie for first. Underneath, martijn was faster by six thousandths of a second (25.645 to 25.651), but the game only showed two decimals.",
      "So times now show to the thousandth. And since they shared first place on the board everyone saw, I decided to give them both a secret, one-of-a-kind title to commemorate it: Dead Heat.",
      "Some of you told me one mountain a day isn't enough. So now you can go back: open Past mountains to pick any of the last 7 days, free for everyone. The supporter pack now unlocks every mountain there's ever been, and every one still to come, forever. A day's results stay exactly as they were when it ended. Runs skied afterwards show up as after-hours runs, which you can switch on to see how you stack up.",
      "Going back pays too, at half coins, so it's worth doing without ever beating today's mountain. Today is still where the streak, the podium and the full rewards are.",
      "Lastly, if something breaks or you have an idea, there's now a feedback form in Settings. It comes straight to me.",
    ],
    notes: [
      'Times now show to the thousandth of a second, everywhere.',
      'Past mountains: ski any of the last 7 days for free.',
      'Supporter pack: now also unlocks every past mountain, forever. Already a supporter? They are all yours.',
      "Runs on a past mountain show on its leaderboard as after-hours runs, marked with a clock. Turn After hours on or off; the day's own results never change.",
      'Past mountains pay half coins for your first finish and each medal, and past runs count for quests and titles.',
      "New titles: beat a past mountain's winning time for Time Traveler, five of them for History Maker.",
      'A calendar to pick a mountain (press K), with your best time on each day.',
      'Send feedback or report a bug from Settings.',
    ],
  },
  {
    id: '2026-12-20',
    version: '1.0',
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
