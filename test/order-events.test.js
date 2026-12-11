import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { publishNewOrder, publishOrderStatus, subscribeOrderSocket } from '../src/lib/order-events.js';

class Socket extends EventEmitter {
  readyState = 1;
  messages = [];
  send(message) { this.messages.push(JSON.parse(message)); }
  terminate() { this.readyState = 3; }
}

test('order events reach admins and only the customer who owns the changed order', () => {
  const admin = new Socket();
  const owner = new Socket();
  const otherCustomer = new Socket();
  const ownerId = '223e4567-e89b-12d3-a456-426614174000';
  subscribeOrderSocket(admin, 'admin', 'admin-id');
  subscribeOrderSocket(owner, 'customer', ownerId);
  subscribeOrderSocket(otherCustomer, 'customer', '323e4567-e89b-12d3-a456-426614174000');

  publishOrderStatus({
    id: '123e4567-e89b-12d3-a456-426614174000',
    status: 'berjalan',
    customerId: ownerId,
  });
  publishNewOrder();

  assert.deepEqual(admin.messages, [
    { type: 'order.status', id: '123e4567-e89b-12d3-a456-426614174000', status: 'berjalan' },
    { type: 'orders.changed' },
  ]);
  assert.deepEqual(owner.messages, [
    { type: 'order.status', id: '123e4567-e89b-12d3-a456-426614174000', status: 'berjalan' },
  ]);
  assert.deepEqual(otherCustomer.messages, []);

  admin.emit('close');
  owner.emit('close');
  otherCustomer.emit('close');
});
