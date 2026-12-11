import test from 'node:test';
import assert from 'node:assert/strict';
import { reverseGeocode, takeReverseGeocodeQuota } from '../src/lib/geocode.js';

test('reverse geocoding serializes outbound requests to one per second', async () => {
  const originalFetch = globalThis.fetch;
  const startedAt = [];
  let inFlight = 0;
  let overlapped = false;
  globalThis.fetch = async (url) => {
    inFlight += 1;
    if (inFlight > 1) overlapped = true;
    startedAt.push(Date.now());
    await new Promise((resolve) => setTimeout(resolve, 25));
    inFlight -= 1;
    return Response.json({ display_name: new URL(url).searchParams.get('lat') });
  };
  try {
    await Promise.all([reverseGeocode(-6.11, 106.11), reverseGeocode(-6.12, 106.12), reverseGeocode(-6.13, 106.13)]);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(overlapped, false);
  assert.equal(startedAt.length, 3);
  for (let index = 1; index < startedAt.length; index += 1) {
    assert.ok(startedAt[index] - startedAt[index - 1] >= 950, `gap ${startedAt[index] - startedAt[index - 1]}ms`);
  }
});

test('reverse geocoding quota is spent per customer', () => {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    assert.equal(takeReverseGeocodeQuota('customer-a'), true);
  }
  assert.equal(takeReverseGeocodeQuota('customer-a'), false);
  assert.equal(takeReverseGeocodeQuota('customer-b'), true);
  assert.equal(takeReverseGeocodeQuota(undefined), false);
});
