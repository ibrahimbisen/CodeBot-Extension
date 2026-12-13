import {
  type AgentProviderId,
  isProviderEnvironmentProvider,
  type ProviderEnvironment,
  type ProviderEnvironmentVariableInput,
  providerEnvironmentProblem,
} from "@codebot/contracts/ipc";
import {
  Button,
  IconButton,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  Plus,
  SettingsSection,
  Switch,
  Trash2,
} from "@codebot/ui";
import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { useText } from "../../text";

export interface ProviderEnvironmentControl {
  value: Pick<ProviderEnvironment, "variables"> | null;
  pending: boolean;
  error: string | null;
  onSave: (variables: ProviderEnvironmentVariableInput[]) => void;
}

export type EnvironmentProblem = "name" | "reserved" | "duplicate";

interface EnvironmentRow {
  id: number;
  name: string;
  value: string;
  sensitive: boolean;
  stored: boolean;
}

export function EnvironmentSection(props: {
  control: ProviderEnvironmentControl;
  provider: AgentProviderId;
  name: string;
  disabled: boolean | undefined;
  check?: ((name: string, names: readonly string[]) => EnvironmentProblem | null) | undefined;
  title?: string | undefined;
  description?: string | undefined;
}) {
  const { t } = useText();
  let nextId = 0;
  const rowsOf = (environment: Pick<ProviderEnvironment, "variables"> | null): EnvironmentRow[] =>
    (environment?.variables ?? []).map((variable) => ({ ...variable, id: nextId++ }));
  const [draft, setDraft] = createSignal<EnvironmentRow[]>([]);
  const [baseline, setBaseline] = createSignal<string>("[]");
  const [leaving, setLeaving] = createSignal<ReadonlySet<number>>(new Set());
  const [saved, setSaved] = createSignal(false);
  const removeButtons = new Map<number, HTMLButtonElement>();
  let addButton: HTMLButtonElement | undefined;
  const snapshot = (rows: readonly Omit<EnvironmentRow, "id">[]) =>
    JSON.stringify(rows.map(({ name, value, sensitive, stored }) => ({ name, value, sensitive, stored })));
  const kept = () => draft().filter((row) => !leaving().has(row.id));
  const dirty = () => snapshot(kept()) !== baseline();
  const reset = (environment: Pick<ProviderEnvironment, "variables"> | null) => {
    const rows = rowsOf(environment);
    setLeaving(new Set<number>());
    setDraft(rows);
    setBaseline(snapshot(rows));
  };
  createEffect(
    () => props.control.value,
    (environment) => {
      const keep = untrack(() => dirty() && !(saved() && !props.control.error));
      if (keep) return;
      reset(environment);
    },
  );
  const busy = () => Boolean(props.disabled || props.control.pending || props.control.value === null);
  const keptNames = () => kept().map((row) => row.name.trim());
  const problem = (row: EnvironmentRow): string | null => {
    const name = row.name.trim();
    if (name === "" && row.value === "") return null;
    const found = props.check
      ? props.check(name, keptNames())
      : isProviderEnvironmentProvider(props.provider)
        ? providerEnvironmentProblem(props.provider, name, keptNames())
        : null;
    if (found === "name") return t("error.provider.environmentNameInvalid", { name: name || "…" });
    if (found === "reserved") return t("error.provider.environmentNameReserved", { name });
    if (found === "duplicate") return t("error.provider.environmentNameDuplicate", { name });
    return null;
  };
  const invalid = () => kept().some((row) => problem(row) !== null);
  const update = (id: number, change: Partial<EnvironmentRow>) => {
    setSaved(false);
    setDraft((rows) => rows.map((row) => (row.id === id ? { ...row, ...change } : row)));
  };
  const drop = (id: number) => {
    setLeaving((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setDraft((rows) => rows.filter((row) => row.id !== id));
    removeButtons.delete(id);
  };
  const remove = (id: number) => {
    if (leaving().has(id)) return;
    setSaved(false);
    const rows = draft();
    const index = rows.findIndex((row) => row.id === id);
    const staying = rows.filter((row) => row.id !== id && !leaving().has(row.id));
    const next = staying.find((row) => rows.indexOf(row) > index) ?? staying.at(-1) ?? null;
    if (removeButtons.get(id)?.matches(":focus-visible"))
      (next ? removeButtons.get(next.id) : addButton)?.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drop(id);
      return;
    }
    setLeaving((current) => new Set(current).add(id));
    setTimeout(() => {
      if (leaving().has(id)) drop(id);
    }, 260);
  };
  const save = () => {
    const variables: ProviderEnvironmentVariableInput[] = kept()
      .filter((row) => row.name.trim() !== "" || row.value !== "")
      .map((row) => ({
        name: row.name.trim(),
        value: row.sensitive && row.stored && row.value === "" ? null : row.value,
        sensitive: row.sensitive,
      }));
    setSaved(true);
    props.control.onSave(variables);
  };
  const label = (row: EnvironmentRow, index: number) =>
    row.name.trim() || t("provider.settings.environmentUnnamed", { index: index + 1 });
  return (
    <SettingsSection title={props.title ?? t("provider.settings.environment")}>
      <ItemGroup class="settings-modal-card">
        <Item class="settings-modal-row">
          <ItemContent>
            <ItemTitle>{t("provider.settings.environmentVariables")}</ItemTitle>
            <Show
              when={props.control.error}
              fallback={
                <ItemDescription>
                  {props.description ?? t("provider.settings.environmentDescription", { name: props.name })}{" "}
                  {props.provider === "codex" ? `${t("provider.settings.environmentCodexHint")} ` : ""}
                  {t("provider.settings.environmentShellNote")}
                </ItemDescription>
              }
            >
              {(message) => (
                <ItemDescription class="provider-settings-error" role="alert">
                  {message()}
                </ItemDescription>
              )}
            </Show>
          </ItemContent>
          <ItemActions>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy()}
              ref={(element: HTMLButtonElement) => {
                addButton = element;
              }}
              onClick={() => {
                setSaved(false);
                setDraft((rows) => [...rows, { id: nextId++, name: "", value: "", sensitive: false, stored: false }]);
              }}
            >
              <Plus />
              {t("provider.settings.environmentAdd")}
            </Button>
          </ItemActions>
        </Item>
        <For each={draft()} keyed={(row) => row.id}>
          {(row, index) => (
            <div
              class="provider-environment-fold"
              data-leaving={leaving().has(row().id) ? "" : undefined}
              inert={leaving().has(row().id)}
              onTransitionEnd={(event) => {
                if (event.target === event.currentTarget && event.propertyName === "grid-template-rows") drop(row().id);
              }}
            >
              <Item class="settings-modal-row provider-environment-row">
                <div class="provider-environment-fields">
                  <Input
                    size="sm"
                    class="provider-environment-mono"
                    spellcheck={false}
                    autocomplete="off"
                    placeholder={t("provider.settings.environmentNamePlaceholder")}
                    aria-label={t("provider.settings.environmentNameLabel", { index: index() + 1 })}
                    disabled={busy()}
                    value={row().name}
                    onValueChange={(value) => update(row().id, { name: value, stored: false })}
                  />
                  <Input
                    size="sm"
                    class="provider-environment-mono"
                    type={row().sensitive ? "password" : "text"}
                    spellcheck={false}
                    autocomplete="off"
                    placeholder={
                      row().stored
                        ? t("provider.settings.environmentSaved")
                        : t("provider.settings.environmentValuePlaceholder")
                    }
                    aria-label={t("provider.settings.environmentValueLabel", { name: label(row(), index()) })}
                    disabled={busy()}
                    value={row().value}
                    onValueChange={(value) => update(row().id, { value })}
                  />
                  <Show when={problem(row())}>
                    {(message) => <ItemDescription class="provider-settings-error">{message()}</ItemDescription>}
                  </Show>
                </div>
                <ItemActions>
                  <div class="provider-environment-sensitive">
                    <Switch
                      size="sm"
                      checked={row().sensitive}
                      disabled={busy()}
                      aria-label={t("provider.settings.environmentSensitiveLabel", { name: label(row(), index()) })}
                      onChange={(on: boolean) => update(row().id, { sensitive: on, stored: on && row().stored })}
                    />
                    <span aria-hidden="true">{t("provider.settings.environmentSensitive")}</span>
                  </div>
                  <IconButton
                    variant="ghost"
                    size="icon-sm"
                    label={t("provider.settings.environmentRemoveLabel", { name: label(row(), index()) })}
                    disabled={busy()}
                    ref={(element: HTMLButtonElement) => {
                      removeButtons.set(row().id, element);
                    }}
                    onClick={() => remove(row().id)}
                  >
                    <Trash2 />
                  </IconButton>
                </ItemActions>
              </Item>
            </div>
          )}
        </For>
        <Show when={dirty() || (saved() && !props.control.pending && !props.control.error)}>
          <Item class="settings-modal-row">
            <ItemContent>
              <ItemDescription>
                {dirty()
                  ? t("provider.settings.environmentPending", { name: props.name })
                  : t("provider.settings.environmentDone", { name: props.name })}
              </ItemDescription>
            </ItemContent>
            <Show when={dirty()}>
              <ItemActions>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={props.control.pending}
                  onClick={() => reset(props.control.value)}
                >
                  {t("provider.settings.environmentDiscard")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  loading={props.control.pending}
                  disabled={busy() || invalid()}
                  onClick={save}
                >
                  {t("provider.settings.environmentSave")}
                </Button>
              </ItemActions>
            </Show>
          </Item>
        </Show>
      </ItemGroup>
    </SettingsSection>
  );
}
