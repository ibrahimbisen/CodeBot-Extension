import { ProviderLogo } from "@codebot/brand";
import { agentProviderName } from "@codebot/contracts/ipc";
import { usagePaceRemainingPercent } from "@codebot/team-client/plan-limits";
import { Button, Gauge, RefreshCw } from "@codebot/ui";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import { createScrollFades } from "../../components/createScrollFades";
import { useText } from "../../text";
import {
  type AccountUsageProviderRow,
  type AccountUsageWindowRow,
  accountUsageRowKey,
  accountUsageRowLabel,
  type ComputersUsage,
  formatUsageResetIn,
} from "./account-usage-view";

const RESET_CLOCK_MS = 30_000;

export function AccountUsageDetails(props: {
  rows: AccountUsageProviderRow[];
  loading: boolean;
  error: string | null;
  refreshActive: boolean;
  refreshDisabled: boolean;
  onRefresh: () => void;
  onSignIn?: ((row: AccountUsageProviderRow) => void) | undefined;
  title: JSX.Element;
  computers?: ComputersUsage | undefined;
}) {
  const text = useText();
  const { t } = text;
  const listed = () => props.rows.length > 0 || props.computers !== undefined;
  const empty = () => !props.loading && !listed();
  const [now, setNow] = createSignal(Date.now());
  const clock = window.setInterval(() => setNow(Date.now()), RESET_CLOCK_MS);
  onCleanup(() => window.clearInterval(clock));
  const fades = createScrollFades();
  onCleanup(() => fades.stop());
  createEffect(
    () => props.rows.length,
    () => fades.remeasure(),
  );
  return (
    <>
      <header class="account-usage-popover-header">
        <div class="account-usage-popover-heading">
          <Gauge aria-hidden="true" />
          {props.title}
        </div>
        <Button
          variant="ghost"
          type="button"
          size="icon-sm"
          class="account-usage-refresh"
          aria-label={
            props.refreshActive
              ? t("account.usage.refreshing")
              : props.error
                ? t("common.tryAgain")
                : t("account.usage.refresh")
          }
          title={t("account.usage.refreshTitle")}
          onClick={props.onRefresh}
          disabled={props.refreshDisabled}
        >
          <RefreshCw class={props.refreshActive ? "icon-spinning" : ""} aria-hidden="true" />
        </Button>
      </header>
      <Show when={props.loading && !listed()}>
        <p class="account-usage-empty" role="status">
          {t("account.usage.loading")}
        </p>
      </Show>
      <Show when={empty()}>
        <p class="account-usage-empty" role="status">
          {t("account.usage.empty")}
        </p>
      </Show>
      <Show when={listed()}>
        <ul
          class={["account-usage-providers", fades.classes()]}
          aria-label={t("account.usage.providers")}
          ref={(element) => fades.bind(element)}
          onScroll={fades.measure}
        >
          <Show
            when={props.computers}
            fallback={
              <For each={props.rows} keyed={accountUsageRowKey}>
                {(row) => <UsageRowItem row={row()} loading={props.loading} now={now()} onSignIn={props.onSignIn} />}
              </For>
            }
          >
            {(computers) => (
              <>
                <li class="account-usage-computer">{computers().thisComputer}</li>
                <For each={props.rows} keyed={accountUsageRowKey}>
                  {(row) => (
                    <UsageRowItem row={row()} loading={props.loading} now={now()} onSignIn={props.onSignIn} byAccount />
                  )}
                </For>
                <For each={computers().others} keyed={(group) => group.id}>
                  {(group) => (
                    <>
                      <li class="account-usage-computer">{group().name}</li>
                      <Show
                        when={group().rows.length > 0}
                        fallback={
                          <li class="account-usage-computer-note" role="status">
                            {group().status === "loading"
                              ? t("account.usage.loading")
                              : group().status === "failed"
                                ? t("account.usage.readFailed")
                                : t("account.usage.empty")}
                          </li>
                        }
                      >
                        <For each={group().rows} keyed={accountUsageRowKey}>
                          {(row) => <UsageRowItem row={row()} loading={false} now={now()} byAccount />}
                        </For>
                      </Show>
                    </>
                  )}
                </For>
              </>
            )}
          </Show>
        </ul>
      </Show>
      <Show when={props.error}>{(message) => <p class="account-usage-popover-error">{message()}</p>}</Show>
    </>
  );
}

