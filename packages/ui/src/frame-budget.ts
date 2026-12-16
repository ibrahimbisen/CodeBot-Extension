import { createSignal } from "solid-js";

// A safety for the animated agent faces. Each face frame changes SVG attributes, and WebKit then resolves the style
// and computes the compositing layers of the whole document again. In a large window with many working agents this
// work can fill the main thread, and then clicks wait. The watcher measures the rendering work of each frame while a
// face animates. When the frames use too much of the main thread, the faces stop for a time (longer each time it
// happens again), so the window always takes clicks.

export const FRAME_BUDGET_ATTRIBUTE = "data-codebot-frame-budget-exceeded";

/** Part of the main thread that the rendering of the frames can use before the faces stop. */
const BUSY_LIMIT = 0.5;
/** Mean time between frames that counts as too slow (Low Power Mode gives 33 ms frames). */
const SLOW_FRAME_MS = 50;
const WINDOW_MS = 1_500;
const MIN_FRAMES = 8;
/** Frames that are further apart than this come after a hidden window; they do not count. */
const GAP_MS = 500;
const STRIKES = 2;
const FIRST_PAUSE_MS = 10_000;
const MAX_PAUSE_MS = 160_000;
const CALM_RESET_MS = 60_000;

let users = 0;
let frame = 0;
let channel: MessageChannel | undefined;
let pending = 0;
let windowStart = 0;
let lastFrame = 0;
let frames = 0;
let busy = 0;
let strikes = 0;
let pauseMs = FIRST_PAUSE_MS;
let resumeTimer = 0;
let resumedAt = 0;

const [exceeded, setExceeded] = createSignal(false);

/** True while the faces must stay still because the frames used too much of the main thread. */
export function frameBudgetExceeded(): boolean {
  return exceeded();
}

/**
 * Measures the frames while the caller animates. Returns the function that ends the measurement for this caller.
 * The watcher runs only while at least one caller animates and the page is visible.
 */
export function watchFrameBudget(): () => void {
  if (typeof window === "undefined" || typeof requestAnimationFrame === "undefined") return () => {};
  users += 1;
  start();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    users -= 1;
    if (users <= 0) {
      users = 0;
      stop();
    }
  };
}

function start(): void {
  if (frame || exceeded()) return;
  resetWindow();
  frame = requestAnimationFrame(onFrame);
}

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

function resetWindow(): void {
  windowStart = 0;
  lastFrame = 0;
  frames = 0;
  busy = 0;
}

function onFrame(now: number): void {
  frame = 0;
  if (users <= 0 || exceeded()) return;
  if (lastFrame && now - lastFrame > GAP_MS) resetWindow();
  if (!windowStart) windowStart = now;
  lastFrame = now;
  frames += 1;
  measureRendering(now);
  const elapsed = now - windowStart;
  if (elapsed >= WINDOW_MS && frames >= MIN_FRAMES) {
    judge(elapsed);
    resetWindow();
    if (exceeded()) return;
  }
  frame = requestAnimationFrame(onFrame);
}

// The rendering of a frame (style, layout, compositing and the other frame callbacks) runs after this callback and
// before the next task. A message posted now arrives when that work is done.
function measureRendering(frameStart: number): void {
  channel ??= createChannel();
  pending = frameStart;
  channel.port2.postMessage(null);
}

function createChannel(): MessageChannel {
  const created = new MessageChannel();
  created.port1.onmessage = () => {
    if (!pending) return;
    busy += Math.max(0, performance.now() - pending);
    pending = 0;
  };
  return created;
}

function judge(elapsed: number): void {
  const overloaded = busy / elapsed > BUSY_LIMIT || elapsed / frames > SLOW_FRAME_MS;
  if (!overloaded) {
    strikes = 0;
    if (resumedAt && performance.now() - resumedAt > CALM_RESET_MS) {
      pauseMs = FIRST_PAUSE_MS;
      resumedAt = 0;
    }
    return;
  }
  strikes += 1;
  if (strikes >= STRIKES) pause();
}

function pause(): void {
  strikes = 0;
  stop();
  setExceeded(true);
  document.documentElement.setAttribute(FRAME_BUDGET_ATTRIBUTE, "");
  window.clearTimeout(resumeTimer);
  const wait = pauseMs;
  pauseMs = Math.min(pauseMs * 2, MAX_PAUSE_MS);
  resumeTimer = window.setTimeout(resume, wait);
}

function resume(): void {
  resumeTimer = 0;
  resumedAt = performance.now();
  document.documentElement.removeAttribute(FRAME_BUDGET_ATTRIBUTE);
  setExceeded(false);
  if (users > 0) start();
}
