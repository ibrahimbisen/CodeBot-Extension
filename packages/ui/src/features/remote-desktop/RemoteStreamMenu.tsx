import type { AppTextKey } from "@codebot/i18n";
import { ChevronRight, DropdownMenu } from "@codebot/ui";
import { For } from "solid-js";
import { useText } from "../../text";
import { MenuMark } from "../sidebar/SidebarFilterMenu";
import {
  REMOTE_STREAM_FRAME_RATE_TEXT,
  REMOTE_STREAM_FRAME_RATES,
  REMOTE_STREAM_QUALITIES,
  REMOTE_STREAM_QUALITY_TEXT,
  REMOTE_STREAM_RESOLUTION_TEXT,
  REMOTE_STREAM_RESOLUTIONS,
  type RemoteStreamChoiceField,
  type RemoteStreamSettings,
  type RemoteStreamTextKey,
} from "./remote-stream-settings";

interface RemoteStreamMenuProps {
  settings: RemoteStreamSettings;
  onChange: (settings: RemoteStreamSettings) => void;
}

const STREAM_CHOICE_TITLE = {
  quality: "remoteDesktop.stream.quality",
  resolution: "remoteDesktop.stream.resolution",
  frameRate: "remoteDesktop.stream.frameRate",
} as const satisfies Record<RemoteStreamChoiceField, AppTextKey>;

function StreamChoice<K extends RemoteStreamChoiceField>(props: {
  field: K;
  options: readonly RemoteStreamSettings[K][];
  labels: Record<RemoteStreamSettings[K], RemoteStreamTextKey>;
  menu: RemoteStreamMenuProps;
}) {
  const { t } = useText();
  const label = (value: RemoteStreamSettings[K]): RemoteStreamTextKey => props.labels[value];
  const title = (): (typeof STREAM_CHOICE_TITLE)[RemoteStreamChoiceField] => STREAM_CHOICE_TITLE[props.field];
  return (
    <DropdownMenu.Sub overlap gutter={4}>
      <DropdownMenu.SubTrigger>
        <span>{t(title())}</span>
        <span class="ui-menu-trailing">{t(label(props.menu.settings[props.field]))}</span>
        <ChevronRight size={14} aria-hidden="true" />
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent class="ui-action-menu" aria-label={t(title())}>
          <DropdownMenu.RadioGroup
            value={props.menu.settings[props.field]}
            onChange={(value: string) => {
              const choice = props.options.find((option) => option === value);
              if (choice !== undefined && choice !== props.menu.settings[props.field])
                props.menu.onChange({ ...props.menu.settings, [props.field]: choice });
            }}
          >
            <For each={props.options}>
              {(option) => (
                <DropdownMenu.RadioItem value={option}>
                  <MenuMark on={props.menu.settings[props.field] === option} />
                  <span>{t(label(option))}</span>
                </DropdownMenu.RadioItem>
              )}
            </For>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

export function RemoteStreamMenuItems(props: RemoteStreamMenuProps) {
  const { t } = useText();
  return (
    <>
      <StreamChoice
        field="quality"
        options={REMOTE_STREAM_QUALITIES}
        labels={REMOTE_STREAM_QUALITY_TEXT}
        menu={props}
      />
      <StreamChoice
        field="resolution"
        options={REMOTE_STREAM_RESOLUTIONS}
        labels={REMOTE_STREAM_RESOLUTION_TEXT}
        menu={props}
      />
      <StreamChoice
        field="frameRate"
        options={REMOTE_STREAM_FRAME_RATES}
        labels={REMOTE_STREAM_FRAME_RATE_TEXT}
        menu={props}
      />
      <DropdownMenu.CheckboxItem
        checked={props.settings.stats}
        closeOnSelect={false}
        onChange={() => props.onChange({ ...props.settings, stats: !props.settings.stats })}
      >
        <MenuMark on={props.settings.stats} />
        <span>{t("remoteDesktop.stream.stats")}</span>
      </DropdownMenu.CheckboxItem>
    </>
  );
}
