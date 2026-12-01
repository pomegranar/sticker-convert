<p align="center">
  <img src="docs/images/logo.png" alt="Sticker Convert logo" width="112" />
</p>

# sticker-convert

Converts iMessage stickers (transparent PNG) into WeChat-ready stickers (small transparent GIF). Drop or paste an image, get a GIF you can long-press to save. Conversion happens entirely in your browser: no image uploads, API, or database.

<p align="center">
  <img src="docs/images/mobile.png" alt="Sticker Convert upload screen in a mobile browser" width="320" />
</p>

The Vite + TypeScript frontend uses Canvas to resize images to fit within 300×300 pixels. `gifenc` creates a single-frame GIF with transparency and a 512 KiB size limit.

## Local development

```sh
npm ci --workspace web
npm run dev:web
```

## Deploy to Vercel

Import the repo, select this branch, and leave the project root at the repository root. `vercel.json` configures the build and publishes `web/dist` as a static site. No environment variables or serverless functions are needed.

## Run in Podman

```sh
podman build --format docker -t sticker-convert-static .
podman run -d --restart unless-stopped \
  -p 127.0.0.1:3001:8080 \
  --name sticker-convert sticker-convert-static
```

Open <http://localhost:3001>. To serve it on a LAN, replace `127.0.0.1` with the host's LAN IP and allow port 3001 for the intended clients in the firewall.

The original Fastify/ImageMagick backend in `server/` is not part of these builds.
