import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

// Plain vite page for the physics prototype. No Devvit plugin.
export default defineConfig({
  root: here,
  server: {
    host: true,
    fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] },
  },
});
