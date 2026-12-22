FROM node:24.24.0-bookworm-slim AS build
WORKDIR /srv
COPY package*.json ./
RUN npm ci
COPY docs/templates/scenes.json docs/templates/scenes.json
COPY packages packages
COPY apps/admin apps/admin
COPY services services
COPY tsconfig.json .
ARG REVISION=local
ENV VITE_REVISION=$REVISION
RUN npm run check && npm run build && npm prune --omit=dev
FROM node:24.24.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/* && mkdir /media-store && chown node /media-store
WORKDIR /srv
COPY --from=build /srv /srv
ARG REVISION=local
LABEL org.opencontainers.image.revision=$REVISION
USER node
ENV REVISION=$REVISION NODE_ENV=production HOST=0.0.0.0 MEDIA_DIR=/media-store
CMD ["node","services/api/server.ts"]
