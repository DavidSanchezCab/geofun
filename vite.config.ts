import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// GEOFUN_BASE permite publicar en una subcarpeta (por ejemplo GitHub Pages: /geofun/).
export default defineConfig({
  base: process.env.GEOFUN_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  build: { chunkSizeWarningLimit: 1600 },
})
