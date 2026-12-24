import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        home: page('./index.html'),
        doctor: page('./doctor/index.html'),
        waves: page('./waves/index.html'),
        text: page('./text/index.html'),
      },
    },
  },
});
