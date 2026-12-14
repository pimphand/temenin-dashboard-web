import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  deleteTalentApplicationKtp,
  deleteCustomerProfileFiles,
  discardTalentApplicationFiles,
  customerProfilePayload,
  readCustomerProfileSubmission,
  readTalentApplicationKtp,
  readTalentApplicationPhoto,
  readTalentApplicationSubmission,
  saveTalentApplicationFiles,
  saveCustomerProfileFiles,
  talentApplicationPayload,
} from '../src/lib/talent-application-files.js';

test('talent application validates profile fields and normalizes Indonesian phone numbers', () => {
  const date_of_birth = `${new Date().getUTCFullYear() - 25}-01-01`;
  const validApplication = {
    full_name: '  Aulia  ',
    phone: '0812-3456-7890',
    height_cm: '170',
    weight_kg: '60',
    date_of_birth,
    hobbies: 'Membaca, Memasak, Membaca',
    full_address: 'Jl. Melati 10, RT 01/RW 02',
    postal_code: '63117',
    province: 'Jawa Timur',
    city: 'Madiun',
    district: 'Kartoharjo',
    village: 'Klegen',
  };
  assert.deepEqual(talentApplicationPayload(validApplication), {
    full_name: 'Aulia',
    phone: '+6281234567890',
    height_cm: 170,
    weight_kg: 60,
    date_of_birth,
    hobbies: ['Membaca', 'Memasak'],
    full_address: 'Jl. Melati 10, RT 01/RW 02',
    postal_code: '63117',
    province: 'Jawa Timur',
    city: 'Madiun',
    district: 'Kartoharjo',
    village: 'Klegen',
  });
  assert.equal(talentApplicationPayload({ ...validApplication, full_name: 'A', phone: '123' }), null);
  assert.equal(talentApplicationPayload({ ...validApplication, height_cm: '170.5' }), null);
  assert.equal(talentApplicationPayload({ ...validApplication, date_of_birth: '2023-02-30' }), null);
  assert.equal(talentApplicationPayload({ ...validApplication, date_of_birth: '2020-01-01' }), null);
  assert.equal(talentApplicationPayload({ ...validApplication, hobbies: Array.from({ length: 13 }, (_, index) => `Hobi ${index + 1}`).join(',') }), null);
  assert.equal(talentApplicationPayload({ ...validApplication, postal_code: '6311' }), null);
});

test('the canonical schema stores date of birth privately and exposes it only in the admin application view', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE temenin_private\.talent_applications \([\s\S]*?date_of_birth date,/);
  assert.match(migration, /CREATE VIEW temenin_api\.admin_talent_applications[\s\S]*?a\.date_of_birth/);
  assert.match(migration, /p_date_of_birth date/);
  assert.match(migration, /extract\(year FROM pg_catalog\.age\(current_date, p_date_of_birth\)\) NOT BETWEEN 18 AND 120/);
  assert.match(migration, /GRANT ALL ON FUNCTION temenin_api\.submit_talent_application\(p_id uuid,[\s\S]*?p_date_of_birth date/);
  const ownApplications = migration.match(/CREATE VIEW temenin_api\.own_talent_applications[\s\S]*?;/)?.[0] ?? '';
  assert.doesNotMatch(ownApplications, /date_of_birth/);
});

test('the canonical schema stores application addresses privately and exposes them only to admins', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE temenin_private\.talent_applications \([\s\S]*?full_address text,[\s\S]*?postal_code text,/);
  assert.match(migration, /CREATE VIEW temenin_api\.admin_talent_applications[\s\S]*?a\.full_address[\s\S]*?a\.postal_code/);
  assert.match(migration, /p_village text/);
  assert.match(migration, /p_postal_code text/);
  assert.match(migration, /postal_code !~ '\^\[0-9\]\{5\}\$'/);
  const ownApplications = migration.match(/CREATE VIEW temenin_api\.own_talent_applications[\s\S]*?;/)?.[0] ?? '';
  assert.doesNotMatch(ownApplications, /full_address/);
  assert.match(migration, /GRANT ALL ON FUNCTION temenin_api\.submit_talent_application\(p_id uuid, p_full_name text, p_phone text, p_full_address text/);
});

