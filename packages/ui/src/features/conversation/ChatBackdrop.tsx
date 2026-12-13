import { createEffect } from "solid-js";
import { documentColorScheme } from "../../document-color-scheme";
import { REDUCED_MOTION_QUERY } from "../../utils";
import { CHAT_BACKDROP_BASE, type ChatBackdropScene, paintChatBackdrop } from "./chat-backdrop";

const CELL = 6;
const PREVIEW_CELL = 3;
const FRAME_MS = 50;
const STILL_TIME = 42;

export function ChatBackdrop(props: { scene: ChatBackdropScene; preview?: boolean }) {
  let host: HTMLDivElement | undefined;
  let canvas: HTMLCanvasElement | undefined;
  createEffect(
    () => ({ scene: props.scene, dark: documentColorScheme() === "dark", preview: props.preview === true }),
    ({ scene, dark, preview }) => {
      const box = host;
      const context = canvas?.getContext("2d");
      if (!box || !canvas || !context) return;
      const element = canvas;
      const cell = preview ? PREVIEW_CELL : CELL;
      const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
      const start = performance.now();
      let width = 0;
      let height = 0;
      let visible = true;
      let timer = 0;
      let due = 0;

      const paint = (now: number) => {
        if (width === 0 || height === 0) return;
        const time = reducedMotion.matches ? STILL_TIME : (now - start) / 1000;
        paintChatBackdrop(context, { scene, width, height, time, dark });
      };
      const moving = () => visible && !reducedMotion.matches && !document.hidden && document.hasFocus();
      const stop = () => {
        window.clearTimeout(timer);
        timer = 0;
      };
      const tick = () => {
        timer = 0;
        const now = performance.now();
        if (!moving()) {
          if (reducedMotion.matches) paint(now);
          return;
        }
        paint(now);
        due = due + FRAME_MS > now ? due + FRAME_MS : now + FRAME_MS;
        timer = window.setTimeout(tick, due - now);
      };
      const wake = () => {
        if (!moving()) {
          stop();
          return;
        }
        if (timer !== 0) return;
        due = performance.now();
        tick();
      };
      const resize = () => {
        const nextWidth = Math.max(1, Math.ceil(box.clientWidth / cell));
        const nextHeight = Math.max(1, Math.ceil(box.clientHeight / cell));
        if (nextWidth === width && nextHeight === height) return;
        width = nextWidth;
        height = nextHeight;
        element.width = width;
        element.height = height;
        element.style.width = `${width * cell}px`;
        element.style.height = `${height * cell}px`;
        paint(performance.now());
      };
      const motionChanged = () => {
        paint(performance.now());
        wake();
      };

      const sizes = new ResizeObserver(resize);
      sizes.observe(box);
      const presence = new IntersectionObserver(([entry]) => {
        visible = entry?.isIntersecting ?? false;
        wake();
      });
      presence.observe(box);
      reducedMotion.addEventListener("change", motionChanged);
      document.addEventListener("visibilitychange", wake);
      window.addEventListener("focus", wake);
      window.addEventListener("blur", wake);
      resize();
      wake();
      return () => {
        stop();
        sizes.disconnect();
        presence.disconnect();
        reducedMotion.removeEventListener("change", motionChanged);
        document.removeEventListener("visibilitychange", wake);
        window.removeEventListener("focus", wake);
        window.removeEventListener("blur", wake);
      };
    },
  );
  return (
    <div
      ref={(element) => {
        host = element;
      }}
      class={props.preview ? "chat-backdrop chat-backdrop-preview" : "chat-backdrop"}
      style={{ "background-color": CHAT_BACKDROP_BASE[props.scene][documentColorScheme()] }}
      aria-hidden="true"
    >
      <canvas
        ref={(element) => {
          canvas = element;
        }}
      />
    </div>
  );
}
