import test from 'node:test';
import assert from 'node:assert/strict';
import { mapLinks, mapSearchLink, parseCoordinates } from '../src/lib/coordinates.js';
import { formatAddress } from '../src/lib/geocode.js';

test('coordinate parsing accepts the geolocation format and rejects other locations', () => {
  assert.deepEqual(parseCoordinates('-7.25747, 112.75209'), { latitude: -7.25747, longitude: 112.75209 });
  assert.deepEqual(parseCoordinates(' 51.5 , -0.12 '), { latitude: 51.5, longitude: -0.12 });
  for (const value of ['', 'Monas, Jakarta', '-7.2', '95.1, 10', '-7.2, 200', 'abc, def', null, 12, '-7.2,10,5']) {
    assert.equal(parseCoordinates(value), null);
  }
});

test('map links point at the parsed coordinates', () => {
  const links = mapLinks(-7.25747, 112.75209);
  assert.equal(links.openstreetmap, 'https://www.openstreetmap.org/?mlat=-7.257470&mlon=112.752090#map=17/-7.257470/112.752090');
  assert.equal(links.directions, 'https://www.google.com/maps/dir/?api=1&destination=-7.257470,112.752090');
  assert.equal(mapSearchLink('  Monas Jakarta '), 'https://www.openstreetmap.org/search?query=Monas%20Jakarta');
  assert.equal(mapSearchLink('   '), null);
});

test('reverse geocoding formats a short address and falls back to display_name', () => {
  assert.equal(formatAddress({
    address: { road: 'Jalan Tunjungan', house_number: '12', village: 'Genteng', city: 'Surabaya', state: 'Jawa Timur', country: 'Indonesia' },
  }), 'Jalan Tunjungan 12, Genteng, Surabaya, Jawa Timur');
  assert.equal(formatAddress({ address: { suburb: 'Kebayoran Baru', town: 'Jakarta Selatan' } }), 'Kebayoran Baru, Jakarta Selatan');
  assert.equal(formatAddress({ address: {}, display_name: 'Monumen Nasional, Jakarta Pusat, Indonesia' }), 'Monumen Nasional, Jakarta Pusat, Indonesia');
  assert.equal(formatAddress({ address: {} }), null);
  assert.equal(formatAddress(null), null);
});
