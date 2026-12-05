/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" in the public demo build (see lib/mode.ts). */
  readonly VITE_DEMO_ONLY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
