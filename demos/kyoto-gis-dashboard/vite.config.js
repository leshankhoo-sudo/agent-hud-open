import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { assistantRelay } from './server/assistantRelay.js';

// base './' lets the built site run from any sub-path (GitHub Pages, a university server, a USB stick + local server).
// the font packages also list every file in the older .woff format: 144 more files that no browser of the last ten years asks for
const woff2Only = { name: 'woff2-only', enforce: 'pre', transform: (code, id) => (/@fontsource.*\.css/.test(id) ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\((['"])woff\1\)/g, '') : null) };

export default defineConfig({
  base: './',
  // the assistant's relay: /api/assistant adds the Gemini key from this computer (server/assistantRelay.js)
  plugins: [woff2Only, react(), assistantRelay()],
  build: {
    chunkSizeWarningLimit: 1200,
    // the map engine and React change far less often than the site: in files of their own the browser reads them side by
    // side, and keeps them after an update
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/maplibre-gl') && !id.endsWith('.css') ? 'maplibre' : /node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : undefined) } },
  },
});
