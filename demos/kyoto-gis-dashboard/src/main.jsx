import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
// Shippori Mincho (SIL OFL 1.1) for headings and place names only; Japanese glyph subsets load on demand.
import '@fontsource/shippori-mincho/600.css';
import './styles.css';
import './depth.css';
import App from './App.jsx';
import { installBarAway } from './lib/barAway.js';

installBarAway();
const start = () => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
// The first render keeps the page busy for most of a second, and a worker cannot start meanwhile: the loading
// animation (public/loader) gets its first picture out before that. It never holds the page back for long.
const loader = window.kyotoLoader;
if (loader?.shown) loader.started.then(start); else start();
