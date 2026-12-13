// The picture of a draft attachment in the composer (the row above the editor and the chip in the text). The app
// serves it at its own address (`codebot-attachment://file/<id>`, a server's file at `codebot-remote-attachment://`).
// A load of that address can fail for a moment: in the Tauri app a pasted picture showed WebKit's broken-image sign
// for about a second before it appeared. So the picture stays hidden (the chip's own background shows) until it has
// loaded, a failed load is tried again a few times, and only then the chip shows its file sign.

/** The waits before each new try of a failed load. */
const ATTACHMENT_IMAGE_RETRY_DELAYS_MS: readonly number[] = [200, 400, 800, 1600];

/** Set on the image while it is not loaded yet: the stylesheet hides it, so no broken-image sign shows. */
const ATTACHMENT_IMAGE_LOADING = "attachmentLoading";

const RETRY_PROTOCOLS = new Set(["codebot-attachment:", "codebot-remote-attachment:"]);

/**
 * The address of try `attempt` (0 is the first): the app's own attachment addresses get a `retry` query, so the web
 * view asks again instead of reusing the failed answer. Other addresses (`data:`, `blob:`, `https:`) are not tried
 * again: `null`.
 */
function attachmentImageRetryUrl(url: string, attempt: number): string | null {
  if (attempt === 0) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!RETRY_PROTOCOLS.has(parsed.protocol)) return null;
  parsed.searchParams.set("retry", String(attempt));
  return parsed.toString();
}

/**
 * Loads `url` into `image`: hidden until it has loaded, a failed load tried again after each of
 * [`ATTACHMENT_IMAGE_RETRY_DELAYS_MS`], then `onFailed`. Answers a function that stops the tries.
 */
export function loadAttachmentImage(image: HTMLImageElement, url: string, onFailed: () => void): () => void {
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    image.removeEventListener("load", loaded);
    image.removeEventListener("error", failed);
  };
  function loaded() {
    delete image.dataset[ATTACHMENT_IMAGE_LOADING];
  }
  function failed() {
    image.dataset[ATTACHMENT_IMAGE_LOADING] = "";
    const delay = ATTACHMENT_IMAGE_RETRY_DELAYS_MS[attempt];
    const next = attachmentImageRetryUrl(url, attempt + 1);
    if (delay === undefined || next === null) {
      stop();
      onFailed();
      return;
    }
    attempt += 1;
    timer = setTimeout(() => {
      image.src = next;
    }, delay);
  }
  image.dataset[ATTACHMENT_IMAGE_LOADING] = "";
  image.addEventListener("load", loaded);
  image.addEventListener("error", failed);
  image.src = url;
  return stop;
}
