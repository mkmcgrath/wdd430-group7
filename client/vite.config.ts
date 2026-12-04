import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

// The Express server (`npm run dev -w @keyclashr/server`) listens here.
const API_TARGET = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Compile `@keyclashr/shared` from source (see docs/setup.md, "How `shared` is resolved").
    conditions: ['@keyclashr/source', ...defaultClientConditions],
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in dev too, so the session cookie and CSP behave as in production (§9).
    proxy: {
      '/api': API_TARGET,
      '/socket.io': { target: API_TARGET, ws: true },
    },
  },
});
