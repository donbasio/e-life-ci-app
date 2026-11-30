// Application web E-LIFE Côte d'Ivoire — build statique pour hébergement mutualisé (LWS),
// installable en PWA sur PC et mobile.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'robots.txt'],
      manifest: {
        name: "E-LIFE Côte d'Ivoire",
        short_name: 'E-LIFE',
        description: 'Gestion des clients, installations domotiques, accès et facturation',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#061318',
        theme_color: '#061318',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // Uniquement l'application elle-même : jamais les données (Supabase) ni les secrets
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/\.well-known/],
        runtimeCaching: []
      }
    })
  ],
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 3000 },
  server: { port: 5190 },
  preview: { port: 5191 }
})
