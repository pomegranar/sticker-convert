const homeScreen = document.getElementById("home") as HTMLElement;
const loadingScreen = document.getElementById("loading") as HTMLElement;
const resultScreen = document.getElementById("result") as HTMLElement;
const dropzone = document.getElementById("dropzone") as HTMLLabelElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const errorEl = document.getElementById("error") as HTMLParagraphElement;
const resultImg = document.getElementById("result-img") as HTMLImageElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;

const screens = { home: homeScreen, loading: loadingScreen, result: resultScreen };
type ScreenName = keyof typeof screens;

let currentObjectUrl: string | null = null;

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
  if (!file.type.startsWith("image/")) {
    showError("That doesn't look like an image. Try a different file.");
    return;
  }

  clearError();
  showScreen("loading");

  const form = new FormData();
  form.append("image", file);

  try {
    const res = await fetch("/api/convert", { method: "POST", body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error ?? "Conversion failed. Try a different image.");
    }
    const blob = await res.blob();
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = URL.createObjectURL(blob);
    resultImg.src = currentObjectUrl;
    showScreen("result");
  } catch (err) {
    showError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
  }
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

resetBtn.addEventListener("click", () => {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
  resultImg.src = "";
  clearError();
  showScreen("home");
});
