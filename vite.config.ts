import { defineConfig } from 'vite';

// entries: only the game's own pages, otherwise Vite also scans the HTML pages in art/ and design/.
// The overlay video page (/replay/, npm run video) is private: only the game goes into the build.
export default defineConfig({
  optimizeDeps: { entries: ['index.html', 'replay/index.html'] },
  build: { rolldownOptions: { input: 'index.html' } },
});
