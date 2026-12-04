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
npm ci
npm run dev:web
```

## Deploy to Vercel

Import the repo, select this branch, and leave the project root at the repository root. `vercel.json` configures the build and publishes `web/dist` as a static site. No environment variables or serverless functions are needed.

## Other static hosts

Run `npm ci` and `npm run build`, then publish `web/dist` with any static web host. To preview the production build locally, run `npm run preview`.
