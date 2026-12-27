import { defineConfig } from 'vite';

// The original wallpapers live beside the site, so the local server has to be allowed to read that folder.
export default defineConfig({ server: { fs: { allow: ['.', '../microworlds assets'] } } });
