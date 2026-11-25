import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { setDemo } from "@/lib/mode";

// Los tests de componentes usan los datos de demostración (sin red); el cliente
// real se prueba aparte con fetch simulado y en los e2e contra la API.
beforeEach(() => setDemo(true));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom no implementa showModal()/close() de <dialog>. Este polyfill mínimo
// reproduce lo que nuestros componentes necesitan: el atributo `open` y el
// evento `close`. El comportamiento real (foco atrapado, Esc, fondo) se prueba
// en los tests e2e con un navegador de verdad.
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

// matchMedia no existe en jsdom; algunos componentes lo consultan (celular / escritorio).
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
