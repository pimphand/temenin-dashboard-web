import { WebSocketServer } from 'ws';
import { cookieName, readSessionToken } from './session.js';
import { publishTalentApplicationChanged, subscribeOrderSocket, subscribeTalentApplicationSocket } from './order-events.js';
import { customerRequest } from './postgrest.js';

const paths = {
  '/ws/customer/orders': { authRole: 'customer', role: 'customer' },
  '/ws/customer/talent-applications': { authRole: 'customer', role: 'customer', channel: 'talent-applications' },
  '/ws/talent/orders': { authRole: 'customer', role: 'talent' },
  '/ws/admin/orders': { authRole: 'admin', role: 'admin' },
};
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxConnections = 256;
const maxConnectionsPerUser = 5;

function reject(socket, status, reason) {
  if (socket.destroyed || socket.writableEnded) return;
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function allowedOrigin(request) {
  try {
    const origin = new URL(request.headers.origin);
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password
      || origin.pathname !== '/' || origin.search || origin.hash) return false;
    if (origin.host.toLowerCase() === request.headers.host?.toLowerCase()) return true;
    const configured = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN) : null;
    return configured?.pathname === '/' && !configured.search && !configured.hash
      && configured.origin === origin.origin;
  } catch {
    return false;
  }
}

function cookieValue(header, name) {
  let value = '';
  let found = false;
  for (const part of (header || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator >= 0 && part.slice(0, separator).trim() === name) {
      if (found) return '';
      found = true;
      value = part.slice(separator + 1).trim();
    }
  }
  return value;
}

export function attachOrderWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  const connectionsByUser = new Map();
  let pendingConnections = 0;
  wss.on('error', () => {});

  server.on('upgrade', (request, socket, head) => {
    let url;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      return reject(socket, 400, 'Bad Request');
    }
    const route = paths[url.pathname];
    if (!route) return url.pathname.startsWith('/ws/') ? reject(socket, 404, 'Not Found') : undefined;
    const { authRole, role, channel } = route;
    if (url.search || !allowedOrigin(request)) return reject(socket, 403, 'Forbidden');
    if (wss.clients.size + pendingConnections >= maxConnections) return reject(socket, 503, 'Service Unavailable');

    const token = cookieValue(request.headers.cookie, cookieName(authRole));
    if (!tokenPattern.test(token)) return reject(socket, 401, 'Unauthorized');
    pendingConnections += 1;
    let pending = true;
    const finishPending = () => {
      if (pending) {
        pending = false;
        pendingConnections -= 1;
      }
    };
    socket.once('close', finishPending);
    socket.setTimeout(10000, () => reject(socket, 503, 'Service Unavailable'));
    socket.on('error', () => {});

    readSessionToken(authRole, token).then(async (principal) => {
      finishPending();
      if (socket.destroyed || socket.writableEnded) return;
      if (!principal || principal.role !== authRole || !principal.id) return reject(socket, 401, 'Unauthorized');
      let talentId = null;
      if (role === 'talent') {
        const profiles = await customerRequest(principal.id, 'own_talent_profile', {
          query: { select: 'partner_id', limit: '1' },
        });
        talentId = profiles?.[0]?.partner_id ?? null;
        if (!Number.isInteger(talentId) || talentId < 1) return reject(socket, 403, 'Forbidden');
      }
      let application = null;
      if (channel === 'talent-applications') {
        const applications = await customerRequest(principal.id, 'own_talent_applications', {
          query: { select: 'id,status', limit: '1' },
        });
        application = applications?.[0] ?? null;
        if (!application || !uuidPattern.test(application.id)) return reject(socket, 404, 'Not Found');
      }
      const key = `${authRole}:${principal.id}`;
      const userConnections = connectionsByUser.get(key) || 0;
      if (userConnections >= maxConnectionsPerUser) return reject(socket, 429, 'Too Many Requests');
      socket.setTimeout(0);
      connectionsByUser.set(key, userConnections + 1);
      let reserved = true;
      const releaseUserConnection = () => {
        if (!reserved) return;
        reserved = false;
        const remaining = (connectionsByUser.get(key) || 1) - 1;
        if (remaining > 0) connectionsByUser.set(key, remaining);
        else connectionsByUser.delete(key);
      };
      socket.once('close', releaseUserConnection);
      try {
        wss.handleUpgrade(request, socket, head, (client) => {
          client.orderSessionToken = token;
          client.orderAuthRole = authRole;
          client.orderRole = role;
          client.orderSubject = principal.id;
          client.orderTalentId = talentId;
          client.orderAlive = true;
          client.on('error', () => {});
          if (channel === 'talent-applications') {
            subscribeTalentApplicationSocket(client, principal.id, application.id);
          } else {
            subscribeOrderSocket(client, role, principal.id, talentId);
          }
          client.on('pong', () => { client.orderAlive = true; });
          client.on('message', () => client.close(1008, 'Read only'));
          client.once('close', releaseUserConnection);
          if (channel === 'talent-applications' && application.status !== 'pending') {
            publishTalentApplicationChanged(application.id);
          }
        });
      } catch {
        releaseUserConnection();
        reject(socket, 503, 'Service Unavailable');
      }
    }).catch(() => {
      finishPending();
      reject(socket, 503, 'Service Unavailable');
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.orderAlive) {
        client.terminate();
        continue;
      }
      client.orderAlive = false;
      client.ping();
    }
  }, 30000);
  const revalidate = setInterval(() => {
    for (const client of wss.clients) {
      readSessionToken(client.orderAuthRole, client.orderSessionToken).then((principal) => {
        if (!principal || principal.role !== client.orderAuthRole || principal.id !== client.orderSubject) {
          client.close(1008, 'Session expired');
        }
      }).catch(() => client.close(1011, 'Session unavailable'));
    }
  }, 60000);
  heartbeat.unref();
  revalidate.unref();

  return {
    close() {
      clearInterval(heartbeat);
      clearInterval(revalidate);
      for (const client of wss.clients) client.close(1001, 'Server shutting down');
      wss.close();
    },
  };
}
