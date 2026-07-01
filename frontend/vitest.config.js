import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()], // Enables React support in Vite
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: './src/tests/setup.js',   // runs before every spec
  },
})
