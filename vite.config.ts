import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';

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

// entries: only the game's own pages, otherwise Vite also scans the HTML pages in art/ and design/.
// The overlay video page (/replay/, npm run video) is private: only the game goes into the build.
export default defineConfig({
  plugins: [recapFiles()],
  optimizeDeps: { entries: ['index.html', 'replay/index.html'] },
  build: { rolldownOptions: { input: 'index.html' } },
});
