// Post the newest patch note (src/patchNotes.ts) to #announcements. By hand, once the update is live and checked.
// Needs DISCORD_HOOK_ANNOUNCEMENTS in .env.local (scripts/discord-setup.ts makes it).
// Usage: npm run announce                       show it, send nothing
//        npm run announce -- --send             post it
//        npm run announce -- --send --everyone  … and ping everyone
import { readFileSync } from 'node:fs';
import { PATCH_NOTES } from '../src/patchNotes.ts';

const n = PATCH_NOTES[0], send = process.argv.includes('--send'), everyone = process.argv.includes('--everyone');
const notes = n.notes.filter((t) => !/has a Discord/i.test(t)); // (they're reading it there)
const text = [n.tldr && `**TL;DR:** ${n.tldr}`, ...(n.message ?? []), notes.map((t) => `• ${t}`).join('\n'), '**[Play today\'s mountain](https://schussle.com)**'].filter(Boolean).join('\n\n');
if (text.length > 4096) throw new Error(`Too long for Discord: ${text.length} of 4096 characters.`);
const post = {
  content: everyone ? '@everyone' : '',
  embeds: [{ title: `${n.version ? `v${n.version}: ` : ''}${n.title}`, url: 'https://schussle.com', description: text, color: 0xffc21a }],
  allowed_mentions: { parse: everyone ? ['everyone'] : [] },
};
console.log(`${post.content}\n${post.embeds[0].title}\n\n${text}\n`);
if (!send) console.log('Nothing sent. Add --send to post it.');
else {
  const hook = /^\s*DISCORD_HOOK_ANNOUNCEMENTS\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1];
  if (!hook) throw new Error('No DISCORD_HOOK_ANNOUNCEMENTS in .env.local.');
  const res = await fetch(`${hook}?wait=true`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(post) });
  if (!res.ok) throw new Error(`Discord: ${res.status} ${(await res.text()).slice(0, 200)}`);
  console.log(`Posted to #announcements${((await res.json()) as { mention_everyone?: boolean }).mention_everyone ? ', everyone pinged' : ''}.`);
}
