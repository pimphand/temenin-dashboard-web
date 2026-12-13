import { orderStatusLabels } from './order-status.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function connectSocket(path, onEvent) {
  let socket;
  let retryTimer;
  let retryDelay = 1000;
  let stopped = false;

  function connect() {
    if (stopped) return;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}${path}`);
      socket.addEventListener('open', () => { retryDelay = 1000; }, { once: true });
      socket.addEventListener('message', ({ data }) => {
        if (typeof data !== 'string' || data.length > 2048) return;
        let event;
        try { event = JSON.parse(data); } catch { return; }
        onEvent(event);
      });
      socket.addEventListener('close', scheduleReconnect, { once: true });
      socket.addEventListener('error', () => socket.close(), { once: true });
    } catch {
      scheduleReconnect();
    }
  }

  function scheduleReconnect() {
    if (stopped || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  }

  connect();
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    socket?.close();
  };
}

export function connectOrderLive(role, onUpdate) {
  if (!['customer', 'admin', 'talent'].includes(role)) throw new TypeError('Unsupported order event role');
  return connectSocket(`/ws/${role}/orders`, (event) => {
    if (event?.type === 'orders.changed') return onUpdate(event);
    if (event?.type === 'order.status' && uuidPattern.test(event.id)
      && Object.hasOwn(orderStatusLabels, event.status)) onUpdate(event);
  });
}

export function connectTalentApplicationLive(onUpdate) {
  if (typeof onUpdate !== 'function') throw new TypeError('A talent application update handler is required');
  return connectSocket('/ws/customer/talent-applications', (event) => {
    if (event?.type === 'talent-application.changed') onUpdate(event);
  });
}
