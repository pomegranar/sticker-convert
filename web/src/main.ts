const homeScreen = document.getElementById("home") as HTMLElement;
const loadingScreen = document.getElementById("loading") as HTMLElement;
const resultScreen = document.getElementById("result") as HTMLElement;
const dropzone = document.getElementById("dropzone") as HTMLLabelElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const errorEl = document.getElementById("error") as HTMLParagraphElement;
const resultImg = document.getElementById("result-img") as HTMLImageElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const stickerField = document.getElementById("sticker-field") as HTMLElement;

const screens = {
  home: homeScreen,
  loading: loadingScreen,
  result: resultScreen,
};
type ScreenName = keyof typeof screens;

// Twice the server's 300px target, so sharp still gets headroom for a good-quality
// final resize while the upload stays small on a phone connection.
const CLIENT_MAX_DIMENSION = 600;

let currentObjectUrl: string | null = null;
let converting = false;

function showScreen(name: ScreenName) {
  for (const [key, el] of Object.entries(screens)) {
    el.hidden = key !== name;
  }
}

function showError(message: string) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  showScreen("home");
}

function clearError() {
  errorEl.hidden = true;
  errorEl.textContent = "";
}

async function handleFile(file: File) {
  // A sticker insertion can surface as both a paste and an input event; only run once.
  if (converting) return;

  if (!file.type.startsWith("image/")) {
    showError("That doesn't look like an image. Try a different file.");
    return;
  }

  converting = true;
  clearError();
  clearStickerField();
  // Dismiss the iOS keyboard so the result isn't hidden behind it.
  stickerField.blur();
  showScreen("loading");

  const form = new FormData();
  form.append("image", await downscale(file));

  try {
    const res = await fetch("/api/convert", { method: "POST", body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(
        body?.error ?? "Conversion failed. Try a different image.",
      );
    }
    const blob = await res.blob();
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = URL.createObjectURL(blob);
    resultImg.src = currentObjectUrl;
    showScreen("result");
  } catch (err) {
    showError(
      err instanceof Error
        ? err.message
        : "Something went wrong. Please try again.",
    );
  } finally {
    converting = false;
  }
}

/**
 * Shrinks oversized images in the browser so a 12MP camera-roll photo doesn't become
 * a 12MP upload. Purely an optimization: any failure falls back to the original file,
 * and the server still enforces its own limits for clients that skip this entirely.
 */
async function downscale(file: File): Promise<File> {
  try {
    // "from-image" bakes in EXIF orientation, which re-encoding would otherwise drop.
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const longestEdge = Math.max(bitmap.width, bitmap.height);
    if (longestEdge <= CLIENT_MAX_DIMENSION) {
      bitmap.close();
      return file;
    }

    const scale = CLIENT_MAX_DIMENSION / longestEdge;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    // PNG, never JPEG: a sticker's transparency has to survive the round trip.
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    return blob ? new File([blob], "sticker.png", { type: "image/png" }) : file;
  } catch {
    return file;
  }
}

function clearStickerField() {
  stickerField.replaceChildren();
}

/** Pulls the bytes behind an inserted <img> (blob:, data:, or same-origin URL). */
async function fileFromImage(img: HTMLImageElement): Promise<File | null> {
  const src = img.currentSrc || img.src;
  if (!src) return null;
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    return new File([blob], "sticker", { type: blob.type });
  } catch {
    return null;
  }
}

function imageFromClipboard(
  data: DataTransfer | null | undefined,
): File | null {
  for (const item of data?.items ?? []) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) handleFile(file);
  fileInput.value = "";
});

dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("drag-active");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("drag-active");
});

dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("drag-active");
  const file = event.dataTransfer?.files?.[0];
  if (file) handleFile(file);
});

window.addEventListener("paste", (event) => {
  if (homeScreen.hidden) return;
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        handleFile(file);
        break;
      }
    }
  }
});

// The field is a lure for the iOS keyboard, so it must accept a sticker insertion
// while never *keeping* anything but plain text. Insertions arrive by several routes
// (paste, drop, and direct keyboard insertion that fires no paste event), so the
// MutationObserver below is the backstop that enforces it for all of them.
const fieldObserver = new MutationObserver(() => sanitizeStickerField());

function observeStickerField() {
  fieldObserver.observe(stickerField, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function placeCaretAtEnd() {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(stickerField);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Strips the field back to plain text, converting any image it finds on the way out. */
function sanitizeStickerField() {
  fieldObserver.disconnect();
  try {
    const img = stickerField.querySelector("img");
    if (img) {
      void consumeImage(img);
      return;
    }
    // Rich paste, <br>/<div> from Enter, or any other markup: keep only the text.
    if (stickerField.querySelector("*")) {
      const text = (stickerField.textContent ?? "").replace(/\s+/g, " ");
      stickerField.textContent = text;
      if (text && document.activeElement === stickerField) placeCaretAtEnd();
    }
  } finally {
    observeStickerField();
  }
}

async function consumeImage(img: HTMLImageElement) {
  const file = await fileFromImage(img);
  if (file) {
    handleFile(file);
  } else {
    clearStickerField();
    showError(
      "Couldn't read that sticker. Try saving it, then uploading the file.",
    );
  }
}

// Take over paste entirely: images become conversions, everything else is flattened
// to plain text before it can reach the DOM.
stickerField.addEventListener("paste", (event) => {
  event.preventDefault();
  event.stopPropagation();
  const file = imageFromClipboard(event.clipboardData);
  if (file) {
    handleFile(file);
    return;
  }
  insertPlainText(event.clipboardData?.getData("text/plain") ?? "");
});

stickerField.addEventListener("drop", (event) => {
  event.preventDefault();
  event.stopPropagation();
  const file = imageFromClipboard(event.dataTransfer);
  if (file) {
    handleFile(file);
    return;
  }
  insertPlainText(event.dataTransfer?.getData("text/plain") ?? "");
});

// Keep it a single line; the field is not meant to hold a document.
stickerField.addEventListener("keydown", (event) => {
  if (event.key === "Enter") event.preventDefault();
});

function insertPlainText(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    stickerField.textContent = (stickerField.textContent ?? "") + clean;
    return;
  }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(document.createTextNode(clean));
  placeCaretAtEnd();
}

observeStickerField();

resetBtn.addEventListener("click", () => {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
  resultImg.src = "";
  clearError();
  clearStickerField();
  showScreen("home");
});
