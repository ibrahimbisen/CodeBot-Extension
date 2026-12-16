import { createEffect, createMemo, createSignal, onCleanup, Show, untrack } from "solid-js";
import { Button, IconButton } from "../../button";
import { ErrorReference } from "../../error-reference";
import { X } from "../../icons";
import { useText } from "../../text";
import { toast } from "../../toast";
import { AppLoadingScreen } from "../account/AppLoadingScreen";
import { ServerStatusDialog } from "./ServerStatusDialog";

export type ServerWorkspacePhase = "connecting" | "loading" | "reconnecting" | "waiting" | "updating" | "blocked";

export interface ServerWorkspaceState {
  updating: boolean;
  blocked: boolean;
  waiting?: boolean;
  loading: boolean;
  hasContent: boolean;
}

export function serverWorkspacePhase(state: ServerWorkspaceState): ServerWorkspacePhase {
  if (state.updating) return "updating";
  if (state.blocked) return "blocked";
  if (state.waiting) return "waiting";
  if (state.loading) return "loading";
  return state.hasContent ? "reconnecting" : "connecting";
}

export interface ServerConnectionNoticeProps {
  name: string;
  phase: ServerWorkspacePhase;
  initial: boolean;
  fullWindow?: boolean;
  remainingSeconds?: number;
  busy?: boolean;
  detail?: string | null;
  reference?: string | null;
  updateVersion?: string | null;
  ready?: boolean | undefined;
  onExited?: (() => void) | undefined;
  onMountViews?: (() => void) | undefined;
  screen?: boolean;
  loadingScene?: "pile" | "quiet";
  hideDetails?: boolean;
  onRetry: () => void;
  onWaitedLong?: ((waited: boolean) => void) | undefined;
  onManage?: () => void;
  /** A clearer title than the phase title (for example "{name} is offline"). */
  title?: string | null | undefined;
  /** Show a failed first load as a still card instead of the loading scene. Not for a cover with `onExited`. */
  failureCard?: boolean | undefined;
  /** Opens the server on this computer again. */
  onLeave?: (() => void) | undefined;
}

const FIRST_LOAD_TOAST_DELAY_MS = 10_000;
let firstLoadToasts = 0;

