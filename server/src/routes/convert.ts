import type { FastifyInstance } from "fastify";
import { ConversionError, convertToStickerGif } from "../lib/convert.js";
import { conversionLimit } from "../lib/limiter.js";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export default async function convertRoutes(app: FastifyInstance) {
  app.post("/api/convert", async (request, reply) => {
    const file = await request.file({
      limits: { fileSize: MAX_UPLOAD_BYTES },
    });

    if (!file) {
      return reply.code(400).send({ error: "No image was uploaded." });
    }
    if (!file.mimetype.startsWith("image/")) {
      return reply.code(400).send({ error: "Only image files are supported." });
    }

    const input = await file.toBuffer().catch(() => null);
    if (!input) {
      return reply.code(400).send({ error: "The uploaded file is too large." });
    }

    try {
      const gif = await conversionLimit(() => convertToStickerGif(input));
      return reply
        .code(200)
        .header("Content-Type", "image/gif")
        .header("Cache-Control", "no-store")
        .send(gif);
    } catch (err) {
      if (err instanceof ConversionError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      request.log.error(err, "sticker conversion failed");
      return reply.code(500).send({ error: "Something went wrong converting that image." });
    }
  });
}
