/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TEKTON_DATA_SOURCE?: string;
  readonly VITE_TEKTON_API_BASE?: string;
  readonly VITE_TEKTON_NAMESPACES?: string;
  readonly VITE_TEKTON_LIVE_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
