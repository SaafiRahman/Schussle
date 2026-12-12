export default {
  root: 'C:/Users/saafi/AppData/Local/Temp/claude/s/819660334660/scratchpad/harness',
  publicDir: 'C:/Users/saafi/AppData/Local/Temp/claude/s/819660334660/scratchpad/pub',
  cacheDir: 'C:/Users/saafi/AppData/Local/Temp/claude/s/819660334660/scratchpad/vitecache',
  resolve: { alias: [{ find: '@game', replacement: 'C:/Homework/Skidle/src' }, { find: /^three$/, replacement: 'C:/Homework/Skidle/node_modules/three/build/three.module.js' }, { find: /^three\/examples/, replacement: 'C:/Homework/Skidle/node_modules/three/examples' }] },
  server: { port: 5199, strictPort: true, fs: { strict: false }, hmr: false },
};
