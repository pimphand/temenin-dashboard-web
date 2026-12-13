import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { attachOrderWebSocket } from '../src/lib/order-websocket.js';

class UpgradeSocket extends EventEmitter {
  destroyed = false;
  writableEnded = false;
  response = '';
  setTimeout() {}
  end(response) {
    this.response = response;
    this.writableEnded = true;
  }
}

test('order WebSocket rejects foreign origins and missing session cookies before upgrade', () => {
  const originalOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = 'https://temenin.invalid';
  const server = new EventEmitter();
  const realtime = attachOrderWebSocket(server);
  try {
    const foreign = new UpgradeSocket();
    server.emit('upgrade', {
      url: '/ws/customer/orders',
      headers: {
        host: 'temenin.invalid',
        origin: 'https://attacker.invalid',
        cookie: 'temenin_customer_session=' + 'A'.repeat(43),
      },
    }, foreign, Buffer.alloc(0));
    assert.match(foreign.response, /^HTTP\/1\.1 403 Forbidden/);

    const missingSession = new UpgradeSocket();
    server.emit('upgrade', {
      url: '/ws/customer/orders',
      headers: { host: 'temenin.invalid', origin: 'https://temenin.invalid', cookie: '' },
    }, missingSession, Buffer.alloc(0));
    assert.match(missingSession.response, /^HTTP\/1\.1 401 Unauthorized/);

    const missingTalentSession = new UpgradeSocket();
    server.emit('upgrade', {
      url: '/ws/talent/orders',
      headers: { host: 'temenin.invalid', origin: 'https://temenin.invalid', cookie: '' },
    }, missingTalentSession, Buffer.alloc(0));
    assert.match(missingTalentSession.response, /^HTTP\/1\.1 401 Unauthorized/);

    const missingApplicationSession = new UpgradeSocket();
    server.emit('upgrade', {
      url: '/ws/customer/talent-applications',
      headers: { host: 'temenin.invalid', origin: 'https://temenin.invalid', cookie: '' },
    }, missingApplicationSession, Buffer.alloc(0));
    assert.match(missingApplicationSession.response, /^HTTP\/1\.1 401 Unauthorized/);
  } finally {
    realtime.close();
    if (originalOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = originalOrigin;
  }
});
