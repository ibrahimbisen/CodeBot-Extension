import type { LivePagePerson, LivePageShare, LivePageShareKind } from "@codebot/contracts/ipc";
import type { AppTextKey } from "@codebot/i18n";
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertIcon,
  Button,
  ConfirmDialog,
  Dialog,
  Heading,
  IconButton,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  Link,
  Mail,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Text,
  Trash2,
  TriangleAlert,
  UserPlus,
  UserRound,
  UsersRound,
  X,
} from "@codebot/ui";
import { createEffect, createSignal, For, Show } from "solid-js";
import { useText } from "../../text";

type Access = "view" | "edit";

const ACCESS: Access[] = ["view", "edit"];
const ACCESS_LABEL = {
  view: "livePages.share.canView",
  edit: "livePages.share.canEdit",
} as const satisfies Record<Access, AppTextKey>;
const KIND_LABEL = {
  user: null,
  group: "livePages.share.group",
  link: "livePages.share.link",
  email: "livePages.share.email",
  other: "livePages.share.other",
} as const satisfies Record<LivePageShareKind, AppTextKey | null>;
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;

function accessOf(canEdit: boolean): Access {
  return canEdit ? "edit" : "view";
}

function KindIcon(props: { kind: LivePageShareKind }) {
  const icon = () => {
    if (props.kind === "group") return <UsersRound aria-hidden="true" />;
    if (props.kind === "email") return <Mail aria-hidden="true" />;
    if (props.kind === "user") return <UserRound aria-hidden="true" />;
    return <Link aria-hidden="true" />;
  };
  return <ItemMedia class="live-page-share-icon">{icon()}</ItemMedia>;
}

function AccessSelect(props: {
  canEdit: boolean;
  label: string;
  mount: HTMLElement | undefined;
  onChange: (canEdit: boolean) => void;
}) {
  const { t } = useText();
  return (
    <Select<Access>
      class="live-page-share-select"
      options={ACCESS}
      value={accessOf(props.canEdit)}
      placement="bottom-end"
      onChange={(next) => {
        if (next && next !== accessOf(props.canEdit)) props.onChange(next === "edit");
      }}
      itemComponent={(item) => <SelectItem item={item.item}>{t(ACCESS_LABEL[item.item.rawValue])}</SelectItem>}
    >
      <SelectTrigger size="sm" aria-label={props.label}>
        <SelectValue<Access>>{() => t(ACCESS_LABEL[accessOf(props.canEdit)])}</SelectValue>
      </SelectTrigger>
      <SelectContent mount={props.mount} />
    </Select>
  );
}

function Problem(props: { message: string }) {
  return (
    <Alert tone="danger" report={false} role="alert">
      <AlertIcon>
        <TriangleAlert />
      </AlertIcon>
      <AlertContent>
        <AlertDescription>{props.message}</AlertDescription>
      </AlertContent>
    </Alert>
  );
}

export interface LivePageShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  otherOwner: string | null;
  shares: readonly LivePageShare[] | null;
  loadProblem: string | null;
  busy: boolean;
  actionProblem: string | null;
  query: string;
  people: readonly LivePagePerson[] | null;
  searching: boolean;
  searchProblem: string | null;
  onRetry: () => void;
  onQueryChange: (query: string) => void;
  onAdd: (person: LivePagePerson, canEdit: boolean) => Promise<boolean>;
  onChange: (share: LivePageShare, canEdit: boolean) => Promise<boolean>;
  onRemove: (share: LivePageShare) => Promise<boolean>;
}

