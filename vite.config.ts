import { defineConfig } from 'vite';

// Only the game's own pages (the game, and the overlay video at /replay/): otherwise Vite also
// scans the HTML pages in art/ and design/.
const pages = ['index.html', 'replay/index.html'];
export default defineConfig({ optimizeDeps: { entries: pages }, build: { rolldownOptions: { input: pages } } });
