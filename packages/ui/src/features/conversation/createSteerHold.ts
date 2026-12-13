import type { QueueDelivery } from "@codebot/contracts/ipc";
import { type Accessor, createEffect, createMemo, createSignal, onCleanup, onSettled, untrack } from "solid-js";
import { nextSteerableDelivery, type SteerDelivery } from "./queue-steer";
import { holdsSteerKey, isSteerShortcutKey } from "./send-shortcut";

interface SteerHoldOptions {
  surface: () => HTMLElement | undefined;
  chat: Accessor<string | undefined>;
  deliveries: Accessor<readonly QueueDelivery[]>;
  allowed: Accessor<boolean>;
  steer: SteerDelivery;
}

interface SteerHold {
  highlightedId: Accessor<string | undefined>;
  steerNext: Accessor<(() => void) | undefined>;
}

type HoldPhase = "idle" | "held" | "steered";

interface HoldSurface {
  element: () => HTMLElement | undefined;
  hasTarget: () => boolean;
}

const mountedSurfaces = new Set<HoldSurface>();
let recentSurface: HoldSurface | undefined;

function reachable(element: HTMLElement | undefined): element is HTMLElement {
  if (!element?.isConnected || element.closest('[inert], [aria-hidden="true"]')) return false;
  return typeof element.checkVisibility !== "function" || element.checkVisibility();
}

function ownsUnfocusedKeys(surface: HoldSurface): boolean {
  const candidates = [...mountedSurfaces].filter((entry) => reachable(entry.element()) && entry.hasTarget());
  if (recentSurface && candidates.includes(recentSurface)) return recentSurface === surface;
  return candidates.length === 1 && candidates[0] === surface;
}

function editorHasFocus(element: HTMLElement): boolean {
  const active = element.ownerDocument.activeElement;
  return active !== null && element.contains(active) && active.closest('[role="textbox"]') !== null;
}

function nothingHasFocus(ownerDocument: Document): boolean {
  const active = ownerDocument.activeElement;
  return active === null || active === ownerDocument.body || active === ownerDocument.documentElement;
}

function composing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229 || event.key === "Process";
}

export function createSteerHold(options: SteerHoldOptions): SteerHold {
  const [phase, setPhase] = createSignal<HoldPhase>("idle");
  const inFlight = new Set<string>();
  const unconfirmed = new Set<string>();
  const targetId = createMemo(() => (options.allowed() ? nextSteerableDelivery(options.deliveries())?.id : undefined));
  const held = () => phase() !== "idle";
  const highlightedId = createMemo(() => (held() ? targetId() : undefined));

  function release(): void {
    for (const id of unconfirmed) inFlight.delete(id);
    unconfirmed.clear();
    setPhase("idle");
  }

  function steer(id: string): void {
    if (inFlight.has(id)) return;
    const holding = untrack(held);
    if (holding) setPhase("steered");
    inFlight.add(id);
    const request = options.steer(id);
    const settle = () => inFlight.delete(id);
    if (request) request.then(settle, settle);
    else if (holding) unconfirmed.add(id);
    else settle();
  }

  const steerNext = (): (() => void) | undefined => {
    const id = targetId();
    if (id !== undefined) return () => steer(id);
    return phase() === "steered" ? () => {} : undefined;
  };

  createEffect(
    () => options.deliveries().flatMap((delivery) => (delivery.status === "queued" ? [delivery.id] : [])),
    (queuedIds) => {
      for (const id of inFlight) {
        if (queuedIds.includes(id)) continue;
        inFlight.delete(id);
        unconfirmed.delete(id);
      }
    },
  );
  createEffect(createMemo(options.chat), release);

  const surface: HoldSurface = { element: options.surface, hasTarget: () => untrack(targetId) !== undefined };
  mountedSurfaces.add(surface);
  onCleanup(() => {
    mountedSurfaces.delete(surface);
    if (recentSurface === surface) recentSurface = undefined;
  });

  onSettled(() => {
    const ownerDocument = options.surface()?.ownerDocument ?? document;
    const ownerWindow = ownerDocument.defaultView ?? window;
    const listening = () => {
      const element = options.surface();
      if (!reachable(element)) return false;
      return editorHasFocus(element) || (nothingHasFocus(ownerDocument) && ownsUnfocusedKeys(surface));
    };
    const keyDown = (event: KeyboardEvent) => {
      if (!holdsSteerKey(event) || composing(event)) release();
      else if (event.key === "Alt" && !event.repeat && listening()) setPhase("held");
    };
    const steerKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isSteerShortcutKey(event) || composing(event)) return;
      if (!untrack(held) || !nothingHasFocus(ownerDocument)) return;
      const next = untrack(steerNext);
      if (!next) return;
      event.preventDefault();
      if (!event.repeat) next();
    };
    const modifiersMoved = (event: KeyboardEvent | PointerEvent) => {
      if (untrack(held) && !holdsSteerKey(event)) release();
    };
    const focusMoved = (event: FocusEvent) => {
      const element = options.surface();
      if (event.target instanceof Node && element?.contains(event.target)) recentSurface = surface;
      if (untrack(held) && !listening()) release();
    };
    const hidden = () => {
      if (ownerDocument.visibilityState === "hidden") release();
    };
    ownerDocument.addEventListener("keydown", keyDown, true);
    ownerDocument.addEventListener("keydown", steerKeyDown);
    ownerDocument.addEventListener("keyup", modifiersMoved, true);
    ownerDocument.addEventListener("pointermove", modifiersMoved, true);
    ownerDocument.addEventListener("pointerdown", modifiersMoved, true);
    ownerDocument.addEventListener("focusin", focusMoved, true);
    ownerDocument.addEventListener("visibilitychange", hidden);
    ownerWindow.addEventListener("blur", release);
    return () => {
      ownerDocument.removeEventListener("keydown", keyDown, true);
      ownerDocument.removeEventListener("keydown", steerKeyDown);
      ownerDocument.removeEventListener("keyup", modifiersMoved, true);
      ownerDocument.removeEventListener("pointermove", modifiersMoved, true);
      ownerDocument.removeEventListener("pointerdown", modifiersMoved, true);
      ownerDocument.removeEventListener("focusin", focusMoved, true);
      ownerDocument.removeEventListener("visibilitychange", hidden);
      ownerWindow.removeEventListener("blur", release);
    };
  });

  return { highlightedId, steerNext };
}
