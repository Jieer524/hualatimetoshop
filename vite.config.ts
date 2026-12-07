import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        id: '/',
        name: 'TimeToShop',
        short_name: 'TimeToShop',
        description: 'Keep a shared household purchase history and see what may be due next.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f5f8f7',
        theme_color: '#103c38',
        icons: [
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      injectManifest: { maximumFileSizeToCacheInBytes: 3_000_000 },
    }),
  ],
});
