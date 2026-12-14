import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

declare const process: { env: { VITE_API_PROXY?: string } };

const apiProxyPort = process.env.VITE_API_PROXY ?? '3001';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': { target: `http://127.0.0.1:${apiProxyPort}`, changeOrigin: true },
      '/socket.io': { target: `http://127.0.0.1:${apiProxyPort}`, ws: true, changeOrigin: true },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
