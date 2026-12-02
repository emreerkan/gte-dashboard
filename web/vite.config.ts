import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The server serves the build under BASE_PATH (default /gte-dashboard), so every
// asset URL is relative. In dev, the API calls go to a local `npm start` on :3030.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:3030', rewrite: (p) => `/gte-dashboard${p}` } },
  },
})
