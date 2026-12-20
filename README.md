# tekton-vibe

A lightweight, dark-first React UI for observing, debugging, cancelling, and re-running Kubernetes Tekton Pipelines (`tekton.dev/v1`).

Runs as a static SPA served by a non-root Nginx container (`UID 10001`) that proxies `/k8s/*` directly to the Kubernetes API using the pod's mounted ServiceAccount token—no separate backend required.

## Features

- **PipelineRuns Dashboard** — Filterable list ordered by start/creation time with status, duration, task progress, and Git metadata.
- **Interactive Pipeline DAG** — Topological layout built with React Flow (`@xyflow/react`) supporting `runAfter`, implicit `$(tasks.<name>.results.*)` dependencies, `when` badges, and `finally` tasks.
- **Step Logs & Task Inspector** — Full-screen task overlay with step tabs, safe ANSI SGR color rendering, and params/results inspection.
- **Pipeline Actions** — Cancel running `PipelineRun`s (`PATCH` `/spec/status`) and re-run completed/failed ones (`POST` with `generateName` and `tekton.dev/rerunOf` label).
- **Runtime Data Source Switcher** — Toggle between the built-in deterministic **Mock** simulator and live **Kube REST** (adaptive polling or Kubernetes `watch` stream).

## Tech Stack

- React 19, TypeScript, Vite 8, Tailwind CSS v4
- `@tanstack/react-query` v5, `@xyflow/react` v12, Radix Tabs, Lucide React
- Multi-stage Docker build (`node:22-alpine` → `nginx:1.27-alpine-slim`)

## Local Development

```bash
npm ci
npm run dev
```

By default, the app boots in `mock` mode at `http://127.0.0.1:5173`.

To connect to a live Kubernetes cluster locally:

```bash
kubectl proxy --port=8001
```

Then switch the header toggle to **Kube REST** (or set `VITE_TEKTON_DATA_SOURCE=kube` in `.env.local`).

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on `127.0.0.1:5173` |
| `npm run typecheck` | Run `tsc -b --noEmit` |
| `npm run build` | Typecheck and build production bundle to `dist/` |
| `npm run preview` | Preview production bundle on `127.0.0.1:4173` |

## Configuration

Copy `.env.example` to `.env.local` to customize build-time defaults:

- `VITE_TEKTON_DATA_SOURCE` — `mock` (default) or `kube`
- `VITE_TEKTON_API_BASE` — Same-origin API base path (default `/k8s`)
- `VITE_TEKTON_NAMESPACES` — Optional comma-separated namespace allow-list (uses namespaced `LIST` calls for least-privilege RBAC)
- `VITE_TEKTON_LIVE_MODE` — `polling` (default) or `watch`
- `KUBE_PROXY_TARGET` — Dev/preview proxy upstream (default `http://127.0.0.1:8001`)

### Runtime Git Param Mapping

You can override how Git metadata is extracted from `PipelineRun.spec.params` at runtime without rebuilding by mounting a JSON file at `/usr/share/nginx/html/config/config.json` (e.g., via a Kubernetes `ConfigMap`):

```json
{
  "gitParams": {
    "sha": ["COMMIT_ID", "revision", "git-revision", "commit-sha"],
    "message": ["commit-message", "git-commit-message"],
    "author": ["ACTOR_DISPLAY_NAME", "git-author", "author", "sender"],
    "branch": ["REVISION", "branch", "git-branch", "git-ref"],
    "repoUrl": ["REPOSITORY_URL", "repo-url", "git-url"],
    "repoName": ["REPOSITORY_NAME", "repo-name", "repository-name"]
  }
}
```

## Docker & Kubernetes

Build the container image:

```bash
docker build -t tekton-vibe:latest .
```

The container listens on port `8080` as non-root user `10001:0` (OpenShift `restricted-v2` SCC compatible). When deployed in-cluster with a ServiceAccount token at `/var/run/secrets/kubernetes.io/serviceaccount/token`, Nginx automatically injects the bearer token for `/k8s/*` requests and reloads when projected tokens rotate.

### Helm Installation

The chart is published to GHCR as an OCI artifact at `oci://ghcr.io/agustinlare/charts/tekton-vibe`, and the image at `ghcr.io/agustinlare/tekton-vibe` (`linux/amd64`, `linux/arm64`). Each GitHub Release also attaches `tekton-vibe-<version>.tgz`. From a clone, use `./charts/tekton-vibe` instead of the OCI reference.

#### Kubernetes

