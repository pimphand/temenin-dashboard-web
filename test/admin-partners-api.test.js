import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GET as getPartners } from '../src/pages/api/admin/partners/index.js';
import { PATCH as updatePartner } from '../src/pages/api/admin/partners/[id].js';
import { readPartnerImage } from '../src/lib/partner-image.js';

test('admin partner list reads the shared partner schema without a production marker', async (t) => {
  const previousFetch = globalThis.fetch;
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  process.env.POSTGREST_URL = 'http://postgrest.invalid/';
  process.env.POSTGREST_JWT_SECRET = 'x'.repeat(32);
  let requestedFields = '';
  globalThis.fetch = async (input) => {
    requestedFields = new URL(input).searchParams.get('select') || '';
    if (requestedFields.split(',').includes('is_production')) {
      return new Response(JSON.stringify({ code: '42703', message: 'column does not exist' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  });

  const response = await getPartners({
    locals: { admin: { id: 'admin-id' } },
    request: new Request('https://temenin.invalid/api/admin/partners'),
  });

  assert.equal(response.status, 200);
  assert.equal((await response.json()).partners.length, 0);
  assert.equal(requestedFields.split(',').includes('is_production'), false);
});

test('admin partner edit appends uploaded gallery photos to existing paths', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-admin-partners-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  const originalFetch = globalThis.fetch;
  process.env.UPLOAD_DIR = directory;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  let savedPartner;
  globalThis.fetch = async (_url, options) => {
    savedPartner = JSON.parse(options.body);
    return new Response(JSON.stringify([{ id: 7, ...savedPartner }]), {
      headers: { 'content-type': 'application/json' },
    });
  };

  try {
    const form = new FormData();
    form.set('data', JSON.stringify({
      name: 'Aulia', image_url: null, gender: 'Perempuan', rating: 4.8,
      review_count: 2, review_count_label: '2 ulasan', hourly_price: 50000,
      city: 'Jakarta', distance_km: 1.2, online: false, age: 25,
      languages: 'Indonesia', completed_activities: 0, biography: 'Profil talent.',
      height_cm: null, weight_kg: null, hobbies: [],
      gallery_urls: ['/images/partners/old.jpg'], active: true, verified: false,
    }));
    form.append('gallery_images', new File([Uint8Array.from([0xff, 0xd8, 0xff, 0x00])], 'foto.jpg', { type: 'image/jpeg' }));
    const response = await updatePartner({
      locals: { admin: { id: 'admin-id' } },
      params: { id: '7' },
      request: new Request('https://temenin.invalid/api/admin/partners/7', {
        method: 'PATCH',
        headers: { origin: 'https://temenin.invalid' },
        body: form,
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(savedPartner.gallery_urls.length, 2);
    assert.equal(savedPartner.gallery_urls[0], '/images/partners/old.jpg');
    assert.match(savedPartner.gallery_urls[1], /^\/images\/partners\/uploads\/[a-f0-9]{48}\.jpg$/);
    assert.deepEqual(await readPartnerImage(savedPartner.gallery_urls[1].split('/').at(-1)), Buffer.from([0xff, 0xd8, 0xff, 0x00]));
  } finally {
    globalThis.fetch = originalFetch;
    if (previousDirectory === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDirectory;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
    await rm(directory, { recursive: true, force: true });
  }
});
