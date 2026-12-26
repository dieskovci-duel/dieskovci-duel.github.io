import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relatívne cesty: funguje na GitHub Pages pod /Duel_Game/ aj lokálne.
  base: './',
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'] },
      manifest: {
        name: 'Duel – rodinný kvíz',
        short_name: 'Duel',
        description: 'Rodinný kvíz pre dva tímy, pri jednej obrazovke aj online.',
        lang: 'sk',
        start_url: '.',
        scope: '.',
        display: 'fullscreen',
        background_color: '#17111f',
        theme_color: '#17111f',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
