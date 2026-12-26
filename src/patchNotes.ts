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
  discord?: boolean; // a Join the Discord button under it
  quiet?: boolean; // true: no popup when the game opens, only the red dot on the bell (an old note, or one not worth interrupting for)
}

export const PATCH_NOTES: PatchNote[] = [
  {
    id: '2026-12-27', // (set to the day it goes live)
    version: '1.4',
    date: 'Dec 27',
    title: 'Turn it up',
    tldr: 'The game has music now, opening a snow globe is a lot more exciting, your skier moves better, and there are new skins to find.',
    notes: [
      'Music: every mountain has its own tune, and it builds up the faster you go. It has its own slider in Settings.',
      'Snow globes: every crack can light the globe up a rarity. Watch the colour.',
      'New legendary set: Dynamo, power armour with jet boots.',
      'More new skins: Astronaut, Dragon and Hockey, katana poles, and two new trails, Starry and Ink brush.',
      'Your skier lands with their knees, looks into turns, pushes off at the start and balances in the air.',
      'New sounds all round: gates ring higher the more you hit in a row, and trees whoosh by when you only just miss them.',
      'Skiing itself is the same as before, so your times and replays still count.',
    ],
  },
  {
    id: '2026-12-26',
    version: '1.3',
    date: 'Dec 26',
    title: 'Take a bow',
    tldr: "The top three get a podium ceremony and bigger prizes, your skier can celebrate with emotes, you can put your country's flag by your name, and there's also a new secret title to earn.",
    message: [
      "Winning a day or getting on a podium is getting an upgrade. The first time you open the game each day, yesterday's top three jump onto the podium to celebrate. You can also rep your country now and it will appear on the leaderboard.",
    ],
    notes: [
      "Yesterday's podium: a short ceremony when you open the game on a new day. You can skip it at any time, or turn it off in Settings.",
      'Bigger podium prizes: 500, 300 and 150 coins for 1st, 2nd and 3rd, plus 5, 3 and 1 snow globes.',
      'Emotes: your skier now celebrates after your runs, and on the podium if you make it. You can buy more emotes from the customize menu.',
      "Flags: show your country by your name on the leaderboard. Pick one with the Name & flag button there (It's completely optional).",
      'Schussle now has a Discord! Talk lines with other Schusslers and see the results every night. The link is in Settings too.',
      'Post to Discord: show off your best run of the day from the finish screen or its replay. Others can watch it and race your ghost.',
      "There's a new secret title out there, from one of your ideas. Hint: only one person a day can earn it.",
      'Fixed: on phones, the replay bar covered the Done button when picking skiers to compare.',
    ],
    discord: true,
  },
  {
    id: '2026-12-24', // (the 23rd already had one; this keeps them apart in the daily report too)
    version: '1.2',
    date: 'Dec 23 (again)',
    title: 'Ski with friends',
    tldr: 'Add friends, watch up to 10 runs side by side, and choose who can watch yours.',
    message: [
      "Skiing is more fun with friends, so now you can add yours, watch your runs together and see exactly where you're winning or losing time. And if you'd rather keep your line a secret, you can now make your replays private until the day is over.",
      'A lot of this update came straight from your feedback: comparing replays with friends, seeing attempts and time played, a title for skiing backwards (and some other titles too), and a tree crashing bug. Thank you all for the feedback! Please keep them coming! (Settings → Send feedback)',
    ],
    notes: [
      'Friends: add players by name from the new Friends button on the menu. A green dot shows who is online, and the leaderboard has a Friends tab too.',
      'Compare replays: open any replay, press Compare, and watch up to 10 skiers go down together with live gaps.',
      'Cinematic view: a new replay camera. You can also hide the controls.',
      "Private replays: choose who can watch your runs on today's mountain, with Public, Friends or Private. Every run opens once the day is over, and the player just behind you still races your ghost.",
      'Attempts and time skied now show on the leaderboard and on profiles. You can turn them off on the leaderboard in Settings.',
      '9 new titles, including Wrong Way: get bronze or better skiing backwards. Your past runs already count for seven of them.',
      'Titles now show their rarity and how many players own them, with yours listed first.',
      'Fixed: crashing into trees and rocks you had clearly jumped over, from the Dec 25 mountain on.',
    ],
  },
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
