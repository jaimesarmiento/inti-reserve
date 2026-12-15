import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { resetAnnouncer } from "@/lib/announce";
import { setDemo } from "@/lib/mode";

// Component tests use the demo data (no network); the real client is tested
// separately with a mocked fetch and in the e2e tests against the API.
beforeEach(() => setDemo(true));

afterEach(() => {
  resetAnnouncer();
  cleanup();
  localStorage.clear();
});

// jsdom does not implement <dialog>'s showModal()/close(). This minimal
// polyfill covers what our components need: the `open` attribute and the
// `close` event. Real behavior (focus trap, Esc, backdrop) is covered by the
// e2e tests in a real browser.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

// jsdom has no matchMedia; some components query it (mobile / desktop).
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
