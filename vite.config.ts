import { defineConfig } from 'vite';

// Only the game's own page: otherwise Vite also scans the HTML pages in art/ and design/.
export default defineConfig({ optimizeDeps: { entries: ['index.html'] } });
