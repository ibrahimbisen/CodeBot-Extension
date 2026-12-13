import { Ban, Button, Image, Input, RadioGroup } from "@codebot/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";
import { useText } from "../../text";
import { ChatBackdrop } from "../conversation/ChatBackdrop";
import {
  CHAT_BACKDROP_LABEL,
  CHAT_BACKDROP_SCENES,
  type ChatBackdropChoice,
  customBackdropChoice,
  customBackdropId,
  isChatBackdropChoice,
  isChatBackdropScene,
} from "../conversation/chat-backdrop";

type Option = ChatBackdropChoice | "none";

export interface ChatBackdropSelectCustom {
  id: string;
  name: string;
}

export interface ChatBackdropSelectProps {
  value: ChatBackdropChoice | null;
  onChange: (value: ChatBackdropChoice | null) => void;
  custom: readonly ChatBackdropSelectCustom[];
  accept: string;
  onUpload: (file: File) => void;
  onRemove: (id: string) => void;
  busy?: boolean;
  mount?: HTMLElement | undefined;
}

export function ChatBackdropSelect(props: ChatBackdropSelectProps): JSX.Element {
  const { t } = useText();
  let fileInput: HTMLInputElement | undefined;
  const options = createMemo<Option[]>(() => [
    "none",
    ...CHAT_BACKDROP_SCENES,
    ...props.custom.map((backdrop) => customBackdropChoice(backdrop.id)),
  ]);
  const names = createMemo(() => new Map(props.custom.map((backdrop) => [backdrop.id, backdrop.name])));
  const label = (option: Option | undefined) => {
    if (option === undefined || option === "none") return t("settings.chatBackdrop.none");
    if (isChatBackdropScene(option)) return t(CHAT_BACKDROP_LABEL[option]);
    return names().get(customBackdropId(option) ?? "") ?? t("settings.chatBackdrop.none");
  };
  const value = (): Option => {
    const current = props.value;
    return current !== null && options().includes(current) ? current : "none";
  };
  const selectedCustomId = () => {
    const current = value();
    return current === "none" ? null : customBackdropId(current);
  };
  return (
    <div class="settings-backdrop-control">
      <RadioGroup.Root
        class="settings-backdrop-gallery"
        aria-label={t("settings.chatBackdrop.title")}
        value={value()}
        onChange={(next) => {
          const option = options().find((entry) => entry === next);
          if (option) props.onChange(option !== "none" && isChatBackdropChoice(option) ? option : null);
        }}
      >
        <For each={options()}>
          {(option) => (
            <RadioGroup.Item class="settings-backdrop-tile" value={option}>
              <RadioGroup.ItemInput />
              <RadioGroup.ItemControl class="settings-backdrop-card">
                <span class="settings-backdrop-thumb">
                  <Show
                    when={option !== "none" && isChatBackdropScene(option) ? option : undefined}
                    fallback={
                      <Show
                        when={option !== "none"}
                        fallback={<Ban class="settings-backdrop-icon" aria-hidden="true" />}
                      >
                        <Image class="settings-backdrop-icon" aria-hidden="true" />
                      </Show>
                    }
                  >
                    {(scene) => <ChatBackdrop scene={scene()} preview />}
                  </Show>
                </span>
                <RadioGroup.ItemLabel class="settings-backdrop-name">{label(option)}</RadioGroup.ItemLabel>
              </RadioGroup.ItemControl>
            </RadioGroup.Item>
          )}
        </For>
      </RadioGroup.Root>
      <div class="settings-backdrop-actions">
        <Input
          ref={(element: HTMLInputElement) => (fileInput = element)}
          hidden
          type="file"
          tabindex={-1}
          aria-label={t("settings.chatBackdrop.upload")}
          accept={props.accept}
          onChange={(event: Event & { currentTarget: HTMLInputElement }) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) props.onUpload(file);
          }}
        />
        <Show when={selectedCustomId()}>
          {(id) => (
            <Button variant="ghost" size="sm" type="button" disabled={props.busy} onClick={() => props.onRemove(id())}>
              {t("common.remove")}
            </Button>
          )}
        </Show>
        <Button variant="outline" size="sm" type="button" disabled={props.busy} onClick={() => fileInput?.click()}>
          {t("settings.chatBackdrop.upload")}
        </Button>
      </div>
    </div>
  );
}
