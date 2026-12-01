<p align="center">
  <img src="docs/images/logo.png" alt="Sticker Convert logo" width="112" />
</p>

# sticker-convert

Converts iMessage stickers (transparent PNG) into WeChat-ready stickers (small transparent GIF). Drop or paste an image, get a GIF you can long-press to save.

<p align="center">
  <img src="docs/images/mobile.png" alt="Sticker Convert upload screen in a mobile browser" width="320" />
</p>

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
docker run -d --restart unless-stopped \
  -p 3001:3000 \
  --memory 512m --memory-swap 512m \
  --pids-limit 256 \
  --name sticker-convert sticker-convert
```

Then point a `cloudflared` tunnel at `http://localhost:3001` on the VM.

### Resource limits

Image decoding is the one place a hostile upload can spend unbounded memory, so the
container is capped rather than trusted:

- `--memory 512m` with a matching `--memory-swap` (equal values disable swap, so the
  limit is real and the kernel OOM-kills the container instead of thrashing the host).
  Comfortably above the ~150MB the conversion pipeline peaks at.
- `--pids-limit 256` bounds fork-bomb style abuse via the ImageMagick subprocess.

If a conversion ever gets OOM-killed the container restarts on its own; check with
`docker inspect sticker-convert --format '{{.State.OOMKilled}}'`.
