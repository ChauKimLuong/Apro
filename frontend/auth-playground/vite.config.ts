import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const backend = {
  target: process.env.APRO_BACKEND_URL || 'http://127.0.0.1:3004',
  changeOrigin: true,
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/auth': backend,
      '/users': backend,
      '/employees': backend,
      '/employee-assignments': backend,
      '/organization': backend,
      '/system-roles': backend,
      '/form-templates': backend,
      '/workflows': backend,
      '/requests': backend,
      '/approval-tasks': backend,
      '/notifications': backend,
    },
  },
});
