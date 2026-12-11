import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPartners } from '../src/lib/partner-filter.js';

const partners = [
  { id: 1, name: 'Rizky Pratama', city: 'Jakarta', gender: 'Pria', languages: 'Indonesia, Inggris', category_ids: ['makan', 'acara'], category_names: ['Teman Makan', 'Teman Acara'], active: true, verified: true },
  { id: 2, name: 'Sinta Maharani', city: 'Bandung', gender: 'Wanita', languages: 'Indonesia', category_ids: ['belanja'], category_names: ['Teman Belanja'], active: true, verified: false },
  { id: 3, name: 'Dimas Ardiansyah', city: 'Jakarta', gender: 'Pria', languages: 'Indonesia, Jepang', category_ids: [], category_names: [], active: false, verified: true },
];

test('partner search matches name, city, gender, languages, and categories case-insensitively', () => {
  assert.deepEqual(filterPartners(partners, '  SINTA ').map((partner) => partner.id), [2]);
  assert.deepEqual(filterPartners(partners, 'jakarta').map((partner) => partner.id), [1, 3]);
  assert.deepEqual(filterPartners(partners, 'jepang').map((partner) => partner.id), [3]);
  assert.deepEqual(filterPartners(partners, 'teman belanja').map((partner) => partner.id), [2]);
  assert.deepEqual(filterPartners(partners, 'tidak ada').map((partner) => partner.id), []);
});

test('partner category filter matches the partner category ids', () => {
  assert.deepEqual(filterPartners(partners, '', '', 'makan').map((partner) => partner.id), [1]);
  assert.deepEqual(filterPartners(partners, '', '', 'belanja').map((partner) => partner.id), [2]);
  assert.deepEqual(filterPartners(partners, '', 'active', 'makan').map((partner) => partner.id), [1]);
  assert.deepEqual(filterPartners(partners, 'sinta', '', 'makan').map((partner) => partner.id), []);
  assert.deepEqual(filterPartners(partners, '', '', '').map((partner) => partner.id), [1, 2, 3]);
});

test('partner status filter narrows active and verification states', () => {
  assert.deepEqual(filterPartners(partners, '', 'active').map((partner) => partner.id), [1, 2]);
  assert.deepEqual(filterPartners(partners, '', 'inactive').map((partner) => partner.id), [3]);
  assert.deepEqual(filterPartners(partners, '', 'verified').map((partner) => partner.id), [1, 3]);
  assert.deepEqual(filterPartners(partners, '', 'unverified').map((partner) => partner.id), [2]);
  assert.deepEqual(filterPartners(partners, 'rizky', 'verified').map((partner) => partner.id), [1]);
  assert.deepEqual(filterPartners(partners, '', '').map((partner) => partner.id), [1, 2, 3]);
});
