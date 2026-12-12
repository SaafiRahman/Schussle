import fs from 'node:fs';
const S = 'C:/Users/saafi/AppData/Local/Temp/claude/s/819660334660/scratchpad';
export default {
  root: 'C:/Homework/Skidle', cacheDir: S + '/vitecache2', server: { port: 5198, strictPort: true, hmr: false },
  plugins: [{ name: 'preview-skins', enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0].endsWith('/src/cosmetics.ts')) return;
      const extra = JSON.parse(fs.readFileSync(S + '/harness/items.json', 'utf8'));
      for (const [cat, list] of Object.entries(extra)) {
        const at = code.indexOf(`id: '${cat}', name:`); const i = code.indexOf('items: [', at) + 8;
        code = code.slice(0, i) + '/*new*/' + code.slice(i); const e = code.indexOf(']', i);
        code = code.slice(0, e) + (code.slice(0, e).trimEnd().endsWith(',') ? '' : ',') + list.map(([id, name, rarity]) => `{ id: '${id}', name: '${name}', rarity: '${rarity}' }`).join(',') + code.slice(e);
      }
      return code.replace("return isStarter(cat, item) || owned.has(itemKey(cat, item));", 'return true || owned.has(isStarter(cat, item) + itemKey(cat, item));');
    },
    configureServer(s) { s.middlewares.use((q, r, n) => { const m = /\/models\/skier\/([a-z_.]+\.glb)/.exec(q.url); const f = m && 'C:/Homework/Skidle/art/skins_new/glb/' + m[1]; if (f && fs.existsSync(f)) { r.setHeader('content-type', 'model/gltf-binary'); r.end(fs.readFileSync(f)); } else n(); }); } }],
};
