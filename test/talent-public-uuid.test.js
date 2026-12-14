import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
const homePage = await readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
const profilePage = await readFile(new URL('../src/pages/talent/[id].astro', import.meta.url), 'utf8');
const middleware = await readFile(new URL('../src/middleware.js', import.meta.url), 'utf8');
const postgrest = await readFile(new URL('../src/lib/postgrest.js', import.meta.url), 'utf8');

test('public talent URLs use UUIDs and preserve integer IDs for bookings', () => {
  assert.match(migration, /CREATE TABLE temenin_private\.talents \([\s\S]*?uuid uuid DEFAULT gen_random_uuid\(\) NOT NULL/);
  assert.match(migration, /ADD CONSTRAINT talents_uuid_unique UNIQUE \(uuid\)/);
  assert.match(migration, /CREATE VIEW temenin_api\.public_talents[\s\S]*FROM \(\(temenin_private\.talents p[\s\S]*p\.uuid/);
  assert.match(migration, /CREATE VIEW temenin_api\.public_partners[\s\S]*FROM temenin_api\.public_talents/);
  assert.doesNotMatch(migration, /temenin_demo/);
  assert.match(homePage, /href=\{`\/talent\/\$\{partner\.uuid\}`\}/);
  assert.match(postgrest, /getPublicTalentByUuid\(uuid\)[\s\S]*getPublicTalentBy\('uuid', uuid\)/);
  assert.match(profilePage, /getPublicTalentByUuid\(uuid\)/);
  assert.match(profilePage, /Astro\.redirect\(`\/talent\/\$\{talent\.uuid\}`/);
  assert.match(profilePage, /partner: String\(talent\.id\)/);
  assert.match(middleware, /\[0-9a-f\]\{8\}/);
});
