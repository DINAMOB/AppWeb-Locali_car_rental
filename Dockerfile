# Same image for docker compose, a VPS or Cloud Run (which injects PORT).
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# postinstall (prisma generate) needs the schema; it runs in the build stage instead.
RUN npm ci --ignore-scripts

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Fixed key from .env.production (docker-compose.prod.yml): Server Action ids keep the same value
# from one release to the next, so a form opened before a deployment still sends after it.
# Empty: Next draws a new key at each build (forms left open fail after a release).
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=""
ENV NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
# Placeholders for this command only: src/lib/env.ts validates on import, and the build imports
# every route. No page reads them while prerendering; the real values are injected at run time.
RUN npx prisma generate && \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-not-used-at-run-time \
    BETTER_AUTH_URL=http://localhost:3000 \
    TRUSTED_PROXY_HOPS=0 \
    npm run build

# One-off jobs with the full toolchain (Prisma CLI, tsx), never the web server:
#   migrations before each release (default command) and the first admin (npm run make-admin).
# docker-compose.prod.yml runs it as the `tools` service. Variables come from the env file.
FROM build AS tools
ENV NODE_ENV=production
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# Resized images (next/image) are cached here: owned by the user the server runs as. The images
# folder is a volume in docker-compose.prod.yml, kept from one release to the next (a new named
# volume copies this folder, so it starts owned by the server's user).
RUN mkdir -p .next/cache/images && chown -R node:node .next/cache
# Photos on the server's disk (STORAGE_DIR, docker-compose.prod.yml volume): a new named volume
# copies this folder, so it starts owned by the server's user.
RUN mkdir -p /data/photos && chown node:node /data/photos
USER node
EXPOSE 3000
CMD ["node", "server.js"]
