import { defineConfig } from 'vite'

// Static browser game (design doc §2). Relative base so the build drops onto itch.io / any
// static host unchanged. Phaser is chunked out so app code stays cache-friendly.
export default defineConfig({
  base: './',
  server: { port: 5173, open: true },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
})
