# AGENTS.md

Instructions for AI coding agents working in this repository.

## Project Overview

**tektonVibe (`tekton-vibe`)** is a dark-first React SPA for observing, debugging, cancelling, and re-running Kubernetes Tekton Pipelines (`tekton.dev/v1`). It runs in-cluster as a lightweight Nginx microservice in the `tekton-pipelines` namespace, proxying `/k8s/*` directly to `https://kubernetes.default.svc` with the mounted ServiceAccount token.

## Tech Stack

- **Frontend:** React 19, TypeScript (strict), Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Radix Tabs, Lucide React
- **DAG Visualization:** `@xyflow/react` (React Flow v12) with custom topological column layout
- **Data / State:** `@tanstack/react-query` v5 (adaptive polling + optional K8s watch stream)
- **Routing:** Hash-based router (`src/hooks/useHashRoute.ts`, zero external deps)
- **Runtime:** Multi-stage `Dockerfile` (`node:22-alpine` -> `nginx:1.27-alpine-slim`, non-root UID `10001`)

## Commands

```bash
npm ci                 # Install exact dependencies
npm run dev            # Vite dev server on http://127.0.0.1:5173 (proxies /k8s -> KUBE_PROXY_TARGET)
npm run typecheck      # TypeScript check (tsc -b --noEmit)
npm run build          # Typecheck + production bundle into dist/
npm run preview        # Preview dist/ with production security headers on 127.0.0.1:4173
```

Local cluster testing:
```bash
kubectl proxy --port=8001
# Then switch the header toggle to "Kube REST" (or set VITE_TEKTON_DATA_SOURCE=kube in .env.local)
```

Always run `npm run build` after code changes to verify both TypeScript (`tsc -b`) and the Vite bundle.

## Architecture & Key Paths

- `src/types/tekton.ts` — Canonical `tekton.dev/v1` TypeScript interfaces (`PipelineRun`, `TaskRun`, `StepState`, `Condition`, etc.).
- `src/api/` — Transport-agnostic `TektonDataSource` interface (`types.ts`), runtime switcher (`DataSourceProvider.tsx`), `kubeDataSource.ts` (REST + watch + cancel/rerun), `mockDataSource.ts`, and `config.ts`.
- `src/hooks/useTekton.ts` — TanStack Query hooks (`usePipelineRuns`, `usePipelineRun`, `useTaskRuns`, `useStepLog`, `useCancelPipelineRun`, `useRerunPipelineRun`).
- `src/lib/tekton.ts` — Status normalization, `getGitMetadata()`, `parseTaskCounts()`, `safeHttpUrl()`.
- `src/lib/ansi.ts` — Safe ANSI SGR parser returning React spans (never uses `dangerouslySetInnerHTML`).
- `src/components/dag/` — `PipelineDag.tsx`, `TaskNode.tsx`, `dagLayout.ts` (topological longest-path column layout supporting `runAfter`, implicit `$(tasks.<name>.results.*)` edges, and `finally` tasks).
- `src/components/logs/` — `TaskDetailDrawer.tsx` (full-screen overlay), `StepTabs.tsx`, `AnsiTerminal.tsx`.
- `src/components/dashboard/` — `PipelineRunTable.tsx`, `FilterBar.tsx`, `PipelineRunDetailView.tsx`.
- `src/mocks/` — Deterministic time-driven Tekton simulator (`engine.ts`, `mockPipelineRuns.ts`, `logTemplates.ts`).
- `nginx.conf` & `default.conf.template` — Production Nginx root config and server template.
- `Dockerfile` — Multi-stage Kaniko-compatible build.
- `kube/manifest.yaml` — ServiceAccount (`tekton-ui-sa`), ClusterRole/Binding (`tekton-ui-reader`), Deployment, Service, Ingress.

## Project Conventions & UI Decisions

- **SCM metadata extraction (`src/lib/tekton.ts`):** Resolves Pipelines-as-Code annotations first, then falls back to this cluster's `spec.params` convention:
  - `COMMIT_ID` -> commit SHA
  - `REVISION` -> branch name
  - `ACTOR_DISPLAY_NAME` -> author
  - `REPOSITORY_NAME` / `REPOSITORY_URL` -> repository info
  - Commit message is optional (not present in current cluster params).
- **PipelineRun list ordering (`src/App.tsx`):** Always sorted descending by `status.startTime ?? metadata.creationTimestamp`.
- **Task detail panel (`src/components/dashboard/PipelineRunDetailView.tsx`):** Intentionally renders full-screen (`absolute inset-0 w-full h-full`) over the DAG so logs and params have maximum readability.
- **`when` badge (`src/components/dag/TaskNode.tsx`):** Keep compact — display only `when` (do not inline full expressions on the DAG node).
- **Cancel & Rerun (`src/api/kubeDataSource.ts`):**
  - Cancel sends `PATCH` with `Content-Type: application/json-patch+json` replacing `/spec/status` with `"Cancelled"`.
  - Rerun sends `POST` cloning `spec` (clearing `spec.status`), using `metadata.generateName` and label `tekton.dev/rerunOf`.

## Infrastructure & Nginx Constraints

- **Pod logs HTTP 406 pitfall:** Kubernetes Core API `/api/v1/namespaces/*/pods/*/log` returns `406 Not Acceptable` if `Accept: text/plain` is sent strictly. Keep `Accept: */*` in both `kubeDataSource.ts` (`getStepLog`) and `default.conf.template`.
- **Probe log noise:** `nginx.conf` maps `kube-probe` User-Agent to `$loggable = 0` so liveness/readiness probes do not pollute pod stdout logs.
- **Non-root Nginx (`UID 10001`):** `pid` and all `*_temp_path` directives live in `/tmp`. Do not put main-context directives (`worker_processes`, `events`, `http`) inside `default.conf.template`.
- **Kaniko compatibility:** `Dockerfile` uses an inline `ENTRYPOINT ["/bin/sh", "-c"]` + `CMD` to run `envsubst` and `exec nginx -g 'daemon off;'` instead of an external script to avoid CRLF/exec format issues in Kaniko builds.
- **RBAC (`kube/manifest.yaml`):** `tekton-ui-reader` requires `get, list, watch, patch, create` on `tekton.dev/pipelineruns`, and `get, list, watch` on `taskruns`, `pipelines`, `tasks`, `customruns`, `pods`, `pods/log`, `namespaces`.
- **ServiceAccount & Helm Chart note:** `Dockerfile` injects `/var/run/secrets/kubernetes.io/serviceaccount/token` into `K8S_TOKEN` once at startup via `envsubst`. In the Helm chart, `tekton-ui-sa` must keep the `tekton-ui-reader` ClusterRole/Binding above and either use a non-expiring `kubernetes.io/service-account-token` Secret or handle projected token rotation (e.g. `njs` or periodic `nginx -s reload`), otherwise API calls will return `401` when the projected token expires.
- **Concurrency target:** Designed for ~50 concurrent users on 2 low-footprint replicas (`50m` CPU / `64Mi` RAM requests). Avoid adding heavy polling or uncached per-row API calls.

## Security Rules

- Never store cluster tokens or secrets in `localStorage`, `sessionStorage`, or client bundles; authentication is injected server-side by Nginx/BFF.
- Never use `dangerouslySetInnerHTML` or `innerHTML`; render logs and cluster strings as escaped React text nodes.
- Validate Kubernetes path segments (`namespace`, `name`, `pod`, `container`) against DNS-1123 patterns before issuing `fetch` calls.
- Keep `vite.config.ts` dev/preview bound to `127.0.0.1` (never `0.0.0.0`).
