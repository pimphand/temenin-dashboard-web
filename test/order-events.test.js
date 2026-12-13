import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  publishNewOrder,
  publishOrderChanged,
  publishOrderStatus,
  publishTalentApplicationChanged,
  subscribeOrderSocket,
  subscribeTalentApplicationSocket,
} from '../src/lib/order-events.js';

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
  const talent = new Socket();
  const otherTalent = new Socket();
  const ownerId = '223e4567-e89b-12d3-a456-426614174000';
  subscribeOrderSocket(admin, 'admin', 'admin-id');
  subscribeOrderSocket(owner, 'customer', ownerId);
  subscribeOrderSocket(otherCustomer, 'customer', '323e4567-e89b-12d3-a456-426614174000');
  subscribeOrderSocket(talent, 'talent', '423e4567-e89b-12d3-a456-426614174000', 7);
  subscribeOrderSocket(otherTalent, 'talent', '523e4567-e89b-12d3-a456-426614174000', 8);

  publishOrderStatus({
    id: '123e4567-e89b-12d3-a456-426614174000',
    status: 'berjalan',
    customerId: ownerId,
    partnerId: 7,
  });
  publishNewOrder(7);

  assert.deepEqual(admin.messages, [
    { type: 'order.status', id: '123e4567-e89b-12d3-a456-426614174000', status: 'berjalan' },
    { type: 'orders.changed' },
  ]);
  assert.deepEqual(owner.messages, [
    { type: 'order.status', id: '123e4567-e89b-12d3-a456-426614174000', status: 'berjalan' },
  ]);
  assert.deepEqual(otherCustomer.messages, []);
  assert.deepEqual(talent.messages, [
    { type: 'orders.changed' },
    { type: 'orders.changed' },
  ]);
  assert.deepEqual(otherTalent.messages, []);

  admin.emit('close');
  owner.emit('close');
  otherCustomer.emit('close');
  talent.emit('close');
  otherTalent.emit('close');
});

test('talent application updates only reach the customer subscribed to that application', () => {
  const owner = new Socket();
  const otherCustomer = new Socket();
  const ownerOrders = new Socket();
  const ownerId = '223e4567-e89b-12d3-a456-426614174000';
  const applicationId = '623e4567-e89b-12d3-a456-426614174000';
  subscribeTalentApplicationSocket(owner, ownerId, applicationId);
  subscribeTalentApplicationSocket(otherCustomer, '323e4567-e89b-12d3-a456-426614174000', '723e4567-e89b-12d3-a456-426614174000');
  subscribeOrderSocket(ownerOrders, 'customer', ownerId);

  publishTalentApplicationChanged(applicationId);

  assert.deepEqual(owner.messages, [{ type: 'talent-application.changed' }]);
  assert.deepEqual(otherCustomer.messages, []);
  assert.deepEqual(ownerOrders.messages, []);
  owner.emit('close');
  otherCustomer.emit('close');
  ownerOrders.emit('close');
});

test('order changes reach only the assigned talent and customer plus admins', () => {
  const admin = new Socket();
  const owner = new Socket();
  const otherCustomer = new Socket();
  const talent = new Socket();
  const otherTalent = new Socket();
  const customerId = '223e4567-e89b-12d3-a456-426614174000';
  subscribeOrderSocket(admin, 'admin', 'admin-id');
  subscribeOrderSocket(owner, 'customer', customerId);
  subscribeOrderSocket(otherCustomer, 'customer', '323e4567-e89b-12d3-a456-426614174000');
  subscribeOrderSocket(talent, 'talent', '423e4567-e89b-12d3-a456-426614174000', 7);
  subscribeOrderSocket(otherTalent, 'talent', '523e4567-e89b-12d3-a456-426614174000', 8);

  publishOrderChanged({
    id: '123e4567-e89b-12d3-a456-426614174000',
    customerId,
    partnerId: 7,
  });

  assert.deepEqual(admin.messages, [{ type: 'orders.changed' }]);
  assert.deepEqual(owner.messages, [{ type: 'orders.changed' }]);
  assert.deepEqual(otherCustomer.messages, []);
  assert.deepEqual(talent.messages, [{ type: 'orders.changed' }]);
  assert.deepEqual(otherTalent.messages, []);
  for (const socket of [admin, owner, otherCustomer, talent, otherTalent]) socket.emit('close');
});
