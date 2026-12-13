const OPEN_POPUP = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
const TEXT_ENTRY = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const COMPOSER_EDITOR = '.composer-editor-surface[contenteditable="true"]';

function shown(element: Element): boolean {
  return !element.closest("[inert], [hidden]") && element.getClientRects().length > 0;
}

function popupOpen(document: Document): boolean {
  return Array.from(document.querySelectorAll(OPEN_POPUP)).some(shown);
}

export function shouldRestoreComposerFocus(editor: HTMLElement): boolean {
  if (!editor.isConnected || editor.getAttribute("contenteditable") !== "true") return false;
  if (editor.closest("[inert], [hidden]")) return false;
  const document = editor.ownerDocument;
  const active = document.activeElement;
  if (active && editor.contains(active)) return false;
  if (popupOpen(document)) return false;
  const selection = document.getSelection();
  if (selection && !selection.isCollapsed && !editor.contains(selection.anchorNode)) return false;
  if (!active || active === document.body || active === document.documentElement) return true;
  return !active.matches(TEXT_ENTRY) && !active.matches(":focus-visible");
}

// The person comes back to the chat (another page closed, the window got the focus again). The focus can be on the
// page trigger in the sidebar (a page gives the focus back to its trigger when it closes) or on nothing. Take the
// focus from a control outside `scope` (the chat area), but not from a text field, an open menu or dialog, or a
// control in the chat.
export function shouldFocusComposerOnReturn(editor: HTMLElement, scope: Element | null): boolean {
  if (!editor.isConnected || editor.getAttribute("contenteditable") !== "true" || !shown(editor)) return false;
  const document = editor.ownerDocument;
  const active = document.activeElement;
  if (active && editor.contains(active)) return false;
  if (popupOpen(document)) return false;
  const selection = document.getSelection();
  if (selection && !selection.isCollapsed && !editor.contains(selection.anchorNode)) return false;
  if (!active || active === document.body || active === document.documentElement) return true;
  if (active.matches(TEXT_ENTRY) || active instanceof HTMLIFrameElement) return false;
  return !scope?.contains(active);
}

// Finds the chat message box in `scope` that can take the focus: the main one, or the open side thread one.
export function returnComposerEditor(scope: ParentNode): HTMLElement | null {
  const editors = Array.from(scope.querySelectorAll<HTMLElement>(COMPOSER_EDITOR)).filter(shown);
  return editors.find((editor) => editor.closest(".composer-wrap")) ?? editors[0] ?? null;
}
