import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: '/',  // <--- CAMBIA ESTO (antes decía '/EDUAINEW/')
  plugins: [react()],
})