export function LivePageShareDialog(props: LivePageShareDialogProps) {
  const { t } = useText();
  const [layer, setLayer] = createSignal<HTMLElement>();
  const [newCanEdit, setNewCanEdit] = createSignal(false);
  const [removing, setRemoving] = createSignal<{ share: LivePageShare; name: string } | null>(null);
  const [restoreFocus, setRestoreFocus] = createSignal<HTMLElement | null>(null);
  let searchInput: HTMLInputElement | undefined;
  let results: HTMLDivElement | undefined;

  createEffect(
    () => props.open,
    (open) => {
      if (open) return;
      setNewCanEdit(false);
      setRemoving(null);
    },
  );

  const shareName = (share: LivePageShare) => {
    const kind = KIND_LABEL[share.kind];
    return share.label || share.withId || t(kind ?? "livePages.share.other");
  };
  const shareDetail = (share: LivePageShare) => {
    const kind = KIND_LABEL[share.kind];
    const name = shareName(share);
    const parts = [kind === null ? "" : t(kind), share.withId].filter((part) => part !== "" && part !== name);
    const editable = share.kind === "user" || share.kind === "group";
    return [...parts, ...(editable ? [] : [t("livePages.share.readOnly")])].join(" · ");
  };
  const personDetail = (person: LivePagePerson) =>
    [person.target === "group" ? t("livePages.share.group") : "", person.id === person.label ? "" : person.id]
      .filter((part) => part !== "")
      .join(" · ");
  const searchStatus = () => {
    if (props.searchProblem !== null) return "";
    if (props.query.trim().length < MIN_QUERY_LENGTH) return t("livePages.share.searchHint");
    if (props.searching) return t("livePages.share.searching");
    return props.people?.length === 0 ? t("common.noMatches") : "";
  };

  async function add(person: LivePagePerson): Promise<void> {
    if (!(await props.onAdd(person, newCanEdit()))) return;
    setNewCanEdit(false);
    searchInput?.focus();
  }

  async function confirmRemoval(): Promise<void> {
    const target = removing();
    if (!target) return;
    if (await props.onRemove(target.share)) setRestoreFocus(searchInput ?? null);
    setRemoving(null);
  }

  function moveInResults(event: KeyboardEvent): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...(results?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const current = buttons.findIndex((button) => button.matches(":focus"));
    const next = event.key === "ArrowDown" ? current + 1 : current - 1;
    if (buttons.length === 0 || next < -1 || next >= buttons.length) return;
    event.preventDefault();
    const target = next === -1 ? searchInput : buttons[next];
    target?.focus();
  }

  return (
    <>
      <Dialog.Root open={props.open} onOpenChange={(open) => props.onOpenChange(open)}>
        <Dialog.Portal>
          <Dialog.Overlay class="ui-confirm-dialog-overlay">
            <Dialog.Content
              as="section"
              class="ui-confirm-dialog live-page-share"
              ref={setLayer}
              aria-busy={props.busy ? "true" : undefined}
            >
              <header class="live-page-share-head">
                <div class="live-page-share-title">
                  <Dialog.Title as="h2" class="ui-heading" data-size="md" data-tone="primary">
                    {t("livePages.share.title", { name: props.name })}
                  </Dialog.Title>
                  <Dialog.Description class="live-page-share-description">
                    {t("livePages.share.description")}
                  </Dialog.Description>
                </div>
                <Show when={props.busy}>
                  <Spinner size="sm" label={t("common.loading")} />
                </Show>
                <IconButton label={t("common.close")} variant="ghost" onClick={() => props.onOpenChange(false)}>
                  <X />
                </IconButton>
              </header>
              <div class="live-page-share-body">
                <Show when={props.otherOwner}>
                  {(owner) => (
                    <Text tone="muted" variant="caption">
                      {t("livePages.share.ownerNote", { owner: owner() })}
                    </Text>
                  )}
                </Show>
                <Show when={props.loadProblem}>
                  {(message) => (
                    <>
                      <Problem message={message()} />
                      <Button size="sm" variant="secondary" class="live-page-share-retry" onClick={props.onRetry}>
                        {t("common.retry")}
                      </Button>
                    </>
                  )}
                </Show>
                <Show when={props.actionProblem}>{(message) => <Problem message={message()} />}</Show>
                <Show
                  when={props.shares}
                  fallback={
                    <Show when={props.loadProblem === null}>
                      <Spinner label={t("common.loading")} />
                    </Show>
                  }
                >
                  {(shares) => (
                    <>
                      <div class="live-page-share-search">
                        <Input
                          type="search"
                          size="sm"
                          autocomplete="off"
                          spellcheck={false}
                          maxlength={MAX_QUERY_LENGTH}
                          ref={(element: HTMLInputElement) => {
                            searchInput = element;
                            requestAnimationFrame(() => element.focus({ preventScroll: true }));
                          }}
                          aria-label={t("livePages.share.search")}
                          placeholder={t("livePages.share.search")}
                          value={props.query}
                          onValueChange={props.onQueryChange}
                          onKeyDown={moveInResults}
                        />
                        <AccessSelect
                          canEdit={newCanEdit()}
                          label={t("livePages.share.newAccess")}
                          mount={layer()}
                          onChange={setNewCanEdit}
                        />
                      </div>
                      <Show when={props.searchProblem}>{(message) => <Problem message={message()} />}</Show>
                      <Text tone="muted" variant="caption" role="status">
                        {searchStatus()}
                      </Text>
                      <Show when={(props.people?.length ?? 0) > 0}>
                        <ItemGroup
                          surface="subtle"
                          role="group"
                          aria-label={t("livePages.share.results")}
                          ref={(element: HTMLDivElement) => {
                            results = element;
                          }}
                          onKeyDown={moveInResults}
                        >
                          <For each={props.people ?? []} keyed={(person) => `${person.target}:${person.id}`}>
                            {(person) => (
                              <Item size="compact">
                                <KindIcon kind={person().target} />
                                <ItemContent>
                                  <ItemTitle>{person().label}</ItemTitle>
                                  <Show when={personDetail(person())}>
                                    {(detail) => <ItemDescription>{detail()}</ItemDescription>}
                                  </Show>
                                </ItemContent>
                                <ItemActions>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label={t("livePages.share.add", { name: person().label })}
                                    onClick={() => void add(person())}
                                  >
                                    <UserPlus aria-hidden="true" />
                                    {t("common.add")}
                                  </Button>
                                </ItemActions>
                              </Item>
                            )}
                          </For>
                        </ItemGroup>
                      </Show>
                      <Heading as="h3" size="sm">
                        {t("livePages.share.access")}
                      </Heading>
                      <Show
                        when={shares().length > 0}
                        fallback={
                          <Text tone="muted" variant="caption">
                            {t("livePages.share.empty")}
                          </Text>
                        }
                      >
                        <ItemGroup surface="subtle" role="group" aria-label={t("livePages.share.access")}>
                          <For each={shares()} keyed={(share) => share.id}>
                            {(share) => (
                              <Item size="compact">
                                <KindIcon kind={share().kind} />
                                <ItemContent>
                                  <ItemTitle>{shareName(share())}</ItemTitle>
                                  <Show when={shareDetail(share())}>
                                    {(detail) => <ItemDescription>{detail()}</ItemDescription>}
                                  </Show>
                                </ItemContent>
                                <ItemActions>
                                  <Show
                                    when={share().canChange}
                                    fallback={
                                      <Text tone="muted" variant="caption">
                                        {t(ACCESS_LABEL[accessOf(share().canEdit)])}
                                      </Text>
                                    }
                                  >
                                    <AccessSelect
                                      canEdit={share().canEdit}
                                      label={t("livePages.share.permission", { name: shareName(share()) })}
                                      mount={layer()}
                                      onChange={(canEdit) => void props.onChange(share(), canEdit)}
                                    />
                                    <IconButton
                                      label={t("livePages.share.remove", { name: shareName(share()) })}
                                      variant="ghost"
                                      onClick={() => {
                                        setRestoreFocus(null);
                                        setRemoving({ share: share(), name: shareName(share()) });
                                      }}
                                    >
                                      <Trash2 />
                                    </IconButton>
                                  </Show>
                                </ItemActions>
                              </Item>
                            )}
                          </For>
                        </ItemGroup>
                      </Show>
                    </>
                  )}
                </Show>
              </div>
              <footer class="ui-confirm-dialog-actions">
                <Button type="button" variant="ghost" onClick={() => props.onOpenChange(false)}>
                  {t("common.done")}
                </Button>
              </footer>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog
        open={props.open && removing() !== null}
        title={t("livePages.share.removeTitle", { name: removing()?.name ?? "" })}
        description={t("livePages.share.removeDescription", { name: removing()?.name ?? "" })}
        confirmLabel={t("common.remove")}
        initialFocus="cancel"
        restoreFocusTarget={restoreFocus()}
        onCancel={() => setRemoving(null)}
        onConfirm={confirmRemoval}
      />
    </>
  );
}
