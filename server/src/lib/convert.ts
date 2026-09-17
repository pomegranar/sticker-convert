import { spawn } from "node:child_process";
import sharp from "sharp";

const MAX_DIMENSION = 300;
const TARGET_MAX_BYTES = 512 * 1024; // WeChat sticker size ceiling
// One palette slot is reserved for the transparent index, so 255 is the real ceiling.
const COLOR_STEPS = [255, 128, 64, 32];
const ALPHA_THRESHOLD_PERCENT = 50;

export class ConversionError extends Error {
  constructor(
    message: string,
    public statusCode = 400,
  ) {
    super(message);
  }
}

async function normalizeToPng(input: Buffer): Promise<Buffer> {
  try {
    return await sharp(input, { limitInputPixels: 268402689 })
      .rotate()
      .resize({
        width: MAX_DIMENSION,
        height: MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .ensureAlpha()
      .png()
      .toBuffer();
  } catch {
    throw new ConversionError("That doesn't look like a valid image.");
  }
}

function runImageMagick(png: Buffer, colors: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "convert",
      [
        // Guard rails against malicious/oversized input (ImageTragick-style abuse).
        "-limit",
        "memory",
        "128MiB",
        "-limit",
        "map",
        "128MiB",
        "-limit",
        "time",
        "10",
        // Explicit format tags so ImageMagick never sniffs the coder from content.
        "png:-",
        "-background",
        "none",
        // GIF alpha is 1-bit, so snap partial alpha to fully on/off. Without this
        // ImageMagick makes every antialiased/shadow pixel opaque, which rings the
        // sticker in a black halo.
        "-alpha",
        "set",
        "-channel",
        "A",
        "-threshold",
        `${ALPHA_THRESHOLD_PERCENT}%`,
        "+channel",
        // Neutralize the color of now-transparent pixels so they don't spend palette
        // slots or bleed into neighbours during quantization.
        "-alpha",
        "background",
        "-dither",
        "None",
        "-colors",
        String(colors),
        "gif:-",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );

    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];

    proc.stdout.on("data", (chunk) => chunks.push(chunk));
    proc.stderr.on("data", (chunk) => errChunks.push(chunk));

    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `imagemagick exited with code ${code}: ${Buffer.concat(errChunks).toString("utf-8")}`,
          ),
        );
        return;
      }
      resolve(Buffer.concat(chunks));
    });

    proc.stdin.on("error", () => {
      // Ignore EPIPE if the process already exited.
    });
    proc.stdin.end(png);
  });
}

/** Converts an uploaded PNG/JPEG/etc buffer into a small, transparent GIF. */
export async function convertToStickerGif(input: Buffer): Promise<Buffer> {
  const png = await normalizeToPng(input);

  let gif: Buffer | undefined;
  for (const colors of COLOR_STEPS) {
    try {
      gif = await runImageMagick(png, colors);
    } catch (err) {
      throw new ConversionError("Conversion failed. Try a different image.", 422);
    }
    if (gif.byteLength <= TARGET_MAX_BYTES) {
      return gif;
    }
  }

  return gif as Buffer;
}
