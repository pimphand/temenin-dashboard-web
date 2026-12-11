import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Astro generates script hashes and Nginx does not pin build-specific hashes', async () => {
  const [astroConfig, nginxConfig] = await Promise.all([
    readFile(new URL('../astro.config.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../deploy/nginx/temenin.pemdeslobar.com.conf', import.meta.url), 'utf8'),
  ]);

  assert.match(astroConfig, /csp:\s*\{/);
  assert.match(astroConfig, /scriptDirective:\s*\{\s*resources:\s*\["'self'"\]\s*\}/);
  assert.match(nginxConfig, /Content-Security-Policy "frame-ancestors 'none'"/);
  assert.doesNotMatch(nginxConfig, /script-src|sha256-/);
});