export function ServerConnectionNotice(props: ServerConnectionNoticeProps) {
  const { t } = useText();
  const since = Date.now();
  const [detailsOpen, setDetailsOpen] = createSignal(false);
  const toastId = `server-connection-first-load:${++firstLoadToasts}`;
  const [round, setRound] = createSignal(0);
  const [waitedLong, setWaitedLong] = createSignal(false);
  const [toastClosed, setToastClosed] = createSignal(false);
  const urgent = () => props.phase !== "loading" && props.phase !== "connecting";
  const reference = () => props.reference;
  createEffect(round, () => {
    const timer = setTimeout(() => setWaitedLong(true), FIRST_LOAD_TOAST_DELAY_MS);
    return () => clearTimeout(timer);
  });
  createEffect(urgent, (now) => {
    if (!now) return;
    setWaitedLong(true);
    setToastClosed(false);
  });
  createEffect(
    () => props.initial && !props.ready && waitedLong(),
    (waited) => {
      props.onWaitedLong?.(waited);
    },
  );
  onCleanup(() => props.onWaitedLong?.(false));
  const retry = () => {
    setToastClosed(false);
    if (props.initial && !urgent()) setWaitedLong(false);
    setRound((current) => current + 1);
    props.onRetry();
  };
  // A first load that failed shows a still card, not the animated loading scene: the user must act or wait, and
  // the scene costs frames for as long as the server stays away.
  const card = () =>
    props.failureCard === true &&
    props.initial &&
    (props.phase === "waiting" || props.phase === "blocked" || props.phase === "reconnecting" || !!props.detail);
  const title = () => {
    if (props.title) return props.title;
    switch (props.phase) {
      case "updating":
        return t("server.connection.updating", { name: props.name });
      case "loading":
        return t("server.connection.loading", { name: props.name });
      case "connecting":
        return t("server.connection.connecting", { name: props.name });
      case "blocked":
        return t("server.connection.blocked", { name: props.name });
      default:
        return t("server.connection.reconnecting", { name: props.name });
    }
  };
  const detail = () =>
    props.detail ??
    (props.remainingSeconds
      ? t("server.connection.nextRetry", { seconds: props.remainingSeconds })
      : props.initial
        ? props.fullWindow
          ? undefined
          : t("server.connection.loadingHint")
        : t("server.connection.cachedHint"));
  const manageButton = (size: "default" | "sm") => (
    <Show when={props.onManage && props.phase === "blocked"}>
      <Button variant="outline" size={size} onClick={() => props.onManage?.()}>
        {t("server.connection.manage")}
      </Button>
    </Show>
  );
  const detailsButton = (size: "default" | "sm") => (
    <Show when={!props.hideDetails}>
      <Button variant="ghost" size={size} onClick={() => setDetailsOpen(true)}>
        {t("server.connection.details")}
      </Button>
    </Show>
  );
  const leaveButton = (size: "default" | "sm") => (
    <Show when={props.onLeave}>
      {(leave) => (
        <Button variant="outline" size={size} onClick={() => leave()()}>
          {t("server.connection.backToThisComputer")}
        </Button>
      )}
    </Show>
  );
  const actions = () => (
    <>
      <Button variant="outline" disabled={props.busy} onClick={retry}>
        {t("server.connection.retry")}
      </Button>
      {leaveButton("default")}
      {manageButton("default")}
      {detailsButton("default")}
    </>
  );
  const statusDialog = () => (
    <ServerStatusDialog
      open={detailsOpen()}
      onClose={() => setDetailsOpen(false)}
      name={props.name}
      title={title()}
      phase={props.phase}
      initial={props.initial}
      updateVersion={props.updateVersion ?? null}
      remainingSeconds={props.remainingSeconds ?? 0}
      detail={props.detail ?? null}
      reference={props.reference ?? null}
      since={since}
    />
  );
  const toastCard = () => (
    <section class="server-connection-toast" aria-label={title()}>
      <Show when={!urgent()}>
        <IconButton
          class="ui-toast-card-close"
          size="icon-xs"
          variant="ghost"
          label={t("common.close")}
          onClick={() => setToastClosed(true)}
        >
          <X aria-hidden="true" />
        </IconButton>
      </Show>
      <strong class="server-connection-toast-title">{title()}</strong>
      <Show when={detail()}>{(text) => <p class="server-connection-toast-body">{text()}</p>}</Show>
      <ErrorReference reference={reference()} />
      <div class="server-connection-toast-actions ui-toast-card-actions">
        {detailsButton("sm")}
        {leaveButton("sm")}
        {manageButton("sm")}
        <Button variant="default" size="sm" onClick={retry}>
          {t("server.connection.retry")}
        </Button>
      </div>
    </section>
  );
  let toastShown = false;
  createEffect(
    () =>
      props.initial && !props.ready && waitedLong() && !toastClosed() && !detailsOpen() && !card()
        ? { title: title(), locked: urgent() }
        : null,
    (message) => {
      toastShown = message !== null;
      if (message === null) {
        queueMicrotask(() => {
          if (!toastShown) toast.dismiss(toastId);
        });
        return;
      }
      toast(toastCard, {
        id: toastId,
        duration: Number.POSITIVE_INFINITY,
        unstyled: true,
        closeButton: false,
        class: "server-connection-toast-host",
        dismissible: !message.locked,
        onDismiss: () => {
          if (toastShown) setToastClosed(true);
        },
      });
    },
  );
  onCleanup(() => {
    toastShown = false;
    queueMicrotask(() => toast.dismiss(toastId));
  });
  return (
    <>
      <Show
        when={props.initial}
        fallback={
          <section class="server-connection-notice" role="status" aria-live="polite">
            <div>
              <p>{title()}</p>
              <p class="server-connection-detail">{detail()}</p>
              <ErrorReference reference={reference()} />
            </div>
            <div class="server-connection-actions">{actions()}</div>
          </section>
        }
      >
        <Show when={props.screen !== false && card()}>
          <section class="server-connection-card-screen" role="alert" aria-live="assertive">
            <div class="server-connection-card">
              <strong class="server-connection-card-title">{title()}</strong>
              <Show when={detail()}>{(text) => <p class="server-connection-detail">{text()}</p>}</Show>
              <ErrorReference reference={reference()} />
              <div class="server-connection-actions">
                <Button variant="default" disabled={props.busy} onClick={retry}>
                  {t("server.connection.retry")}
                </Button>
                {leaveButton("default")}
                {manageButton("default")}
                {detailsButton("default")}
              </div>
            </div>
          </section>
        </Show>
        <Show when={props.screen !== false && !card()}>
          <AppLoadingScreen
            label={title()}
            title={title()}
            scene={props.loadingScene ?? "pile"}
            ready={props.ready}
            onExited={props.onExited}
            onMountViews={props.onMountViews}
          />
        </Show>
      </Show>
      {statusDialog()}
    </>
  );
}

const CONVERSATION_LOADING_DELAY_MS = 150;

export interface ConversationLoadNoticeProps {
  name: string;
  loading: boolean;
  error: string | null;
  immediate?: boolean;
  onRetry: () => void;
}

export function ConversationLoadNotice(props: ConversationLoadNoticeProps) {
  const { t } = useText();
  const waiting = createMemo(() => props.loading && !props.error);
  const [screen, setScreen] = createSignal<number | null>(null);
  const [exiting, setExiting] = createSignal<number | null>(null);
  let screens = 0;
  let immediate = false;
  createEffect(waiting, (current) => {
    if (!current) {
      const shown = untrack(screen);
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setExiting(shown));
      });
      return () => cancelAnimationFrame(frame);
    }
    const show = () => {
      screens += 1;
      setScreen(screens);
    };
    immediate = untrack(() => props.immediate === true);
    if (immediate) {
      show();
      return;
    }
    const timer = setTimeout(show, CONVERSATION_LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  });
  return (
    <>
      <Show when={screen()} keyed>
        {(key) => (
          <AppLoadingScreen
            scene="thinking"
            immediate={immediate}
            ready={key === exiting()}
            label={t("server.connection.loading", { name: props.name })}
            title={t("server.connection.loading", { name: props.name })}
            onExited={() => setScreen((current) => (current === key ? null : current))}
          />
        )}
      </Show>
      <Show when={props.error}>
        {(error) => (
          <ServerConnectionNotice
            name={props.name}
            phase="blocked"
            initial={false}
            detail={error()}
            hideDetails
            onRetry={props.onRetry}
          />
        )}
      </Show>
    </>
  );
}

export function ServerPanelLoadNotice(props: { busy: boolean; onRetry: () => void }) {
  const { t } = useText();
  return (
    <section class="server-connection-notice" role="status">
      <p>{t("server.connection.panelsFailed")}</p>
      <Button variant="outline" disabled={props.busy} onClick={() => props.onRetry()}>
        {t("server.connection.retry")}
      </Button>
    </section>
  );
}
