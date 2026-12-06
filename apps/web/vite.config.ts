import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The web app is independent of the server: it only talks HTTP. In dev, /api is proxied.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5317,
    proxy: { '/api': { target: process.env.FACTORY_API ?? 'http://127.0.0.1:4317', ws: true } },
  },
})
