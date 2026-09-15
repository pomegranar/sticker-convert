# sticker-convert

Converts iMessage stickers (transparent PNG) into WeChat-ready stickers (small transparent GIF). Drop or paste an image, get a GIF you can long-press to save.

## Stack

- `web/` — Vite + TypeScript, no framework, mobile-first single page.
- `server/` — Fastify + TypeScript API. Conversion pipeline: `sharp` resizes/normalizes the upload to a transparent PNG, then ImageMagick (`convert`) encodes it to a transparent GIF, shrinking the color palette until it's under ~512KB.
- No database, no auth, fully stateless — everything happens in memory per-request.

## API

- `POST /api/convert` — multipart upload, field name `image`. Returns `image/gif`.
- `GET /api/health` — health check.

Per-IP rate limiting (30 req/min) and a CPU-bound concurrency cap keep the single container stable under ~100 concurrent users.

## Local development

```
npm install
npm run dev:server   # fastify on :3000
npm run dev:web      # vite on :5173, proxies /api to :3000
```

## Build & run in Docker

```
docker build -t sticker-convert .
docker run -d --restart unless-stopped -p 3000:3000 --name sticker-convert sticker-convert
```

Then point a `cloudflared` tunnel at `http://localhost:3000` on the VM.
