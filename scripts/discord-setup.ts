// Set up the Discord server: categories, channels, a welcome message and the webhooks the game posts through.
// Needs DISCORD_BOT_TOKEN in .env.local (and DISCORD_SERVER_ID if the bot is in more than one server).
// Only adds what's missing: never deletes, renames or changes a channel that's already there. Safe to run again.
// Saves each webhook's address to .env.local as DISCORD_HOOK_...: they're secret, anyone who has one can post.
// Usage: node --experimental-strip-types --no-warnings scripts/discord-setup.ts          only shows what it would do
//        node --experimental-strip-types --no-warnings scripts/discord-setup.ts --go     does it
//        node --experimental-strip-types --no-warnings scripts/discord-setup.ts --plan   the layout, without a token
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

interface Room { name: string; topic: string; readOnly?: boolean; secret?: boolean; hook?: string; hello?: string }
const LAYOUT: { category: string; rooms: Room[] }[] = [
  { category: 'Information', rooms: [
    { name: 'welcome-and-rules', topic: 'What Schussle is and where things go', readOnly: true, hello: [
      '# Welcome to Schussle ⛷️',
      'One new mountain every day, the same for everyone. Ski it as many times as you like and climb the board before midnight US Eastern.',
      '**Play:** <https://schussle.com/?ref=discord>',
      '',
      '**Rules**',
      '1. Be nice. No slurs, harassment or spam.',
      '2. Keep it safe for all ages.',
      '3. No cheating, and no sharing ways to cheat. Found a bug? Send it to the developer privately.',
      '4. Follow the [Discord TOS](<https://discord.com/terms>).',
    ].join('\n') },
    { name: 'announcements', topic: 'Updates and patch notes', readOnly: true, hook: 'ANNOUNCEMENTS' },
  ] },
  { category: 'The mountain', rooms: [
    { name: 'daily-results', topic: "Yesterday's podium and today's new mountain, every night", readOnly: true, hook: 'DAILY' },
    { name: 'records', topic: "Every time someone takes #1 on today's mountain", readOnly: true, hook: 'RECORDS' },
  ] },
  { category: 'Text Channels', rooms: [
    { name: 'general', topic: 'Talk about anything Schussle' },
    { name: 'replays', topic: 'Share your runs, race links and clips', hook: 'REPLAYS' },
  ] },
  { category: 'Help make the game', rooms: [
    { name: 'ideas', topic: 'What should Schussle have next?' },
    { name: 'bugs', topic: 'Something broken? Say what happened, and your device and browser' },
  ] },
  { category: 'Developer', rooms: [
    { name: 'dev-feeds', topic: 'Straight from the game: feedback as it comes in', secret: true, hook: 'DEV' }, // only the server's owner (and admins) and the bot see it
  ] },
];

// Highest first (the name's colour comes from someone's highest role, and of two new roles the older one is higher). How people look, never what they may do (no permissions): `apart` lists them on their own in the member list.
const ROLES: { name: string; colour: number; apart: boolean }[] = [
  { name: 'Supporter', colour: 0xff7a1a, apart: true }, // bought the supporter pack: flame orange, as by their name in the game
  { name: 'Schussler', colour: 0x4fc0ea, apart: true }, // plays the game
];

const TEXT = 0, CATEGORY = 4;
const VIEW = 1n << 10n, SEND = 1n << 11n, THREADS = (1n << 35n) | (1n << 36n);
const go = process.argv.includes('--go');
const stop = (why: string): never => { console.error(`discord: ${why}`); process.exit(1); };

if (process.argv.includes('--plan')) {
  for (const c of LAYOUT) {
    console.log(c.category);
    for (const r of c.rooms) console.log(`  #${r.name}${r.readOnly ? ' (read-only)' : ''}${r.hook ? ' [webhook]' : ''}: ${r.topic}`);
  }
  for (const r of ROLES) console.log(`@${r.name}`);
  process.exit(0);
}

