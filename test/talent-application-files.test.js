import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  deleteTalentApplicationKtp,
  discardTalentApplicationFiles,
  readTalentApplicationKtp,
  readTalentApplicationPhoto,
  readTalentApplicationSubmission,
  saveTalentApplicationFiles,
  talentApplicationPayload,
} from '../src/lib/talent-application-files.js';

test('talent application validates profile fields and normalizes Indonesian phone numbers', () => {
  assert.deepEqual(talentApplicationPayload({
    full_name: '  Aulia  ',
    phone: '0812-3456-7890',
    height_cm: '170',
    weight_kg: '60',
    age: '25',
    hobbies: 'Membaca, Memasak, Membaca',
  }), {
    full_name: 'Aulia',
    phone: '+6281234567890',
    height_cm: 170,
    weight_kg: 60,
    age: 25,
    hobbies: ['Membaca', 'Memasak'],
  });
  assert.equal(talentApplicationPayload({ full_name: 'A', phone: '123', height_cm: '170', weight_kg: '60', age: '25', hobbies: 'Membaca' }), null);
  assert.equal(talentApplicationPayload({ full_name: 'A', phone: '081234567890', height_cm: '170.5', weight_kg: '60', age: '25', hobbies: 'Membaca' }), null);
  assert.equal(talentApplicationPayload({ full_name: 'A', phone: '081234567890', height_cm: '170', weight_kg: '60', age: '25', hobbies: Array.from({ length: 13 }, (_, index) => `Hobi ${index + 1}`).join(',') }), null);
});

test('talent application requires exactly three profile photos', async () => {
  const makeRequest = (photoCount) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({
      full_name: 'Aulia',
      phone: '081234567890',
      height_cm: '170',
      weight_kg: '60',
      age: '25',
      hobbies: 'Membaca',
    })) form.set(name, value);
    form.set('ktp', new File(['ktp'], 'ktp.jpg', { type: 'image/jpeg' }));
    for (let index = 0; index < photoCount; index++) {
      form.append('photos', new File(['photo'], `photo-${index}.jpg`, { type: 'image/jpeg' }));
    }
    return new Request('http://localhost/api/customer/talent-applications', { method: 'POST', body: form });
  };

  assert.equal((await readTalentApplicationSubmission(makeRequest(3))).photos.length, 3);
  await assert.rejects(readTalentApplicationSubmission(makeRequest(2)), /invalid_input/);
  await assert.rejects(readTalentApplicationSubmission(makeRequest(4)), /invalid_input/);
});

test('talent photos are converted to WebP and KTP bytes are encrypted until approval', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-talent-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  const previousKey = process.env.TALENT_DOCUMENT_KEY;
  process.env.UPLOAD_DIR = directory;
  process.env.TALENT_DOCUMENT_KEY = 'dummy-test-document-key-with-more-than-32-bytes';
  const applicationId = randomUUID();
  try {
    const original = await readFile(new URL('../public/images/partners/partner-01.jpg', import.meta.url));
    const document = new File([original], 'ktp.jpg', { type: 'image/jpeg' });
    const photo = new File([original], 'profile.jpg', { type: 'image/jpeg' });
    const files = await saveTalentApplicationFiles(applicationId, document, [photo]);
    const converted = await readTalentApplicationPhoto(applicationId, files.photoStorageKeys[0]);
    assert.equal(converted.toString('ascii', 0, 4), 'RIFF');
    assert.equal(converted.toString('ascii', 8, 12), 'WEBP');
    assert.deepEqual(await readTalentApplicationKtp(applicationId, files.ktpStorageKey), original);
    await deleteTalentApplicationKtp(applicationId, files.ktpStorageKey);
    assert.equal(await readTalentApplicationKtp(applicationId, files.ktpStorageKey), null);
  } finally {
    await discardTalentApplicationFiles(applicationId);
    if (previousDirectory === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDirectory;
    if (previousKey === undefined) delete process.env.TALENT_DOCUMENT_KEY;
    else process.env.TALENT_DOCUMENT_KEY = previousKey;
    await rm(directory, { recursive: true, force: true });
  }
});
