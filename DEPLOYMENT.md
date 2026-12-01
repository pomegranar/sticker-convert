# Legacy public deployment plan

This plan applies to the old server-based version. For the browser-only app, see the [static deployment instructions](README.md#deploy-to-vercel).

Plan for exposing sticker-convert to the public internet via a Cloudflare Tunnel with
Turnstile in front. Nothing in this document is implemented yet. The app currently runs
only on the local network at `0.0.0.0:3001`.

## Target architecture

```
browser -> Cloudflare edge (TLS, WAF, Turnstile) -> cloudflared -> 127.0.0.1:3001 -> container
```

The origin keeps no inbound ports open. `cloudflared` dials out to Cloudflare, so the
tunnel becomes the only way in. Cloudflare supplies TLS, the real domain, edge rate
limiting and bot filtering before traffic reaches the image parser.

## Already done

- `sharp` 0.35.4 and `@fastify/static` 10.1.3, clearing the libvips, libheif and path
  traversal advisories. `npm audit --omit=dev` reports zero vulnerabilities.
- Container resource caps: `--memory 512m --memory-swap 512m --pids-limit 256`.
- Container runs as a non-root user.
- ImageMagick invoked with explicit coder tags and `-limit memory/map/time`.
- Conversions bounded by `p-limit` so request volume cannot thrash the box.
- Client side downscale to 600px before upload, which cuts typical payload size but is
  an optimization only and not a security control.

## Steps

### 1. Bind the origin to loopback

Highest priority. While port 3001 listens on `0.0.0.0`, anyone on the DKU network can
reach the box directly and skip Cloudflare, which means skipping Turnstile, the WAF,
edge rate limiting and TLS. Edge protections only cover traffic that goes through the
edge.

Change the published port in the run command and in `README.md`:

```
-p 127.0.0.1:3001:3000
```

Verify from another machine on the same network that `<fedora-ip>:3001` is refused, and
that `curl localhost:3001/api/health` on the box still returns 200.

### 2. Fix client IP resolution

`server/src/index.ts:14` sets `trustProxy: true`. Cloudflare appends the real client IP
to `X-Forwarded-For` but preserves whatever the client sent, and `trustProxy: true`
takes the leftmost entry. A client can therefore supply its own value and rotate it per
request, which defeats the rate limiter.

```ts
const app = Fastify({ logger: true, trustProxy: 1 });
```

Key the limiter on the header Cloudflare always overwrites:

```ts
await app.register(fastifyRateLimit, {
  max: 30,
  timeWindow: "1 minute",
  keyGenerator: (req) => (req.headers["cf-connecting-ip"] as string) ?? req.ip,
});
```

Safe only once step 1 guarantees the tunnel is the sole ingress, since `CF-Connecting-IP`
is forgeable by anything that can reach the origin directly.

### 3. Turnstile

Do not put a WAF Managed Challenge on `/api/convert`. A challenge returns interstitial
HTML, and the upload is a `fetch()` POST expecting `image/gif` back, so the response
breaks every conversion instead of protecting the endpoint.

Option A, no application code:

- Apply the challenge at the zone level so the page load at `/` issues it.
- A cleared visitor receives a `cf_clearance` cookie that rides along on the later XHR.
- Bots hitting `/api/convert` cold carry no cookie and fail, which is the intent.

Option B, explicit widget:

- Render the Turnstile widget on the home screen.
- Send the token with the multipart POST.
- Call `https://challenges.cloudflare.com/turnstile/v0/siteverify` in the route handler
  and reject before `convertToStickerGif` runs.
- Site key is public and can live in the repo. The secret must come from an env var and
  must never be committed.

Option A is less work. Option B gives a real error message instead of a failed fetch and
does not depend on cookie behaviour.

### 4. Security headers

Neither is set today. Add a hook or `@fastify/helmet`:

- `X-Content-Type-Options: nosniff`
- A CSP. Note the page loads Outfit from `fonts.googleapis.com` with font files from
  `fonts.gstatic.com`, so those hosts need allowing, or self host the woff2 and drop the
  third party request entirely.

### 5. Lower the decode ceiling

`server/src/lib/convert.ts` sets `limitInputPixels: 268402689`, permitting a 268
megapixel decode from a small crafted file. Something near 50 megapixels is ample for
stickers. The 512MB container cap already limits the damage to a restart, so this is a
nuisance rather than a host risk.

### 6. Container hardening

Add to the run command:

```
--cap-drop ALL --read-only
```

Check for write paths first. Conversion is in memory and streams through stdin and
stdout, so a read only filesystem is expected to work, but confirm before relying on it.

### 7. Tailscale ACL

The box sits on a tailnet alongside `anars-macbook-air` and
`edge-intelligence-lab-gpu-server-3`. A compromise of the image pipeline lands on a node
with tailnet reach. Restrict what `fedora` is allowed to initiate.

## Verification before announcing the URL

- `<fedora-ip>:3001` refused from another machine on the network.
- The public hostname serves over HTTPS with a valid certificate.
- A conversion succeeds end to end through the tunnel, and the returned GIF keeps its
  transparency.
- Repeated requests carrying a forged `X-Forwarded-For` still trip the rate limit.
- A request to `/api/convert` without a Turnstile token or clearance cookie is rejected.
- Container survives a deliberately oversized upload without being OOM killed.

## Open decisions

- Turnstile option A or B.
- Whether to self host Outfit and remove the Google Fonts dependency.
- Whether the GitHub repository should be public, given it documents the deployment.
- Whether DKU acceptable use policy permits running a public service on the network.
  Worth confirming, since policy is a likelier source of trouble than an attacker.
