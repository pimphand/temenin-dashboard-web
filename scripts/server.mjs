import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { attachOrderWebSocket } from '../src/lib/order-websocket.js';

process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const { handler } = await import('../dist/server/entry.mjs');
const port = Number(process.env.PORT || 4321);
const host = process.env.HOST || '0.0.0.0';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port');

const server = process.env.SERVER_CERT_PATH && process.env.SERVER_KEY_PATH
  ? createHttpsServer({
      key: readFileSync(process.env.SERVER_KEY_PATH),
      cert: readFileSync(process.env.SERVER_CERT_PATH),
    }, handler)
  : createServer(handler);
const realtime = attachOrderWebSocket(server);
server.listen(port, host, () => process.stdout.write(`Temenin listening on ${host}:${port}\n`));

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  realtime.close();
  server.close((error) => {
    if (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