test('talent application requires exactly three profile photos', async () => {
  const makeRequest = (photoCount) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({
      full_name: 'Aulia',
      phone: '081234567890',
      height_cm: '170',
      weight_kg: '60',
      date_of_birth: `${new Date().getUTCFullYear() - 25}-01-01`,
      hobbies: 'Membaca',
      full_address: 'Jl. Melati 10, RT 01/RW 02',
      postal_code: '63117',
      province: 'Jawa Timur',
      city: 'Madiun',
      district: 'Kartoharjo',
      village: 'Klegen',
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

test('customer profile fields validate and optional replacement photos require a set of three', async () => {
  const fields = {
    name: 'Aulia',
    full_address: 'Jl. Melati 10, RT 01/RW 02',
    postal_code: '63117',
    province: 'Jawa Timur',
    city: 'Madiun',
    district: 'Kartoharjo',
    village: 'Klegen',
  };
  assert.deepEqual(customerProfilePayload(fields), fields);
  assert.equal(customerProfilePayload({ ...fields, postal_code: '6311' }), null);

  const makeRequest = (photoCount, includeKtp = true) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    if (includeKtp) form.set('ktp', new File([], ''));
    for (let index = 0; index < photoCount; index++) {
      form.append('photos', new File(['photo'], `photo-${index}.jpg`, { type: 'image/jpeg' }));
    }
    return new Request('http://localhost/api/admin/customers/11111111-1111-4111-8111-111111111111', {
      method: 'PATCH',
      body: form,
    });
  };
  assert.equal((await readCustomerProfileSubmission(makeRequest(0))).photos.length, 0);
  assert.equal((await readCustomerProfileSubmission(makeRequest(0, false))).ktp, null);
  assert.equal((await readCustomerProfileSubmission(makeRequest(3))).photos.length, 3);
  await assert.rejects(readCustomerProfileSubmission(makeRequest(2)), /invalid_input/);
  await assert.rejects(readCustomerProfileSubmission(makeRequest(4)), /invalid_input/);
});

test('customer profile KTP and three photos are encrypted and can be replaced safely', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-customer-profile-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  const previousKey = process.env.TALENT_DOCUMENT_KEY;
  process.env.UPLOAD_DIR = directory;
  process.env.TALENT_DOCUMENT_KEY = 'dummy-test-document-key-with-more-than-32-bytes';
  const customerId = randomUUID();
  try {
    const original = await readFile(new URL('../public/images/partners/partner-01.jpg', import.meta.url));
    const ktp = new File([original], 'ktp.jpg', { type: 'image/jpeg' });
    const photos = Array.from({ length: 3 }, (_, index) => new File([original], `photo-${index}.jpg`, { type: 'image/jpeg' }));
    const oldFiles = await saveCustomerProfileFiles(customerId, ktp, photos);
    const files = await saveCustomerProfileFiles(customerId, ktp, photos);
    assert.equal(files.photoStorageKeys.length, 3);
    const encryptedKtp = await readFile(path.join(directory, 'customer-profiles', customerId, 'ktp', files.ktpStorageKey + '.enc'));
    const encryptedPhoto = await readFile(path.join(directory, 'customer-profiles', customerId, 'photos', files.photoStorageKeys[0] + '.webp.enc'));
    assert.equal(encryptedKtp[0], 1);
    assert.equal(encryptedPhoto[0], 1);
    assert.notDeepEqual(encryptedKtp, original);
    await deleteCustomerProfileFiles(customerId, oldFiles.ktpStorageKey, oldFiles.photoStorageKeys);
    await assert.rejects(readFile(path.join(directory, 'customer-profiles', customerId, 'ktp', oldFiles.ktpStorageKey + '.enc')), { code: 'ENOENT' });
    await assert.doesNotReject(readFile(path.join(directory, 'customer-profiles', customerId, 'ktp', files.ktpStorageKey + '.enc')));
    await deleteCustomerProfileFiles(customerId, files.ktpStorageKey, files.photoStorageKeys);
    await assert.rejects(readFile(path.join(directory, 'customer-profiles', customerId, 'ktp', files.ktpStorageKey + '.enc')), { code: 'ENOENT' });
  } finally {
    if (previousDirectory === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDirectory;
    if (previousKey === undefined) delete process.env.TALENT_DOCUMENT_KEY;
    else process.env.TALENT_DOCUMENT_KEY = previousKey;
    await rm(directory, { recursive: true, force: true });
  }
});
