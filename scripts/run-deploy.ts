// Put a run checker online, with the game's simulation packed into it: supabase/functions/run (the
// leaderboard), or with --live supabase/functions/live (live matches; npm run live:deploy).
// Usage: npm run run:deploy             after every change to the simulation or its numbers
//        npm run run:deploy -- --check  only: is the one online the same as this code? (npm run build asks)
// Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const NAME = process.argv.includes('--live') ? 'live' : 'run';
const LIVE = `supabase/functions/${NAME}/live.txt`; // fingerprint of the version online (in git)

const out = (await build({
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  build: { write: false, minify: true, target: 'es2022', lib: { entry: `supabase/functions/${NAME}/index.ts`, formats: ['es'], fileName: 'index' } },
})) as unknown as { output: { code: string }[] }[];
const code = out[0].output[0].code;
const hash = createHash('sha256').update(code.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);

if (process.argv.includes('--check')) {
  const live = existsSync(LIVE) ? readFileSync(LIVE, 'utf8').trim() : '';
  if (live !== hash) {
    console.error(`${NAME}: the simulation changed (${live || 'none'} → ${hash}), but the run checker online is still the old one: it would refuse everyone's runs. Run npm run ${NAME}:deploy first.`);
    process.exit(1);
  }
  console.log(`${NAME}: the run checker online matches this code`);
} else {
  const env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
  const token = /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(env)?.[1];
  if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
  const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: NAME, entrypoint_path: 'index.js', verify_jwt: false })); // (it checks who's calling itself)
  form.append('file', new Blob([code], { type: 'application/javascript' }), 'index.js');
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/functions/deploy?slug=${NAME}`, {
    method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form,
  });
  if (!res.ok) throw new Error(`Supabase: ${res.status} ${(await res.text()).slice(0, 300)}`);
  writeFileSync(LIVE, `${hash}\n`);
  console.log(`${NAME}: online (${hash}, ${Math.round(code.length / 1024)} KB)`);
}
