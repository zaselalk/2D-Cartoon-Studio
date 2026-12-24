import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createApi } from './server/index.ts';

function studioApi(): Plugin {
  return {
    name: 'studio-api',
    configureServer(server) {
      server.middlewares.use('/api', createApi(server.config.root));
    },
  };
}

export default defineConfig({
  plugins: [react(), studioApi()],
  server: {
    port: 5173,
    strictPort: true,
    host: 'localhost',
    // Saving a project or export must not reload the page.
    watch: { ignored: ['**/projects/**', '**/exports/**', '**/library/*-item/**', '**/library/.trash/**'] },
  },
});
