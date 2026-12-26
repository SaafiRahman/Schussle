import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';

/** Recap v2 edits on disk (dev only): /replay/ saves each day's edit to recaps/YYYY-MM-DD.json as
 * you change it, and when that file is changed by hand (or by Claude) the page picks it up at once,
 * without a Rebuild. User, 2026-12-19: Rebuild threw away all their script changes. */
function recapFiles(): Plugin {
  const dir = join(process.cwd(), 'recaps');
  const ours = new Map<string, string>(); // what the page last wrote, so its own saves don't echo back
  const fileOf = (date: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? join(dir, `${date}.json`) : null);
  return {
    name: 'recap-files',
    apply: 'serve',
    configureServer(server) {
      mkdirSync(dir, { recursive: true });
      server.watcher.add(dir);
      server.watcher.on('change', (path) => {
        if (!path.startsWith(dir) || !path.endsWith('.json')) return;
        const date = basename(path, '.json');
        let text = '';
        try {
          text = readFileSync(path, 'utf8');
        } catch {
          return;
        }
        if (ours.get(date) === text) return;
        server.ws.send({ type: 'custom', event: 'recap-file', data: { date } });
      });
      server.middlewares.use('/__recap/', (req, res) => {
        const file = fileOf((req.url ?? '').replace(/^\//, '').split('?')[0]);
        if (!file) return void ((res.statusCode = 400), res.end());
        if (req.method === 'PUT') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            ours.set(basename(file, '.json'), body);
            writeFileSync(file, body);
            res.end('ok');
          });
          return;
        }
        if (!existsSync(file)) return void ((res.statusCode = 404), res.end());
        res.setHeader('Content-Type', 'application/json');
        res.end(readFileSync(file, 'utf8'));
      });
    },
  };
}

/** A story recap's sound for /replay/ (dev only): play it, make it again from the edited words, and
 * put it in the finished video. Runs scripts/recap-story.ts and scripts/recap_audio.py. */
function storySound(): Plugin {
  const kokoro = process.env.KOKORO_PYTHON ?? join(homedir(), 'kokoro/Scripts/python.exe');
  const run = (file: string, args: string[]) => new Promise<string>((ok, no) => {
    execFile(file, args, { cwd: process.cwd(), maxBuffer: 1e7 }, (e, out, err) => (e ? no(new Error((err || `${String(e)} (exit ${e.code})`).trim().split('\n').slice(-3).join('\n'))) : ok(out)));
  });
  let busy = false;
  return {
    name: 'story-sound',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__story/', async (req, res) => {
        const m = /^\/?(\d{4}-\d{2}-\d{2})\/(sound|make|video|clip-sound|clip-make|clip-video)$/.exec((req.url ?? '').split('?')[0]);
        const end = (code: number, text: string) => ((res.statusCode = code), res.end(text));
        if (!m) return void end(404, '');
        const [, day, asked] = m, clip = asked.startsWith('clip-'), what = asked.replace('clip-', ''), folder = join(process.cwd(), 'recaps/audio', clip ? `${day}-clip` : day), story = join(process.cwd(), `recaps/${day}.story.json`);
        if (what === 'sound') {
          const file = join(folder, 'mix.wav');
          if (!existsSync(file)) return void end(404, '');
          res.setHeader('Content-Type', 'audio/wav');
          return void res.end(readFileSync(file));
        }
        // These run programs: only for our own page.
        if (req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}`) return void end(403, 'Not from this page.');
        if (busy) return void end(409, 'Still working on the last one.');
        busy = true;
        try {
          const parts: Buffer[] = [];
          for await (const c of req) parts.push(c as Buffer);
          const body = Buffer.concat(parts);
          if (clip && what === 'make') { // a short clip's sound: no voice, just its crashes and the beat
            const made = JSON.parse(body.toString('utf8')) as { shots: unknown[] };
            writeFileSync(join(process.cwd(), `recaps/${day}.clip.json`), JSON.stringify(made, null, 2));
            await run(kokoro, ['-W', 'ignore', 'scripts/recap_audio.py', 'clip', day, 'none']);
            end(200, 'ok');
          } else if (what === 'make') {
            const now = JSON.parse(readFileSync(story, 'utf8')) as { shots: { line: string; caption?: string; cam: string }[] };
            const mine = JSON.parse(body.toString('utf8')) as { line: string; caption: string; cam: string }[];
            if (mine.length !== now.shots.length) throw new Error('The story file has a different number of shots than the page. Reload.');
            mine.forEach((s, i) => Object.assign(now.shots[i], { line: s.line, caption: s.caption || undefined, cam: s.cam }));
            writeFileSync(story, JSON.stringify(now, null, 2));
            await run(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/recap-story.ts', day]);
            await run(kokoro, ['-W', 'ignore', 'scripts/recap_audio.py', 'mix', day, 'none']);
            end(200, 'ok');
          } else {
            mkdirSync(folder, { recursive: true });
            const raw = join(folder, 'picture.mp4'), out = join(homedir(), `Desktop/schussle-${day}-${clip ? 'clip' : 'final'}.mp4`);
            writeFileSync(raw, body);
            await run(kokoro, ['-W', 'ignore', 'scripts/recap_audio.py', clip ? 'clip' : 'mix', day, raw, out]);
            end(200, out);
          }
        } catch (e) {
          end(500, String((e as Error).message));
        } finally {
          busy = false;
        }
      });
    },
  };
}

// entries: only the game's own pages, otherwise Vite also scans the HTML pages in art/ and design/.
// The overlay video page (/replay/, npm run video) is private: only the game goes into the build.
export default defineConfig({
  plugins: [recapFiles(), storySound()],
  optimizeDeps: { entries: ['index.html', 'replay/index.html'] },
  build: { rolldownOptions: { input: 'index.html' } },
});
