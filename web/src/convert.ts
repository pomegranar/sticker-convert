import { GIFEncoder, applyPalette, quantize } from "gifenc";

const MAX_DIMENSION = 300;
const MAX_BYTES = 512 * 1024;
const PALETTE_SIZES = [256, 128, 64, 32];

async function decode(file: File): Promise<{ image: ImageBitmap | HTMLImageElement; release: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const image = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { image, release: () => image.close() };
    } catch {
      // Some browser-supported formats are only available through <img> decoding.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("That doesn't look like a supported image.");
  }
}

export async function convertToStickerGif(file: File): Promise<Blob> {
  const { image, release } = await decode(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    release();
    throw new Error("This browser couldn't create an image canvas.");
  }

  let pixels: ImageData;
  try {
    const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
    const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    release();
  }

  // GIF has one transparent index. Exclude pixels below 50% opacity from
  // quantization so their RGB values cannot bleed into the visible palette.
  const { data, width, height } = pixels;
  const opaque = new Uint8Array(data.length);
  let used = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    opaque[used++] = data[i];
    opaque[used++] = data[i + 1];
    opaque[used++] = data[i + 2];
    opaque[used++] = 255;
  }
  const transparent = used < data.length;
  const colors = opaque.subarray(0, used);

  for (const paletteSize of PALETTE_SIZES) {
    const palette = used ? quantize(colors, paletteSize - Number(transparent)) : [];
    const indexes = applyPalette(colors, palette);
    const transparentIndex = palette.length;
    if (transparent) palette.push([0, 0, 0]);

    const frame = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < frame.length; i++) {
      frame[i] = data[i * 4 + 3] < 128 ? transparentIndex : indexes[j++];
    }
    const gif = GIFEncoder();
    gif.writeFrame(frame, width, height, { palette, transparent, transparentIndex, repeat: -1 });
    gif.finish();
    const bytes = gif.bytes();
    if (bytes.byteLength <= MAX_BYTES) return new Blob([bytes], { type: "image/gif" });
  }

  throw new Error("Couldn't shrink that sticker below 512 KB.");
}