```bash
VERSION=0.1.1
CHART=oci://ghcr.io/agustinlare/charts/tekton-vibe

helm upgrade --install tekton-vibe "${CHART}" --version "${VERSION}" \
  -n tekton-pipelines --create-namespace \
  --set platform=kubernetes \
  --set ingress.enabled=true \
  --set ingress.className=nginx \
  --set ingress.hosts[0].host=tekton-vibe.example.com \
  --set ingress.hosts[0].paths[0].path=/ \
  --set ingress.hosts[0].paths[0].pathType=Prefix
```

#### OpenShift 4 (OCP4)

With `platform=auto` (default), the chart automatically detects `route.openshift.io/v1`, omits `runAsUser`/`runAsGroup`/`fsGroup` for `restricted-v2` SCC compatibility, and creates a TLS `edge` `Route`:

```bash
VERSION=0.1.1
CHART=oci://ghcr.io/agustinlare/charts/tekton-vibe

helm upgrade --install tekton-vibe "${CHART}" --version "${VERSION}" \
  -n tekton-pipelines --create-namespace \
  --set platform=openshift \
  --set openshift.route.enabled=true

# Retrieve the auto-generated Route URL
oc get route tekton-vibe -n tekton-pipelines -o jsonpath='https://{.spec.host}{"\n"}'
```

To use a custom hostname or local chart overrides, pass `-f charts/tekton-vibe/values-openshift.yaml` or `--set openshift.route.host=tekton-vibe.apps.cluster.example.com`.

#### RBAC Scope: Cluster-wide vs. Namespace-scoped

- **All namespaces (default, `rbac.scope=cluster`):** creates a `ClusterRole` + `ClusterRoleBinding`.
- **Single or specific namespaces (`rbac.scope=namespace`):** creates `Role` + `RoleBinding` (no cluster-admin required) and automatically writes `"namespaces"` into the mounted `config.json` so the UI only queries those namespaces:

```bash
# Release namespace only
helm upgrade --install tekton-vibe "${CHART}" --version "${VERSION}" \
  -n my-team --create-namespace \
  --set rbac.scope=namespace

# Multiple specific namespaces
helm upgrade --install tekton-vibe "${CHART}" --version "${VERSION}" \
  -n my-team --create-namespace \
  --set rbac.scope=namespace \
  --set 'rbac.namespaces={my-team,staging}'
```

#### Protecting the UI with `oauth2-proxy`

For production exposure, front `tekton-vibe` with authentication via either:
- **Sidecar (`oauth2-proxy` / OCP `oauth-proxy`):** pass `extraContainers`, `extraVolumes`, and `--set service.targetPort=proxy` (full example in [charts/tekton-vibe/README.md](charts/tekton-vibe/README.md#optional-authentication-oauth2-proxy)).
- **Ingress auth annotations:** set `ingress.annotations` (e.g. NGINX `auth-url`/`auth-signin`).

Minimum RBAC required for full functionality (including Cancel & Rerun):

- `tekton.dev` / `pipelineruns`: `get`, `list`, `watch`, `patch`, `create`
- `tekton.dev` / `taskruns`, `pipelines`, `tasks`, `customruns`: `get`, `list`, `watch`
- `""` (core) / `pods`, `pods/log`, `namespaces`: `get`, `list`, `watch`

## Releasing (maintainers)

One version number is used for the app, the image and the chart.

1. Move *Unreleased* entries in `CHANGELOG.md` to a new `## [X.Y.Z] - YYYY-MM-DD` section.
2. Set `version` and `appVersion` in `charts/tekton-vibe/Chart.yaml` to `X.Y.Z`, and run `npm version X.Y.Z --no-git-tag-version`.
3. Merge to `main`, then `git tag vX.Y.Z && git push origin vX.Y.Z`.

`.github/workflows/release.yml` refuses the tag if it does not match `Chart.yaml` and `package.json`, or if the CHANGELOG has no section for it. Otherwise it runs typecheck, lint, unit tests and the chart checks, then publishes `ghcr.io/agustinlare/tekton-vibe:X.Y.Z` (plus `X.Y`, `X` and `latest`, for amd64 and arm64, with SBOM and provenance), the chart at `oci://ghcr.io/agustinlare/charts/tekton-vibe`, and a GitHub Release with the chart `.tgz`. Tags with a suffix (`v1.0.0-rc.1`) become pre-releases.

Packages published from this public repository inherit its visibility. If one shows up as private, change it in its *Package settings*, or `helm install` fails pulling the image.

## License

[MIT](LICENSE)
