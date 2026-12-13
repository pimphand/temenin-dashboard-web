import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PATCH as updateTalentProfile } from '../src/pages/api/customer/talent-profile.js';
import { GET as getPartnerUpload } from '../src/pages/images/partners/uploads/[filename].js';
import { readPartnerImage } from '../src/lib/partner-image.js';

const customer = { id: 'talent-customer-id' };
const profile = {
  name: '  Mitra Baru  ',
  city: '  Bandung  ',
  hourly_price: 80000,
  height_cm: 165,
  weight_kg: null,
  hobbies: ['Membaca', 'Membaca', 'Memasak'],
};

function context(body, origin = 'https://temenin.invalid', principal = customer) {
  return {
    locals: { customer: principal, admin: null },
    request: new Request('https://temenin.invalid/api/customer/talent-profile', {
      method: 'PATCH',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  };
}

test('talent profile updates validate input and require the customer session and same origin', async () => {
  assert.equal((await updateTalentProfile(context(profile, 'https://attacker.invalid'))).status, 403);
  assert.equal((await updateTalentProfile(context(profile, 'https://temenin.invalid', null))).status, 401);

  for (const invalid of [
    { ...profile, hourly_price: 49999 },
    { ...profile, partner_id: 123 },
    { ...profile, hobbies: ['x'.repeat(81)] },
  ]) {
    assert.equal((await updateTalentProfile(context(invalid))).status, 400);
  }
});

test('talent profile updates use the authenticated own-profile RPC', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  let target;
  let submitted;
  globalThis.fetch = async (url, options) => {
    target = new URL(url);
    submitted = JSON.parse(options.body);
    return new Response(JSON.stringify([{
      name: 'Mitra Baru', city: 'Bandung', hourly_price: 80000,
      height_cm: 165, weight_kg: null, hobbies: ['Membaca', 'Memasak'],
    }]), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const response = await updateTalentProfile(context(profile));
    assert.equal(response.status, 200);
    assert.equal(target.pathname, '/rpc/update_own_talent_profile');
    assert.deepEqual(submitted, {
      p_name: 'Mitra Baru', p_city: 'Bandung', p_hourly_price: 80000,
      p_height_cm: 165, p_weight_kg: null, p_hobbies: ['Membaca', 'Memasak'], p_image_url: null,
    });
    assert.equal((await response.json()).profile.name, 'Mitra Baru');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('talent profile photo upload saves the image and serves it only through the public profile', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-talent-photo-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = directory;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  let imageUrl;
  globalThis.fetch = async (url, options) => {
    const target = new URL(url);
    if (target.pathname === '/rpc/update_own_talent_profile') {
      const submitted = JSON.parse(options.body);
      imageUrl = submitted.p_image_url;
      return new Response(JSON.stringify([{
        name: 'Mitra Baru', city: 'Bandung', hourly_price: 80000,
        height_cm: 165, weight_kg: null, hobbies: ['Membaca'], image_url: imageUrl,
      }]), { headers: { 'Content-Type': 'application/json' } });
    }
    assert.equal(target.pathname, '/public_talents');
    assert.equal(target.searchParams.get('image_url'), `eq.${imageUrl}`);
    return new Response(JSON.stringify([{ image_url: imageUrl }]), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const form = new FormData();
    form.set('data', JSON.stringify({ ...profile, hobbies: ['Membaca'] }));
    form.set('image', new File([bytes], 'profile.jpg', { type: 'image/jpeg' }));
    const response = await updateTalentProfile({
      locals: { customer, admin: null },
      request: new Request('https://temenin.invalid/api/customer/talent-profile', {
        method: 'PATCH', headers: { origin: 'https://temenin.invalid' }, body: form,
      }),
    });
    assert.equal(response.status, 200);
    assert.match(imageUrl, /^\/images\/partners\/uploads\/[a-f0-9]{48}\.jpg$/);
    assert.deepEqual(await readPartnerImage(imageUrl.split('/').at(-1)), Buffer.from(bytes));

    const imageResponse = await getPartnerUpload({ params: { filename: imageUrl.split('/').at(-1) } });
    assert.equal(imageResponse.status, 200);
    assert.equal(imageResponse.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), Buffer.from(bytes));
  } finally {
    globalThis.fetch = originalFetch;
    if (previousDirectory === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDirectory;
    await rm(directory, { recursive: true, force: true });
  }
});

test('talent photo route rejects uploads that are not referenced by a public profile', async () => {
  assert.equal((await getPartnerUpload({ params: { filename: 'bad.jpg' } })).status, 404);
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('[]', { headers: { 'Content-Type': 'application/json' } });
  try {
    const response = await getPartnerUpload({ params: { filename: '0123456789abcdef0123456789abcdef0123456789abcdef.jpg' } });
    assert.equal(response.status, 404);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('talent profile migration scopes edits to the session partner and grants only its RPC', async () => {
  const migration = await readFile(new URL('../db/migrations/0045_talent_profile_photo.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE OR REPLACE VIEW temenin_api\.own_talent_profile[\s\S]*?WHERE pa\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(migration, /SELECT pa\.partner_id INTO v_partner_id[\s\S]*?WHERE pa\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(migration, /UPDATE temenin_private\.talents t[\s\S]*?WHERE t\.id = v_partner_id/);
  assert.match(migration, /p_image_url IS NOT NULL AND p_image_url !~ '\^\/images\/partners\/uploads/);
  assert.match(migration, /image_url = coalesce\(p_image_url, t\.image_url\)/);
  assert.match(migration, /FROM temenin_private\.talents p[\s\S]*?SELECT ARRAY\[p\.image_url\]::text\[\]/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION temenin_api\.update_own_talent_profile[\s\S]*?TO temenin_customer/);
  assert.doesNotMatch(migration, /GRANT UPDATE .*temenin_private\.talents/i);
});
