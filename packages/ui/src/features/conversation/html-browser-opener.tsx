import type { JSX } from "@solidjs/web";
import { createContext, useContext } from "solid-js";

export type OpenHtmlInBrowser = (html: string) => void;

const HtmlBrowserOpenerContext = createContext<OpenHtmlInBrowser | null>(null);

export function HtmlBrowserOpener(props: { open: OpenHtmlInBrowser; children: JSX.Element }): JSX.Element {
  return <HtmlBrowserOpenerContext value={props.open}>{props.children}</HtmlBrowserOpenerContext>;
}

export function useHtmlBrowserOpener(): OpenHtmlInBrowser | null {
  return useContext(HtmlBrowserOpenerContext);
}