function UsageRowItem(props: {
  row: AccountUsageProviderRow;
  loading: boolean;
  now: number;
  onSignIn?: ((row: AccountUsageProviderRow) => void) | undefined;
  byAccount?: boolean;
}) {
  const text = useText();
  const { t } = text;
  const name = () =>
    props.byAccount && props.row.accountName
      ? `${agentProviderName(props.row.provider)} · ${props.row.accountName}`
      : props.row.name;
  return (
    <li class="account-usage-provider" aria-label={accountUsageRowLabel(props.row, text, props.loading)}>
      <ProviderLogo provider={props.row.provider} class="account-usage-provider-logo" />
      <Show
        when={props.row.windows.length > 0}
        fallback={
          <>
            <span class="account-usage-provider-copy">
              <strong class="account-usage-provider-name">{name()}</strong>
              <span class="account-usage-provider-meta">
                {!props.row.reportsUsage
                  ? t("account.usage.providerNotReported")
                  : props.loading
                    ? t("account.usage.window.limit")
                    : props.row.signInRequired
                      ? t("account.usage.signInRequired")
                      : props.row.readFailed
                        ? t("account.usage.readFailed")
                        : t("account.usage.notReported")}
              </span>
            </span>
            <strong class="account-usage-provider-remaining">
              {!props.row.reportsUsage
                ? t("account.usage.value.notReported")
                : props.loading
                  ? t("account.usage.value.loading")
                  : t("account.usage.value.unavailable")}
            </strong>
            <Show when={props.row.signInRequired && !props.loading && props.onSignIn}>
              {(signIn) => (
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  class="account-usage-sign-in"
                  aria-label={t("account.usage.signInTo", { name: props.row.name })}
                  onClick={() => signIn()(props.row)}
                >
                  {t("account.usage.signIn")}
                </Button>
              )}
            </Show>
          </>
        }
      >
        <strong class="account-usage-provider-name">{name()}</strong>
        <AccountUsageWindowList windows={props.row.windows} now={props.now} />
      </Show>
    </li>
  );
}

export function AccountUsageWindowList(props: { windows: readonly AccountUsageWindowRow[]; now: number }) {
  const text = useText();
  const { t } = text;
  return (
    <span class="account-usage-windows">
      <For each={props.windows}>
        {(usageWindow, index) => (
          <>
            <Show
              when={
                usageWindow.group && props.windows[index() - 1]?.group?.name !== usageWindow.group.name
                  ? usageWindow.group.name
                  : undefined
              }
            >
              {(groupName) => <span class="account-usage-window-group">{groupName()}</span>}
            </Show>
            <span class="account-usage-window" data-usage-tone={usageWindow.tone}>
              <span class="account-usage-window-label" title={usageWindow.label}>
                {usageWindow.group?.window ?? usageWindow.label}
              </span>
              <span class="account-usage-window-bar" aria-hidden="true">
                <span class="account-usage-window-fill" style={{ "inline-size": `${usageWindow.remainingPercent}%` }} />
                <Show when={usagePaceRemainingPercent(usageWindow.durationMins, usageWindow.resetsAt, props.now)}>
                  {(pace) => <span class="account-usage-window-pace" style={{ "inset-inline-start": `${pace()}%` }} />}
                </Show>
              </span>
              <strong class="account-usage-window-remaining">
                {t("account.usage.window.remaining", {
                  percent: text.format.percent(usageWindow.remainingPercent / 100),
                })}
              </strong>
              <span
                class="account-usage-window-reset"
                title={
                  usageWindow.resetsAtLabel
                    ? t("account.usage.resetsAt", { time: usageWindow.resetsAtLabel })
                    : undefined
                }
              >
                {formatUsageResetIn(usageWindow.resetsAt, props.now, text)}
              </span>
            </span>
          </>
        )}
      </For>
    </span>
  );
}
