/// <reference types="electron-vite/node" />

interface ImportMetaEnv {
  /** Development only: another Hosther API address (https, or http on this computer) */
  readonly MAIN_VITE_HOSTHER_API?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
