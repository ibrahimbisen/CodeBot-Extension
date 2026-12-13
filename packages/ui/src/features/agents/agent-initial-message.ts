import { agentWelcomeMessage } from "@codebot/contracts/agent-welcome";
import type { FirstAgentDraft } from "./FirstAgentSetup";

export function createAgentInitialMessage(
  draft: Pick<FirstAgentDraft, "purpose">,
  welcomeSupported: boolean,
  welcomeLanguage: string,
): string {
  if (welcomeSupported) return agentWelcomeMessage({ language: welcomeLanguage });
  const purpose = draft.purpose.trim();
  return purpose ? `Your ongoing role is: ${purpose}` : "Greet me briefly.";
}
