import path from "node:path";
import { fileURLToPath } from "node:url";
import fastifyMultipart from "@fastify/multipart";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import convertRoutes from "./routes/convert.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "..", "public");

const app = Fastify({ logger: true, trustProxy: true });

await app.register(fastifyRateLimit, {
  max: 30,
  timeWindow: "1 minute",
});

await app.register(fastifyMultipart, {
  limits: { files: 1, fileSize: 8 * 1024 * 1024 },
});

await app.register(convertRoutes);

app.get("/api/health", async () => ({ status: "ok" }));

await app.register(fastifyStatic, {
  root: PUBLIC_DIR,
  index: "index.html",
});

app.setNotFoundHandler((request, reply) => {
  if (request.raw.url?.startsWith("/api/")) {
    return reply.code(404).send({ error: "Not found" });
  }
  return reply.sendFile("index.html");
});

try {
  await app.listen({ port: PORT, host: HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
