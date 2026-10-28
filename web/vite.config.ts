import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dos páginas: el catálogo (index.html) y el simulador del bot de WhatsApp (bot.html).
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        bot: fileURLToPath(new URL('./bot.html', import.meta.url)),
      },
    },
  },
})
