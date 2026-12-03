/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Data Detective microservice (Hall of Fame / BGH). Empty = local mode only. */
  readonly VITE_DETECTIVE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
