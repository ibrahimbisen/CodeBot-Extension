// Text of the extension that has no entry in the shared message files yet. These files are copies from the Mac app
// repository, so a new entry for the extension goes here until the Mac app repository has it.

export const shareTabsText = {
  label: "Share my tabs with agents",
  own: "Agents on this computer of yours can see the address and title of your open tabs.",
  other: "This computer is not yours. CodeBot shares no tab list unless you turn this on.",
};

export function resumeAskTitle(values: { agent: string; site: string }): string {
  return `${values.agent} wants to use ${values.site} again`;
}

export const resumeAskNote =
  "You stopped CodeBot in this tab with the Chrome bar. Allow it only if you want it to go on.";
export const resumeAskAction = "Use the tab again";
