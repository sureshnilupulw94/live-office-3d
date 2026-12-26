import react from '@vitejs/plugin-react'
import topLevelAwait from 'vite-plugin-top-level-await'
import wasm from 'vite-plugin-wasm'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), wasm(), topLevelAwait()],
  server: {
    host: true,
    allowedHosts: ['452fbd0d-4160-43be-bd26-0bdcde613870--5173.northcentralus.adcproxy.io'],
  },
  optimizeDeps: {
    exclude: ['./src/sim/pkg/sim_core.js'],
  },
  build: {
    target: 'esnext',
  },
})
