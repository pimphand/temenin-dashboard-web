import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryIconFor } from '../src/lib/category-icons.js';

test('category names select a matching service icon with a safe fallback', () => {
  assert.equal(categoryIconFor('Teman Makan'), 'food');
  assert.equal(categoryIconFor('Teman Belanja'), 'shopping');
  assert.equal(categoryIconFor('Teman Perjalanan'), 'travel');
  assert.equal(categoryIconFor('Teman Acara'), 'event');
  assert.equal(categoryIconFor('Teman Kerja'), 'work');
  assert.equal(categoryIconFor('Lainnya'), 'other');
  assert.equal(categoryIconFor(null), 'other');
});
