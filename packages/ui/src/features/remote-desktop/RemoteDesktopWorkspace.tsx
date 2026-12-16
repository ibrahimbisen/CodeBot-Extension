import type { RemoteDesktopErrorCode, RemoteDesktopSession, ServerSummary } from "@codebot/contracts/ipc";
import {
  ArrowLeft,
  Button,
  DropdownMenu,
  IconButton,
  LabelTooltip,
  LabelTooltipTrigger,
  Monitor,
  SlidersHorizontal,
  SlidingTabs,
  Volume2,
  VolumeX,
} from "@codebot/ui";
import { AgentAvatar } from "@codebot/ui/features/agents/AgentAvatar";
import { useText } from "@codebot/ui/text";
import { type JSX, Portal } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import { z } from "zod";
import { RemoteStreamMenuItems } from "./RemoteStreamMenu";
import { type RemoteStreamSettings, remoteStreamOverrides, remoteViewerSource } from "./remote-stream-settings";

interface RemoteDesktopWorkspaceProps {
  mount?: HTMLElement | undefined;
  testControls?: JSX.Element;
  viewOnly?: boolean;
  onViewerState?: (state: ViewerState) => void;
  visible: boolean;
  platform: "darwin" | "win32" | "linux";
  server: ServerSummary;
  session: RemoteDesktopSession | undefined;
  connecting: boolean;
  connectionError: string | null;
  connectionErrorCode: RemoteDesktopErrorCode | null;
  onHide: () => void;
  onDisconnect: () => Promise<void>;
  onRetry: () => Promise<void>;
  onSelectDisplay: (serverId: string, displayId: string) => Promise<void>;
  streamSettings?: RemoteStreamSettings | undefined;
  onStreamSettingsChange?: ((settings: RemoteStreamSettings) => void) | undefined;
  /**
   * The viewer connects again by itself: the other computer restarts CodeBot to update (`update`) or only restarts
   * it (`restart`), or the connection dropped (`drop`).
   */
  reconnecting?: "update" | "restart" | "drop" | null | undefined;
}

type ViewerState = "idle" | "connecting" | "connected" | "error";
const STREAM_READY_TIMEOUT_MS = 60_000;
const viewerMessageSchema = z.object({
  source: z.literal("codebot-moonlight"),
  type: z.literal("viewer-state"),
  sessionId: z.string().min(1),
  state: z.enum(["connecting", "connected", "error"]),
  transport: z.enum(["p2p", "relay"]).optional(),
  message: z.string().optional(),
});
const viewerStatsSchema = z.object({
  source: z.literal("codebot-moonlight"),
  type: z.literal("viewer-stats"),
  sessionId: z.string().min(1),
  codec: z.string().max(16),
  fps: z.number().int().min(0).max(1000),
  kbps: z.number().int().min(0),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  path: z.enum(["p2p", "relay", ""]),
  rttMs: z.number().int().min(0).optional(),
});
type ViewerStats = z.infer<typeof viewerStatsSchema>;
const viewerAudioMessageSchema = z.object({
  source: z.literal("codebot-moonlight"),
  type: z.literal("viewer-audio"),
  sessionId: z.string().min(1),
  available: z.literal(true),
});
const [soundMuted, setSoundMuted] = createSignal(false);