const env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
const read = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]*?)"?\\s*$`, 'm').exec(env)?.[1] ?? '';
const token = read('DISCORD_BOT_TOKEN');
if (!token) stop('DISCORD_BOT_TOKEN has to be in .env.local.');

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (let tries = 0; ; tries++) {
    const res = await fetch(`https://discord.com/api/v10/${path}`, {
      method,
      headers: { authorization: `Bot ${token}`, 'content-type': 'application/json', 'user-agent': 'DiscordBot (https://schussle.com, 1.0)' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429 && tries < 5) {
      const wait = ((await res.json()) as { retry_after: number }).retry_after;
      await new Promise((r) => setTimeout(r, wait * 1000 + 250));
      continue;
    }
    if (!res.ok) stop(`${method} ${path.replace(/webhooks\/.*/, 'webhooks')} failed (${res.status}): ${(await res.text()).slice(0, 400)}`);
    return (await res.json()) as T;
  }
}

interface Channel { id: string; name: string; type: number; parent_id: string | null }
interface Hook { id: string; name: string; token?: string }
const me = await api<{ id: string; username: string }>('GET', 'users/@me');
const servers = await api<{ id: string; name: string }[]>('GET', 'users/@me/guilds');
const wanted = read('DISCORD_SERVER_ID');
const matches = wanted ? servers.filter((s) => s.id === wanted) : servers;
if (matches.length !== 1) stop(`${matches.length ? 'the bot is in several servers: put the right one in .env.local as DISCORD_SERVER_ID' : "the bot isn't in the server yet"} (${servers.map((s) => `${s.name} ${s.id}`).join(', ') || 'none'})`);
const server = matches[0];
console.log(`discord: ${me.username} in "${server.name}"${go ? '' : ' (only looking: add --go to do it)'}`);

const channels = await api<Channel[]>('GET', `guilds/${server.id}/channels`);
console.log(`  there now: ${channels.map((c) => c.name).join(', ') || 'nothing'}`);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const roles = await api<{ id: string; name: string; position: number }[]>('GET', `guilds/${server.id}/roles`);
for (const r of ROLES) {
  if (roles.some((x) => same(x.name, r.name))) { console.log(`  = @${r.name} is there already, left as it is`); continue; }
  console.log(`  + @${r.name}`);
  if (go) await api('POST', `guilds/${server.id}/roles`, { name: r.name, color: r.colour, hoist: r.apart, mentionable: false, permissions: '0' });
}

for (const c of LAYOUT) {
  let parent = channels.find((x) => x.type === CATEGORY && same(x.name, c.category));
  if (!parent) {
    console.log(`  + category ${c.category}`);
    if (go) parent = await api<Channel>('POST', `guilds/${server.id}/channels`, { name: c.category, type: CATEGORY });
  }
  for (const r of c.rooms) {
    let room = channels.find((x) => x.type !== CATEGORY && same(x.name, r.name));
    if (room) {
      console.log(`  = #${r.name} is there already, left as it is`);
      // The welcome goes into a channel that's already there only while nobody has written in it.
      if (r.hello && (await api<unknown[]>('GET', `channels/${room.id}/messages?limit=1`)).length === 0) {
        console.log('    + the welcome message');
        if (go) await api('POST', `channels/${room.id}/messages`, { content: r.hello, allowed_mentions: { parse: [] } });
      }
    }
    else {
      console.log(`  + #${r.name}${r.readOnly ? ' (read-only)' : r.secret ? ' (private)' : ''}`);
      if (go) {
        room = await api<Channel>('POST', `guilds/${server.id}/channels`, {
          name: r.name, type: TEXT, topic: r.topic, parent_id: parent!.id,
          // Read-only: nobody writes but the bot (webhooks aren't held back by this). The @everyone role has the server's own id.
          permission_overwrites: r.readOnly ? [
            { id: me.id, type: 1, allow: String(SEND), deny: '0' },
            { id: server.id, type: 0, allow: '0', deny: String(SEND | THREADS) },
          ] : r.secret ? [
            { id: me.id, type: 1, allow: String(VIEW | SEND), deny: '0' },
            { id: server.id, type: 0, allow: '0', deny: String(VIEW) },
          ] : [],
        });
        if (r.hello) await api('POST', `channels/${room.id}/messages`, { content: r.hello, allowed_mentions: { parse: [] } });
      }
    }
    if (!r.hook) continue;
    const key = `DISCORD_HOOK_${r.hook}`;
    if (read(key)) { console.log(`    webhook ${key} is in .env.local already`); continue; }
    console.log(`    + webhook ${key}`);
    if (!go) continue;
    const had = (await api<Hook[]>('GET', `channels/${room!.id}/webhooks`)).find((h) => h.name === 'Schussle' && h.token);
    const hook = had ?? await api<Hook>('POST', `channels/${room!.id}/webhooks`, { name: 'Schussle' });
    const now = readFileSync('.env.local', 'utf8'); // read again: something else may have added to it
    appendFileSync('.env.local', `${now.endsWith('\n') ? '' : '\n'}${key}=https://discord.com/api/webhooks/${hook.id}/${hook.token}\n`);
  }
}
console.log(go ? 'discord: done' : 'discord: nothing changed');
