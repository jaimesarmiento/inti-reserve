import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";
export type Palette = "inti" | "teal";

const MODE_KEY = "inti-reserve:theme";
const PALETTE_KEY = "inti-reserve:palette";
const listeners = new Set<() => void>();

function read(): { mode: ThemeMode; palette: Palette } {
  const stored = localStorage.getItem(MODE_KEY);
  const mode: ThemeMode =
    stored === "dark" || stored === "light"
      ? stored
      : window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  const palette: Palette = localStorage.getItem(PALETTE_KEY) === "teal" ? "teal" : "inti";
  return { mode, palette };
}

let snapshot = typeof window === "undefined" ? { mode: "light" as ThemeMode, palette: "inti" as Palette } : read();

/** Applies theme and palette to <html>. Called at startup, before the first render. */
export function applyTheme() {
  snapshot = read();
  const root = document.documentElement;
  root.classList.toggle("dark", snapshot.mode === "dark");
  root.dataset.palette = snapshot.palette;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute(
      "content",
      snapshot.mode === "dark" ? "#16191f" : snapshot.palette === "teal" ? "#0f766e" : "#f59e0b",
    );
  listeners.forEach((l) => l());
}

export function setThemeMode(mode: ThemeMode) {
  localStorage.setItem(MODE_KEY, mode);
  applyTheme();
}

export function setPalette(palette: Palette) {
  localStorage.setItem(PALETTE_KEY, palette);
  applyTheme();
}

export function useTheme() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}
