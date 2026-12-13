import { AGENT_ROW_SIZES, type AgentRowSize } from "@codebot/contracts/app-appearance";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@codebot/ui";
import type { JSX } from "@solidjs/web";
import { useText } from "../../text";
import { SIDEBAR_ROW_SIZE_LABEL } from "../sidebar/sidebar-types";

const options = [...AGENT_ROW_SIZES];

export interface AgentRowSizeSelectProps {
  value: AgentRowSize;
  onChange: (value: AgentRowSize) => void;
  mount?: HTMLElement | undefined;
}

export function AgentRowSizeSelect(props: AgentRowSizeSelectProps): JSX.Element {
  const { t } = useText();
  return (
    <Select<AgentRowSize>
      class="settings-modal-select"
      options={options}
      value={props.value}
      onChange={(size) => size && props.onChange(size)}
      placement="bottom-end"
      itemComponent={(itemProps) => (
        <SelectItem item={itemProps.item}>{t(SIDEBAR_ROW_SIZE_LABEL[itemProps.item.rawValue])}</SelectItem>
      )}
    >
      <SelectTrigger size="sm" aria-label={t("sidebar.rowSize.title")}>
        <SelectValue<AgentRowSize>>{(state) => t(SIDEBAR_ROW_SIZE_LABEL[state.selectedOption()])}</SelectValue>
      </SelectTrigger>
      <SelectContent mount={props.mount} />
    </Select>
  );
}
