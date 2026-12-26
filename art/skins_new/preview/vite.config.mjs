// The skins preview: npx vite -c art/skins_new/preview/vite.config.mjs, then ?items=helmet.viking,jacket.bell+helmet.chef
// (a row per comma, + wears them together; &views=menu,back,tuckF,tuckS,tuckB,carveL,carveF,game&s=230). Pictures: shot.mjs.
import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), game = path.resolve(here, '../../..');
export default {
  root: here, publicDir: path.join(game, 'public'), cacheDir: path.join(os.tmpdir(), 'schussle-skins-preview'),
  resolve: { alias: [{ find: '@game', replacement: path.join(game, 'src') }] },
  server: { port: 5199, strictPort: true, fs: { strict: false }, hmr: false },
};
