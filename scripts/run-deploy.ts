// Put the run checker (supabase/functions/run) online, with the game's simulation packed into it.
// Usage: npm run run:deploy             after every change to the simulation or its numbers
//        npm run run:deploy -- --check  only: is the one online the same as this code? (npm run build asks)
// Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const LIVE = 'supabase/functions/run/live.txt'; // fingerprint of the version online (in git)

const out = (await build({
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  build: { write: false, minify: true, target: 'es2022', lib: { entry: 'supabase/functions/run/index.ts', formats: ['es'], fileName: 'index' } },
})) as unknown as { output: { code: string }[] }[];
const code = out[0].output[0].code;
const hash = createHash('sha256').update(code.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);

if (process.argv.includes('--check')) {
  const live = existsSync(LIVE) ? readFileSync(LIVE, 'utf8').trim() : '';
  if (live !== hash) {
    console.error(`run: the simulation changed (${live || 'none'} → ${hash}), but the run checker online is still the old one: it would refuse everyone's runs. Run npm run run:deploy first.`);
    process.exit(1);
  }
  console.log('run: the run checker online matches this code');
} else {
  const env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
  const token = /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(env)?.[1];
  if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
  const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: 'run', entrypoint_path: 'index.js', verify_jwt: false })); // (it checks who's calling itself)
  form.append('file', new Blob([code], { type: 'application/javascript' }), 'index.js');
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/functions/deploy?slug=run`, {
    method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form,
  });
  if (!res.ok) throw new Error(`Supabase: ${res.status} ${(await res.text()).slice(0, 300)}`);
  writeFileSync(LIVE, `${hash}\n`);
  console.log(`run: online (${hash}, ${Math.round(code.length / 1024)} KB)`);
}
