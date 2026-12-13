import {
  type AgentProviderId,
  DEFAULT_PROVIDER_ACCOUNT_ID,
  type ProviderAccountStatus,
  type ProviderEnvironmentVariableInput,
  type ProviderInstanceSetup,
  type ProviderInstanceUpdate,
  providerInstanceTakesArguments,
  providerInstanceVariableProblem,
} from "@codebot/contracts/ipc";
import {
  Button,
  Field,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  NativeSelect,
  Plus,
  SettingsSection,
  Textarea,
} from "@codebot/ui";
import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { providerAccountName } from "../../components/provider-accounts";
import { useText } from "../../text";
import { EnvironmentSection } from "./ProviderEnvironmentSection";

export interface ProviderInstanceControl {
  load: (accountId: string) => Promise<ProviderInstanceSetup>;
  save: (update: Omit<ProviderInstanceUpdate, "provider">) => Promise<ProviderInstanceSetup>;
}

type InstanceAccount = Pick<ProviderAccountStatus, "id" | "label" | "email">;

function argumentLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function ProviderInstancesSection(props: {
  control: ProviderInstanceControl;
  provider: AgentProviderId;
  name: string;
  accounts: readonly InstanceAccount[];
  disabled: boolean | undefined;
}) {
  const { t, errorMessage } = useText();
  const instances = () => props.accounts.filter((account) => account.id !== DEFAULT_PROVIDER_ACCOUNT_ID);
  const [chosen, setChosen] = createSignal<string | null>(null);
  const selected = () => {
    const id = chosen();
    return instances().find((account) => account.id === id)?.id ?? instances()[0]?.id ?? null;
  };
  const [setup, setSetup] = createSignal<ProviderInstanceSetup | null>(null);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);
  const [newName, setNewName] = createSignal("");
  const [cliPath, setCliPath] = createSignal("");
  const [launchText, setLaunchText] = createSignal("");
  const instanceName = (accountId: string) => providerAccountName(t, props.accounts, accountId);
  const busy = () => Boolean(props.disabled || pending());

  const show = (value: ProviderInstanceSetup) => {
    setSetup(value);
    setCliPath(value.cliPath ?? "");
    setLaunchText(value.launchArguments.join("\n"));
  };

  createEffect(selected, (accountId) => {
    setSetup(null);
    if (accountId !== untrack(chosen)) {
      setError(null);
      setNotice(null);
    }
    if (!accountId) return;
    props.control.load(accountId).then(
      (value) => {
        if (selected() === accountId) show(value);
      },
      (cause: unknown) => {
        if (selected() === accountId)
          setError(
            errorMessage(cause, t("provider.settings.instanceLoadFailed", { instance: instanceName(accountId) })),
          );
      },
    );
  });

  async function run(task: () => Promise<ProviderInstanceSetup>, done: (value: ProviderInstanceSetup) => string) {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const value = await task();
      setChosen(value.accountId);
      show(value);
      setNotice(done(value));
    } catch (cause) {
      setError(errorMessage(cause, t("error.provider.useChangeFailed")));
    } finally {
      setPending(false);
    }
  }

  const add = () => {
    const label = newName().trim() || null;
    return run(
      () => props.control.save({ accountId: null, label, variables: [], cliPath: null, launchArguments: [] }),
      (value) => {
        setNewName("");
        return t("provider.settings.instanceAdded", { instance: label ?? instanceName(value.accountId) });
      },
    );
  };

  const kept = (value: ProviderInstanceSetup): ProviderEnvironmentVariableInput[] =>
    value.variables.map((variable) => ({
      name: variable.name,
      value: variable.sensitive && variable.stored ? null : variable.value,
      sensitive: variable.sensitive,
    }));

  const saveLaunch = () => {
    const current = setup();
    if (!current) return;
    void run(
      () =>
        props.control.save({
          accountId: current.accountId,
          variables: kept(current),
          cliPath: cliPath().trim() || null,
          launchArguments: providerInstanceTakesArguments(props.provider) ? argumentLines(launchText()) : [],
        }),
      (value) => t("provider.settings.instanceSaved", { instance: instanceName(value.accountId) }),
    );
  };

  const launchDirty = () => {
    const current = setup();
    if (!current) return false;
    return (
      (cliPath().trim() || null) !== current.cliPath ||
      JSON.stringify(argumentLines(launchText())) !== JSON.stringify(current.launchArguments)
    );
  };

  return (
    <>
      <SettingsSection title={t("provider.settings.instances")}>
        <ItemGroup class="settings-modal-card">
          <Item class="settings-modal-row">
            <ItemContent>
              <ItemTitle>{t("provider.settings.instances")}</ItemTitle>
              <ItemDescription>
                {t("provider.settings.instancesDescription", { name: props.name })}{" "}
                {t("provider.settings.instanceDefault")}
              </ItemDescription>
            </ItemContent>
          </Item>
          <Item class="settings-modal-row provider-instance-add">
            <ItemContent>
              <Input
                size="sm"
                maxlength={60}
                autocomplete="off"
                placeholder={t("provider.settings.instanceNamePlaceholder")}
                aria-label={t("provider.settings.instanceNameLabel")}
                disabled={busy()}
                value={newName()}
                onValueChange={setNewName}
              />
            </ItemContent>
            <ItemActions>
              <Button type="button" variant="outline" size="sm" disabled={busy()} onClick={() => void add()}>
                <Plus />
                {t("provider.settings.instanceAdd")}
              </Button>
            </ItemActions>
          </Item>
          <Show when={instances().length > 0}>
            <Item class="settings-modal-row provider-instance-editor">
              <ItemContent>
                <Field label={t("provider.settings.instanceChoose")} htmlFor={`provider-instance-${props.provider}`}>
                  <NativeSelect
                    id={`provider-instance-${props.provider}`}
                    size="sm"
                    value={selected() ?? ""}
                    disabled={busy()}
                    onChange={(event) => setChosen(event.currentTarget.value)}
                  >
                    <For each={instances()}>
                      {(account) => <option value={account.id}>{instanceName(account.id)}</option>}
                    </For>
                  </NativeSelect>
                </Field>
                <Field
                  label={t("provider.settings.instanceCliPath")}
                  description={t("provider.settings.instanceCliPathDescription", { name: props.name })}
                  htmlFor={`provider-instance-cli-${props.provider}`}
                >
                  <Input
                    id={`provider-instance-cli-${props.provider}`}
                    size="sm"
                    class="provider-environment-mono"
                    spellcheck={false}
                    autocomplete="off"
                    disabled={busy() || setup() === null}
                    value={cliPath()}
                    onValueChange={setCliPath}
                  />
                </Field>
                <Show when={providerInstanceTakesArguments(props.provider)}>
                  <Field
                    label={t("provider.settings.instanceArguments")}
                    description={t("provider.settings.instanceArgumentsDescription")}
                    htmlFor={`provider-instance-args-${props.provider}`}
                  >
                    <Textarea
                      id={`provider-instance-args-${props.provider}`}
                      size="sm"
                      rows={3}
                      class="provider-environment-mono"
                      spellcheck={false}
                      disabled={busy() || setup() === null}
                      value={launchText()}
                      onValueChange={setLaunchText}
                    />
                  </Field>
                </Show>
              </ItemContent>
              <ItemActions>
                <Button
                  type="button"
                  size="sm"
                  loading={pending()}
                  disabled={busy() || !launchDirty()}
                  onClick={saveLaunch}
                >
                  {t("provider.settings.instanceSave")}
                </Button>
              </ItemActions>
            </Item>
          </Show>
          <Show when={error() ?? notice()}>
            {(message) => (
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemDescription
                    class={error() ? "provider-settings-error" : undefined}
                    role={error() ? "alert" : "status"}
                  >
                    {message()}
                  </ItemDescription>
                </ItemContent>
              </Item>
            )}
          </Show>
        </ItemGroup>
      </SettingsSection>
      <Show when={setup()}>
        {(current) => (
          <EnvironmentSection
            control={{
              value: current(),
              pending: pending(),
              error: null,
              onSave: (variables) =>
                void run(
                  () =>
                    props.control.save({
                      accountId: current().accountId,
                      variables,
                      cliPath: current().cliPath,
                      launchArguments: current().launchArguments,
                    }),
                  (value) => t("provider.settings.instanceSaved", { instance: instanceName(value.accountId) }),
                ),
            }}
            provider={props.provider}
            name={instanceName(current().accountId)}
            disabled={props.disabled}
            title={t("provider.settings.instanceVariables", { instance: instanceName(current().accountId) })}
            description={t("provider.settings.instanceVariablesDescription")}
            check={(name, names) => providerInstanceVariableProblem(current().provider, name, names)}
          />
        )}
      </Show>
    </>
  );
}
