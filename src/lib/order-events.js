import { orderStatusLabels } from './order-status.js';

const subscribersKey = Symbol.for('temenin.order-subscribers');
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function subscribers() {
  return globalThis[subscribersKey] ??= new Set();
}

export function subscribeOrderSocket(socket, role, subjectId, talentId = null) {
  socket.orderRole = role;
  socket.orderSubject = subjectId;
  socket.orderTalentId = talentId;
  subscribers().add(socket);
  socket.once('close', () => subscribers().delete(socket));
}

function send(socket, event) {
  if (socket.readyState === 1) {
    try {
      socket.send(JSON.stringify(event));
    } catch {
      socket.terminate();
    }
  }
}

export function publishOrderStatus({ id, status, customerId, partnerId }) {
  if (!uuidPattern.test(id) || !uuidPattern.test(customerId) || !Object.hasOwn(orderStatusLabels, status)) return;
  const event = { type: 'order.status', id, status };
  for (const socket of subscribers()) {
    if (socket.orderRole === 'admin' || (socket.orderRole === 'customer' && socket.orderSubject === customerId)) {
      send(socket, event);
    } else if (socket.orderRole === 'talent' && socket.orderTalentId === partnerId) {
      send(socket, { type: 'orders.changed' });
    }
  }
}

export function publishNewOrder(partnerId) {
  for (const socket of subscribers()) {
    if (socket.orderRole === 'admin' || (socket.orderRole === 'talent' && socket.orderTalentId === partnerId)) {
      send(socket, { type: 'orders.changed' });
    }
  }
}
