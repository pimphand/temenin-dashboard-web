FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/scripts/server.mjs ./scripts/server.mjs
COPY --from=build --chown=node:node /app/src/lib/order-websocket.js /app/src/lib/order-events.js /app/src/lib/session.js /app/src/lib/postgrest.js /app/src/lib/security.js /app/src/lib/order-status.js ./src/lib/
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 4321
CMD ["node", "--env-file-if-exists=.env", "scripts/server.mjs"]
