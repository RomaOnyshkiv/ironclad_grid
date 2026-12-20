import { defaultClientConditions, defineConfig } from 'vite';

const SERVER_PORT = process.env.PORT ?? '8000';

export default defineConfig({
  resolve: {
    conditions: ['source', ...defaultClientConditions],
  },
  define: {
    __RELEASE__: JSON.stringify(process.env.RELEASE_NAME ?? 'dev'),
  },
  server: {
    port: 5173,
    proxy: {
      '/ws': { target: `ws://localhost:${SERVER_PORT}`, ws: true },
      '/health': `http://localhost:${SERVER_PORT}`,
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
});
