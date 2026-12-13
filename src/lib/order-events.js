import { orderStatusLabels } from './order-status.js';

const subscribersKey = Symbol.for('temenin.order-subscribers');
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function subscribers() {
  return globalThis[subscribersKey] ??= new Set();
}

function subscribe(socket) {
  subscribers().add(socket);
  socket.once('close', () => subscribers().delete(socket));
}

export function subscribeOrderSocket(socket, role, subjectId, talentId = null) {
  socket.orderChannel = 'orders';
  socket.orderRole = role;
  socket.orderSubject = subjectId;
  socket.orderTalentId = talentId;
  subscribe(socket);
}

export function subscribeTalentApplicationSocket(socket, subjectId, applicationId) {
  socket.orderChannel = 'talent-applications';
  socket.orderRole = 'customer';
  socket.orderSubject = subjectId;
  socket.talentApplicationId = applicationId;
  subscribe(socket);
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
    if (socket.orderChannel !== 'orders') continue;
    if (socket.orderRole === 'admin' || (socket.orderRole === 'customer' && socket.orderSubject === customerId)) {
      send(socket, event);
    } else if (socket.orderRole === 'talent' && socket.orderTalentId === partnerId) {
      send(socket, { type: 'orders.changed' });
    }
  }
}

export function publishOrderChanged({ id, customerId, partnerId }) {
  if (!uuidPattern.test(id) || !uuidPattern.test(customerId) || !Number.isInteger(partnerId)) return;
  for (const socket of subscribers()) {
    if (socket.orderChannel !== 'orders') continue;
    if (socket.orderRole === 'admin'
      || (socket.orderRole === 'customer' && socket.orderSubject === customerId)
      || (socket.orderRole === 'talent' && socket.orderTalentId === partnerId)) {
      send(socket, { type: 'orders.changed' });
    }
  }
}

export function publishNewOrder(partnerId) {
  for (const socket of subscribers()) {
    if (socket.orderChannel !== 'orders') continue;
    if (socket.orderRole === 'admin' || (socket.orderRole === 'talent' && socket.orderTalentId === partnerId)) {
      send(socket, { type: 'orders.changed' });
    }
  }
}

export function publishTalentApplicationChanged(applicationId) {
  if (!uuidPattern.test(applicationId)) return;
  for (const socket of subscribers()) {
    if (socket.orderChannel === 'talent-applications'
      && socket.talentApplicationId === applicationId) {
      send(socket, { type: 'talent-application.changed' });
    }
  }
}
