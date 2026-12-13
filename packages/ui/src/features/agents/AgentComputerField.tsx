import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@codebot/ui";
import { createSignal } from "solid-js";
import { useText } from "../../text";

export const AUTO_AGENT_COMPUTER = "auto";

export interface AgentComputerChoice {
  id: string;
  name: string;
}

export interface AgentComputerFieldProps {
  choices: readonly AgentComputerChoice[];
  value: string;
  note?: string | null | undefined;
  onChange: (computerId: string) => void;
}

export function AgentComputerField(props: AgentComputerFieldProps & { disabled?: boolean | undefined }) {
  const { t } = useText();
  const [field, setField] = createSignal<HTMLElement>();
  const menuMount = () => field()?.closest(".ui-dialog-overlay") ?? undefined;
  const label = (computerId: string | undefined) =>
    computerId === AUTO_AGENT_COMPUTER
      ? t("agent.setup.computerAuto")
      : (props.choices.find((choice) => choice.id === computerId)?.name ?? t("agent.setup.computerAuto"));
  return (
    <div ref={setField}>
      <Field label={t("agent.setup.computer")} description={props.note ?? undefined}>
        <Select<string>
          options={[AUTO_AGENT_COMPUTER, ...props.choices.map((choice) => choice.id)]}
          value={props.value}
          disallowEmptySelection={true}
          disabled={props.disabled}
          placement="bottom-start"
          onChange={(next) => {
            if (next !== null) props.onChange(next);
          }}
          itemComponent={(item) => <SelectItem item={item.item}>{label(item.item.rawValue)}</SelectItem>}
        >
          <SelectTrigger aria-label={t("agent.setup.computer")}>
            <SelectValue<string>>{(state) => label(state.selectedOption())}</SelectValue>
          </SelectTrigger>
          <SelectContent mount={menuMount()} />
        </Select>
      </Field>
    </div>
  );
}
