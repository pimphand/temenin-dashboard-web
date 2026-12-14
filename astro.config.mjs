import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

import vue from '@astrojs/vue';

import tailwindcss from '@tailwindcss/vite';
import { attachOrderWebSocket } from './src/lib/order-websocket.js';

let realtime;
const orderRealtime = {
  name: 'temenin-order-websocket',
  hooks: {
    'astro:server:setup'({ server }) {
      if (!server.httpServer) throw new Error('Order WebSocket requires Astro HTTP server mode');
      realtime = attachOrderWebSocket(server.httpServer);
    },
    'astro:server:done'() {
      realtime?.close();
      realtime = undefined;
    },
  },
};

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone', bodySizeLimit: 5 * 1024 * 1024 + 64 * 1024 }),
  integrations: [vue(), orderRealtime],
  markdown: { syntaxHighlight: false },
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "form-action 'self'",
        "img-src 'self' blob:",
        "font-src 'self' https://fonts.gstatic.com",
        "connect-src 'self' https://challenges.cloudflare.com ws://temenin.pemdeslobar.com wss://temenin.pemdeslobar.com",
        'frame-src https://challenges.cloudflare.com',
      ],
      scriptDirective: {
        resources: ["'self'", 'https://challenges.cloudflare.com'],
        hashes: ['sha256-ieoeWczDHkReVBsRBqaal5AFMlBtNjMzgwKvLqi/tSU='],
      },
      styleDirective: { resources: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'] },
    },
  },

  vite: {
    plugins: [tailwindcss()],
  },
});
