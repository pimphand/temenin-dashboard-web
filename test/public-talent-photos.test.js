import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
const profileUpdateMigration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
const publicView = migration.split('CREATE VIEW temenin_api.public_talents')[1].split('CREATE VIEW temenin_api.public_partners')[0];

test('public talent photos come from approved portrait uploads or bundled portrait assets', () => {
  assert.match(publicView, /a\.status = 'approved'/);
  assert.match(publicView, /a\.photo_storage_keys/);
  assert.match(publicView, /partner-\(0\[1-9\]\|1\[0-2\]\)\[\.\]jpg/);
  assert.match(publicView, /uploads\/\[a-f0-9\]\{48\}/);
  assert.doesNotMatch(publicView, /ktp_storage_key|ktp_mime/);
  assert.doesNotMatch(publicView, /p\.image_url\s+AS image_url|p\.gallery_urls\s+AS gallery_urls/);
});

test('a mitra profile photo update takes precedence in the public view', () => {
  const view = profileUpdateMigration.split('CREATE VIEW temenin_api.public_talents')[1];
  assert.match(view, /p\.image_url ~ '\^\/images\/partners\/uploads\/\[a-f0-9\]\{48\}/);
  assert.ok(view.indexOf('ARRAY[p.image_url]') < view.indexOf("a.status = 'approved'"));
  assert.match(profileUpdateMigration, /p_image_url text/);
});

test('approved talent defaults use the application city and a grouped hourly price', () => {
  assert.match(migration, /application\.city, 0, false/);
  assert.match(migration, /'0 ulasan', 75000/);
  assert.doesNotMatch(migration, /^UPDATE temenin_private\.talents/m);
  assert.match(publicView, /lower\(btrim\(p\.city\)\) <> 'belum diisi'/);
  assert.match(publicView, /p\.hourly_price >= 50000/);
});
