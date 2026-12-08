# Build the web app, then run the API server, which also serves web/dist. Same pattern as the other labs.
# Node 26 only (rulebook). Docker on OrbStack, never Docker Desktop.
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY server/package.json server/
RUN npm ci
# The browser renders shared brand data and the same redacted hop construction as the API.
COPY server/src/hops.js server/src/hops.js
COPY server/src/brand server/src/brand
COPY web web
RUN npm run build -w web

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=7570
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY server/package.json server/
RUN npm ci --omit=dev -w server && npm cache clean --force
COPY server/src server/src
COPY server/data server/data
COPY server/diagrams server/diagrams
COPY recordings recordings
COPY --from=build /app/web/dist web/dist
USER node
EXPOSE 7570
# Inside the container the server must listen on all interfaces, so JITL_BIND is set here on purpose.
# The compose file publishes the port on 127.0.0.1 only; do not publish it more widely.
ENV JITL_BIND=0.0.0.0
CMD ["node", "server/src/index.js"]
