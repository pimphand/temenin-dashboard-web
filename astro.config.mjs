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

  vite: {
    plugins: [tailwindcss()],
  },
});
