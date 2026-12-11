import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

import vue from '@astrojs/vue';

import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone', bodySizeLimit: 5 * 1024 * 1024 + 64 * 1024 }),
  integrations: [vue()],

  vite: {
    plugins: [tailwindcss()],
  },
});
