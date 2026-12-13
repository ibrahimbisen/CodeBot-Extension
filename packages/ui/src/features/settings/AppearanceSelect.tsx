import {
  APP_APPEARANCES,
  type AppAppearance,
  type AppThemePalette,
  isAppAppearance,
} from "@codebot/contracts/app-appearance";
import { CODEBOT_DARK_PALETTE, CODEBOT_LIGHT_PALETTE } from "@codebot/contracts/app-theme-defaults";
import type { AppTextKey } from "@codebot/i18n";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";
import { RadioGroup } from "../../complex";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../select";
import { useText } from "../../text";

export type AppearanceSelectValue = AppAppearance | `palette:${string}`;

const PALETTE_PREFIX = "palette:";

export function appearanceSelectValue(preference: {
  appearance: AppAppearance;
  palette: string | null;
}): AppearanceSelectValue {
  return preference.palette === null ? preference.appearance : `${PALETTE_PREFIX}${preference.palette}`;
}

function paletteOfSelectValue(value: AppearanceSelectValue): string | null {
  return isAppAppearance(value) ? null : value.slice(PALETTE_PREFIX.length);
}

export function appearanceChangeOfSelectValue(
  value: AppearanceSelectValue,
): { appearance: AppAppearance; palette: null } | { palette: string } {
  return isAppAppearance(value)
    ? { appearance: value, palette: null }
    : { palette: value.slice(PALETTE_PREFIX.length) };
}

const APPEARANCE_KEYS = {
  system: "settings.appearance.theme.system",
  light: "settings.appearance.theme.light",
  dark: "settings.appearance.theme.dark",
} as const satisfies Record<AppAppearance, AppTextKey>;

function sameValues(before: readonly AppearanceSelectValue[], after: readonly AppearanceSelectValue[]): boolean {
  return before.length === after.length && before.every((value, index) => value === after[index]);
}

export interface AppearanceSelectPalette {
  id: string;
  name: string;
  scheme?: "light" | "dark";
  colors?: AppThemePalette["colors"];
}

export interface AppearanceSelectProps {
  value: AppearanceSelectValue;
  onChange: (value: AppearanceSelectValue) => void;
  palettes?: readonly AppearanceSelectPalette[] | undefined;
  mount?: HTMLElement | undefined;
  variant?: "select" | "gallery";
}

export function AppearanceSelect(props: AppearanceSelectProps): JSX.Element {
  const { t } = useText();
  const options = createMemo(
    (): AppearanceSelectValue[] => [
      ...APP_APPEARANCES,
      ...(props.palettes ?? []).map((palette): AppearanceSelectValue => `${PALETTE_PREFIX}${palette.id}`),
    ],
    { equals: sameValues },
  );
  const label = (value: AppearanceSelectValue | undefined) => {
    if (value === undefined) return "";
    if (isAppAppearance(value)) return t(APPEARANCE_KEYS[value]);
    const id = paletteOfSelectValue(value);
    return props.palettes?.find((palette) => palette.id === id)?.name ?? "";
  };

  const shortLabel = (value: AppearanceSelectValue) => label(value).replace(/^CodeBot /u, "");
  const colorsOf = (value: AppearanceSelectValue): AppThemePalette["colors"] | undefined => {
    if (value === "light") return CODEBOT_LIGHT_PALETTE.colors;
    if (value === "dark" || value === "system") return CODEBOT_DARK_PALETTE.colors;
    const id = paletteOfSelectValue(value);
    return props.palettes?.find((palette) => palette.id === id)?.colors;
  };

  if (props.variant === "gallery")
    return (
      <RadioGroup.Root
        class="settings-backdrop-gallery settings-theme-gallery"
        aria-label={t("settings.appearance.theme.title")}
        value={props.value}
        onChange={(next) => {
          const value = options().find((entry) => entry === next);
          if (value && value !== props.value) props.onChange(value);
        }}
      >
        <For each={options()}>
          {(option) => (
            <RadioGroup.Item class="settings-backdrop-tile" value={option}>
              <RadioGroup.ItemInput />
              <RadioGroup.ItemControl class="settings-backdrop-card">
                <span class="settings-backdrop-thumb settings-theme-thumb">
                  <Show
                    when={option === "system"}
                    fallback={<ThemeMiniWindow colors={colorsOf(option) ?? CODEBOT_DARK_PALETTE.colors} />}
                  >
                    <span class="settings-theme-split">
                      <ThemeMiniWindow colors={CODEBOT_LIGHT_PALETTE.colors} />
                      <ThemeMiniWindow colors={CODEBOT_DARK_PALETTE.colors} />
                    </span>
                  </Show>
                </span>
                <RadioGroup.ItemLabel class="settings-backdrop-name" title={label(option)}>
                  {shortLabel(option)}
                </RadioGroup.ItemLabel>
              </RadioGroup.ItemControl>
            </RadioGroup.Item>
          )}
        </For>
      </RadioGroup.Root>
    );

  return (
    <Select<AppearanceSelectValue>
      class="settings-modal-select settings-modal-theme-select"
      options={options()}
      value={props.value}
      onChange={(value) => value && value !== props.value && props.onChange(value)}
      placement="bottom-end"
      itemComponent={(itemProps) => <SelectItem item={itemProps.item}>{label(itemProps.item.rawValue)}</SelectItem>}
    >
      <SelectTrigger size="sm" aria-label={t("settings.appearance.theme.title")}>
        <SelectValue<AppearanceSelectValue>>{(state) => label(state.selectedOption())}</SelectValue>
      </SelectTrigger>
      <SelectContent mount={props.mount} />
    </Select>
  );
}

function ThemeMiniWindow(props: { colors: AppThemePalette["colors"] }): JSX.Element {
  return (
    <span class="settings-theme-window" style={{ background: props.colors.frame }} aria-hidden="true">
      <span class="settings-theme-sidebar" style={{ background: props.colors.sidebar }}>
        <span class="settings-theme-line" style={{ background: props.colors.textMuted }} />
        <span class="settings-theme-line" style={{ background: props.colors.textMuted }} />
        <span class="settings-theme-line" style={{ background: props.colors.textMuted }} />
      </span>
      <span class="settings-theme-canvas" style={{ background: props.colors.canvas }}>
        <span
          class="settings-theme-bubble"
          style={{ background: props.colors.surface, "border-color": props.colors.border }}
        >
          <span class="settings-theme-line" style={{ background: props.colors.text }} />
        </span>
        <span class="settings-theme-accent" style={{ background: props.colors.accent }} />
      </span>
    </span>
  );
}