export function RemoteDesktopWorkspace(props: RemoteDesktopWorkspaceProps) {
  const { t, errorMessage } = useText();
  const [viewerState, setViewerState] = createSignal<ViewerState>("idle");
  const [viewerError, setViewerError] = createSignal<string | null>(null);
  const [actionBusy, setActionBusy] = createSignal<"retry" | "disconnect" | "display" | null>(null);
  const [soundAvailable, setSoundAvailable] = createSignal(false);
  const [viewerStats, setViewerStats] = createSignal<ViewerStats | null>(null);
  let workspaceElement: HTMLElement | undefined;
  let viewerFrame: HTMLIFrameElement | undefined;
  let activeSessionId = "";

  const viewerSource = createMemo(() => {
    const session = props.session;
    if (!session) return undefined;
    const settings = untrack(() => props.streamSettings);
    if (!settings) return `${session.viewerUrl}#${session.viewerGrant}`;
    const display = session.displays.find((item) => item.id === session.selectedDisplayId) ?? session.displays[0];
    return remoteViewerSource(session.viewerUrl, session.viewerGrant, remoteStreamOverrides(settings, display));
  });
  const effectiveState = createMemo<ViewerState>(() => {
    if (props.connectionError) return "error";
    if (props.connecting) return "connecting";
    return viewerState();
  });
  const failureCode = createMemo<RemoteDesktopErrorCode | null>(
    () => props.connectionErrorCode ?? props.session?.errorCode ?? null,
  );
  const displays = createMemo(() => props.session?.displays ?? []);
  createEffect(
    () => props.visible,
    (visible) => {
      if (!workspaceElement) return;
      workspaceElement.inert = !visible;
      if (visible) requestAnimationFrame(() => workspaceElement?.focus());
    },
  );

  createEffect(
    () => ({ session: props.session, connecting: props.connecting, connectionError: props.connectionError }),
    ({ session, connecting, connectionError }) => {
      if (!session) {
        if (!connecting) {
          activeSessionId = "";
          setViewerState(connectionError ? "error" : "idle");
        }
        return;
      }
      if (session.id !== activeSessionId) {
        activeSessionId = session.id;
        setSoundAvailable(false);
        setViewerStats(null);
        setViewerError(null);
        setViewerState(
          session.phase === "connected" ? "connected" : session.phase === "error" ? "error" : "connecting",
        );
      } else if (session.phase === "connected" || session.phase === "error") {
        setViewerState(session.phase);
      }
    },
  );

  createEffect(
    () => (props.session && !props.connecting && viewerState() === "connecting" ? props.session.id : null),
    (sessionId) => {
      if (!sessionId) return;
      const timer = setTimeout(() => {
        setViewerState("error");
        setViewerError(t("remoteDesktop.streamNotReady"));
        props.onViewerState?.("error");
      }, STREAM_READY_TIMEOUT_MS);
      return () => clearTimeout(timer);
    },
  );

  const sendSoundState = () => {
    const session = props.session;
    if (!session) return;
    viewerFrame?.contentWindow?.postMessage(
      { source: "codebot-remote-desktop", type: "audio", muted: soundMuted() },
      viewerTargetOrigin(session.viewerUrl),
    );
  };

  const toggleSound = () => {
    setSoundMuted((muted) => !muted);
    sendSoundState();
  };

  const receiveViewerState = (event: MessageEvent) => {
    const session = props.session;
    if (!session || event.source !== viewerFrame?.contentWindow || event.origin !== new URL(session.viewerUrl).origin) {
      return;
    }
    const stats = viewerStatsSchema.safeParse(event.data);
    if (stats.success) {
      if (stats.data.sessionId === session.id) setViewerStats(stats.data);
      return;
    }
    const audio = viewerAudioMessageSchema.safeParse(event.data);
    if (audio.success) {
      if (audio.data.sessionId !== session.id) return;
      setSoundAvailable(true);
      sendSoundState();
      return;
    }
    const parsed = viewerMessageSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.sessionId !== session.id) return;
    sendSoundState();
    setViewerState(parsed.data.state);
    props.onViewerState?.(parsed.data.state);
    setViewerError(
      parsed.data.state === "error" ? errorMessage(parsed.data.message, t("remoteDesktop.controlFailed")) : null,
    );
  };
  onSettled(() => {
    window.addEventListener("message", receiveViewerState);
    return () => window.removeEventListener("message", receiveViewerState);
  });

  const statsLine = (stats: ViewerStats) =>
    t("remoteDesktop.stats.line", {
      codec: stats.codec,
      fps: String(stats.fps),
      width: String(stats.width),
      height: String(stats.height),
      bitrate: (stats.kbps / 1000).toFixed(1),
      rtt:
        stats.rttMs === undefined
          ? t("remoteDesktop.stats.roundTripUnknown")
          : t("remoteDesktop.stats.roundTrip", { ms: String(stats.rttMs) }),
      path:
        stats.path === "p2p"
          ? t("remoteDesktop.stats.direct")
          : stats.path === "relay"
            ? t("remoteDesktop.stats.relay")
            : t("remoteDesktop.stats.pathUnknown"),
    });

  async function retry() {
    if (actionBusy()) return;
    setActionBusy("retry");
    setViewerError(null);
    setViewerState("connecting");
    try {
      await props.onRetry();
    } catch (error) {
      setViewerState("error");
      setViewerError(errorMessage(error, t("remoteDesktop.startFailed")));
    } finally {
      setActionBusy(null);
    }
  }

  async function disconnect() {
    if (actionBusy()) return;
    setActionBusy("disconnect");
    setViewerError(null);
    try {
      await props.onDisconnect();
    } catch (error) {
      setViewerState("error");
      setViewerError(errorMessage(error, t("remoteDesktop.disconnectFailed")));
      setActionBusy(null);
    }
  }

  async function selectDisplay(displayId: string) {
    if (actionBusy() || displayId === props.session?.selectedDisplayId) return;
    setActionBusy("display");
    setViewerError(null);
    try {
      await props.onSelectDisplay(props.server.id, displayId);
    } catch (error) {
      setViewerState("error");
      setViewerError(errorMessage(error, t("remoteDesktop.switchDisplayFailed")));
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <Portal mount={props.mount ?? document.body}>
      <main
        ref={(element) => (workspaceElement = element)}
        class={[
          "remote-desktop-workspace",
          `remote-desktop-workspace-${props.platform}`,
          { "remote-desktop-workspace-visible": props.visible },
        ]}
        aria-hidden={props.visible ? undefined : "true"}
        aria-label={t("remoteDesktop.workspaceLabel")}
        tabindex={-1}
      >
        <header class="window-drag remote-desktop-header">
          <Show when={!props.testControls}>
            <Show when={displays().length > 1}>
              <div
                class="no-drag remote-desktop-display-controls"
                aria-busy={actionBusy() === "display" ? "true" : undefined}
              >
                <SlidingTabs.Root
                  value={props.session?.selectedDisplayId ?? undefined}
                  activationMode="manual"
                  onChange={(displayId: string) => void selectDisplay(displayId)}
                >
                  <SlidingTabs.List class="remote-desktop-display-tabs" aria-label={t("remoteDesktop.displayLabel")}>
                    <For each={displays()}>
                      {(display) => (
                        <LabelTooltip
                          placement="bottom"
                          content={t("remoteDesktop.displayDetails", {
                            name: display.label,
                            width: display.width,
                            height: display.height,
                          })}
                        >
                          <LabelTooltipTrigger
                            as={SlidingTabs.Trigger}
                            value={display.id}
                            class="remote-desktop-display-tab"
                            disabled={actionBusy() !== null}
                          >
                            <Monitor size={13} aria-hidden="true" />
                            <span class="remote-desktop-display-tab-label">{display.label}</span>
                          </LabelTooltipTrigger>
                        </LabelTooltip>
                      )}
                    </For>
                  </SlidingTabs.List>
                </SlidingTabs.Root>
              </div>
            </Show>
            <div class="no-drag remote-desktop-actions">
              <Show when={props.streamSettings && props.onStreamSettingsChange ? props.streamSettings : undefined}>
                {(settings) => (
                  <DropdownMenu.Root placement="bottom-end" gutter={4}>
                    <DropdownMenu.Trigger
                      as={IconButton}
                      type="button"
                      variant="ghost"
                      class="remote-desktop-stream-button"
                      label={t("remoteDesktop.stream.button")}
                    >
                      <SlidersHorizontal size={14} aria-hidden="true" />
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal mount={props.mount}>
                      <DropdownMenu.Content aria-label={t("remoteDesktop.stream.button")}>
                        <RemoteStreamMenuItems
                          settings={settings()}
                          onChange={(next) => props.onStreamSettingsChange?.(next)}
                        />
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                )}
              </Show>
              <Show when={soundAvailable()}>
                <IconButton
                  type="button"
                  variant="ghost"
                  class="remote-desktop-sound-button"
                  label={soundMuted() ? t("remoteDesktop.unmuteSound") : t("remoteDesktop.muteSound")}
                  aria-pressed={soundMuted() ? "true" : "false"}
                  onClick={toggleSound}
                >
                  {soundMuted() ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                </IconButton>
              </Show>
              <Button
                type="button"
                class="remote-desktop-back-button"
                size="sm"
                variant="ghost"
                data-cuelume-tap="navigate"
                onClick={props.onHide}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                {t("remoteDesktop.backToCodeBot")}
              </Button>
              <Button
                type="button"
                class="remote-desktop-disconnect-button"
                size="sm"
                variant="ghost"
                disabled={actionBusy() !== null}
                loading={actionBusy() === "disconnect"}
                onClick={() => void disconnect()}
              >
                {t("remoteDesktop.disconnect")}
              </Button>
            </div>
          </Show>
          <Show when={props.testControls}>
            <div class="no-drag remote-desktop-actions">{props.testControls}</div>
          </Show>
        </header>
        <div class="remote-desktop-stage">
          <Show when={viewerSource()}>
            {(source) => (
              <iframe
                ref={(element) => (viewerFrame = element)}
                class="remote-desktop-viewer"
                title={t("remoteDesktop.viewerTitle")}
                inert={props.viewOnly}
                tabindex={props.viewOnly ? -1 : undefined}
                src={source()}
                sandbox="allow-scripts allow-forms allow-same-origin allow-pointer-lock"
                allow="fullscreen; keyboard-map"
                onLoad={() => setViewerState("connecting")}
                onError={() => {
                  setViewerState("error");
                  setViewerError(t("remoteDesktop.viewerLoadFailed"));
                  props.onViewerState?.("error");
                }}
              />
            )}
          </Show>
          <Show when={props.streamSettings?.stats && effectiveState() === "connected" ? viewerStats() : null}>
            {(stats) => (
              <div class="remote-desktop-stats" role="status">
                {statsLine(stats())}
              </div>
            )}
          </Show>
          <Show when={props.reconnecting}>
            {(reason) => (
              <div class="remote-desktop-overlay" role="status" aria-live="polite">
                <AgentAvatar
                  seed={`${props.server.id}:remote-desktop-connecting`}
                  hue={215}
                  mood="connecting"
                  class="remote-desktop-connecting-avatar"
                />
                <strong>
                  {reason() === "update"
                    ? t("remoteDesktop.restartingTitle", { name: props.server.name })
                    : reason() === "restart"
                      ? t("remoteDesktop.restartingPlainTitle", { name: props.server.name })
                      : t("remoteDesktop.reconnectingTitle", { name: props.server.name })}
                </strong>
                <span>{t("remoteDesktop.reconnectingMessage", { name: props.server.name })}</span>
              </div>
            )}
          </Show>
          <Show when={!props.reconnecting && props.server.state !== "online"}>
            <DesktopEmptyState
              title={t("remoteDesktop.hostOfflineTitle")}
              message={t("remoteDesktop.hostOfflineMessage")}
            />
          </Show>
          <Show when={!props.reconnecting && effectiveState() === "connecting"}>
            <div class="remote-desktop-overlay" role="status">
              <AgentAvatar
                seed={`${props.server.id}:remote-desktop-connecting`}
                hue={215}
                mood="connecting"
                class="remote-desktop-connecting-avatar"
              />
              <strong>{t("common.connecting")}</strong>
            </div>
          </Show>
          <Show when={!props.reconnecting && (effectiveState() === "error" || props.session?.errorCode)}>
            <div class="remote-desktop-overlay remote-desktop-error" role="alert">
              <Show
                when={failureCode() === "host_permissions_required"}
                fallback={
                  <>
                    <strong>{t("remoteDesktop.openFailed")}</strong>
                    <span>
                      {errorMessage(
                        viewerError() ?? props.connectionError ?? props.session?.message,
                        t("remoteDesktop.controlFailed"),
                      )}
                    </span>
                  </>
                }
              >
                <strong>{t("remoteDesktop.notSharingTitle", { name: props.server.name })}</strong>
                <span>{t("remoteDesktop.notSharingDescription")}</span>
              </Show>
              <Button variant="outline" type="button" loading={actionBusy() === "retry"} onClick={() => void retry()}>
                {t("common.tryAgain")}
              </Button>
            </div>
          </Show>
        </div>
      </main>
    </Portal>
  );
}

function viewerTargetOrigin(viewerUrl: string): string {
  const origin = new URL(viewerUrl).origin;
  return origin === "null" ? "*" : origin;
}

function DesktopEmptyState(props: { title: string; message: string }) {
  return (
    <div class="remote-desktop-overlay">
      <span class="remote-desktop-empty-mark">
        <Monitor aria-hidden="true" />
      </span>
      <strong>{props.title}</strong>
      <span>{props.message}</span>
    </div>
  );
}
