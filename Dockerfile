# ---- build: compile web (vite) + server (tsc) ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
COPY server/package.json server/package.json
COPY web/package.json web/package.json
RUN npm install
COPY server server
COPY web web
RUN npm run build

# ---- prod-deps: server's runtime dependencies only, built for musl/alpine ----
FROM node:22-alpine AS prod-deps
WORKDIR /app/server
COPY server/package.json ./
RUN npm install --omit=dev

# ---- runtime ----
FROM node:22-alpine
RUN apk add --no-cache imagemagick && \
    addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=prod-deps /app/server/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY --from=build /app/server/public ./public
COPY server/package.json ./package.json

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
USER app

HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "dist/index.js"]
