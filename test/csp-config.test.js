import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Astro allows the blocked inline script hash and Nginx does not pin build-specific hashes', async () => {
  const [astroConfig, nginxConfig] = await Promise.all([
    readFile(new URL('../astro.config.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../deploy/nginx/temenin.pemdeslobar.com.conf', import.meta.url), 'utf8'),
  ]);

  assert.match(astroConfig, /csp:\s*\{/);
  assert.match(astroConfig, /scriptDirective:\s*\{\s*resources:\s*\["'self'",\s*'https:\/\/challenges\.cloudflare\.com'\]/);
  assert.ok(astroConfig.includes("hashes: ['sha256-ieoeWczDHkReVBsRBqaal5AFMlBtNjMzgwKvLqi/tSU=']"));
  assert.match(astroConfig, /frame-src https:\/\/challenges\.cloudflare\.com/);
  assert.match(astroConfig, /connect-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.match(nginxConfig, /Content-Security-Policy "frame-ancestors 'none'"/);
  assert.doesNotMatch(nginxConfig, /script-src|sha256-/);
});
