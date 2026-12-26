import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createApi } from './server/index.ts';

// `npm test` takes care of this. It is for tests started in another way, which would all fail without saying why.
if (process.env.VITEST && /^[a-z]:/.test(process.cwd())) {
  throw new Error(`The tests cannot run from ${process.cwd()}, because the drive letter is small. Use "npm test", or go to the folder again with a capital letter.`);
}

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
