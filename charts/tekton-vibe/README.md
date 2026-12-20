# tekton-vibe Helm Chart

Helm chart for deploying **tekton-vibe** on standard Kubernetes and OpenShift 4 (OCP4).

## Platform Compatibility (`platform`)

| `platform` | Behavior |
| --- | --- |
| `auto` (default) | Detects OpenShift via `route.openshift.io/v1` API capability. Falls back to Kubernetes otherwise. |
| `kubernetes` | Keeps `podSecurityContext` UID/GID (`10001`). Disables auto-Route unless `openshift.route.enabled=true`. |
| `openshift` | Strips `runAsUser`, `runAsGroup`, and `fsGroup` so OpenShift SCC `restricted-v2` assigns UID/GID. Enables `Route` when `openshift.route.enabled=auto\|true`. |

Both platforms run with `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities.drop: ["ALL"]`, and `seccompProfile.type: RuntimeDefault`.

## RBAC Modes (`rbac.scope`)

Choose whether Tekton `PipelineRun`s run across the whole cluster or only in specific namespace(s):

- **Cluster-wide (`rbac.scope: cluster`, default):** creates a `ClusterRole` + `ClusterRoleBinding` so the UI lists `PipelineRun`s across all namespaces.
- **Single namespace (`rbac.scope: namespace`):** creates a `Role` + `RoleBinding` only in `.Release.Namespace` (no cluster-admin privileges required) and automatically injects `"namespaces": ["<release-namespace>"]` into `/usr/share/nginx/html/config/config.json`.
- **Multiple specific namespaces (`rbac.scope: namespace` + `rbac.namespaces`):** creates a `Role` + `RoleBinding` in each listed namespace and configures the UI to query only those namespaces.

```bash
# Single namespace (release namespace only)
helm upgrade --install tekton-vibe ./charts/tekton-vibe \
  -n my-team --create-namespace \
  --set rbac.scope=namespace

# Specific namespaces
helm upgrade --install tekton-vibe ./charts/tekton-vibe \
  -n my-team --create-namespace \
  --set rbac.scope=namespace \
  --set 'rbac.namespaces={my-team,staging}'
```

Set `--set rbac.allowActions=false` for strict read-only RBAC (disables Cancel & Rerun).

## Quick Install

### Kubernetes

```bash
helm upgrade --install tekton-vibe ./charts/tekton-vibe \
  -n tekton-pipelines --create-namespace \
  --set platform=kubernetes \
  --set ingress.enabled=true \
  --set ingress.className=nginx \
  --set ingress.hosts[0].host=tekton-vibe.example.com \
  --set ingress.hosts[0].paths[0].path=/ \
  --set ingress.hosts[0].paths[0].pathType=Prefix
```

### OpenShift 4 (OCP4)

```bash
helm upgrade --install tekton-vibe ./charts/tekton-vibe \
  -n tekton-pipelines --create-namespace \
  -f ./charts/tekton-vibe/values-openshift.yaml
```

## Optional Authentication (`oauth2-proxy`)

The chart exposes `extraContainers`, `extraVolumes`, and `service.targetPort` so you can front `tekton-vibe` with `oauth2-proxy` (or OpenShift `oauth-proxy`) as a sidecar without modifying templates:

```yaml
# values-oauth2-proxy.yaml
service:
  targetPort: proxy # Routes Ingress/Route -> Service -> oauth2-proxy -> 127.0.0.1:8080

extraContainers:
  - name: oauth2-proxy
    image: quay.io/oauth2-proxy/oauth2-proxy:v7.8.1
    args:
      - --http-address=0.0.0.0:4180
      - --upstream=http://127.0.0.1:8080
      - --provider=oidc
      - --oidc-issuer-url=https://idp.example.com
      - --email-domain=example.com
    envFrom:
      - secretRef:
          name: tekton-vibe-oauth2-proxy # OAUTH2_PROXY_CLIENT_ID, CLIENT_SECRET, COOKIE_SECRET
    ports:
      - name: proxy
        containerPort: 4180
        protocol: TCP
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
```

Alternatively, if you already run a central `oauth2-proxy` with NGINX Ingress, configure `ingress.annotations` directly (`nginx.ingress.kubernetes.io/auth-url` and `auth-signin`).

## Key Values

| Parameter | Description | Default |
| --- | --- | --- |
| `platform` | Target platform (`auto`, `kubernetes`, `openshift`) | `auto` |
| `replicaCount` | Number of pod replicas | `2` |
| `image.repository` | Container image repository | `ghcr.io/agustinlare/tekton-vibe` |
| `image.tag` | Image tag (defaults to `Chart.appVersion`) | `""` |
| `serviceAccount.create` | Create `ServiceAccount` | `true` |
| `rbac.create` | Create RBAC manifests | `true` |
| `rbac.scope` | `cluster` (`ClusterRole`) or `namespace` (`Role`) | `cluster` |
| `rbac.namespaces` | Target namespaces when `rbac.scope=namespace` | `[]` (release namespace) |
| `rbac.allowActions` | Allow `patch`/`create` on `pipelineruns` (Cancel & Rerun) | `true` |
| `config.enabled` | Mount runtime `config.json` `ConfigMap` | `true` |
| `podSecurityContext` | Pod security context (UID/GID stripped on OpenShift) | `10001` / `RuntimeDefault` |
| `securityContext` | Container security context | `readOnlyRootFilesystem: true`, drop `ALL` |
| `service.targetPort` | Backend port name/number (`proxy` for sidecars) | `http` |
| `extraContainers` | Additional containers (e.g. `oauth2-proxy` sidecar) | `[]` |
| `extraVolumes` | Additional volumes for sidecars | `[]` |
| `ingress.enabled` | Enable standard Kubernetes `Ingress` | `false` |
| `openshift.route.enabled` | OpenShift `Route` mode (`auto`, `true`, `false`) | `auto` |
| `openshift.route.tls` | Route TLS config (`edge` + `Redirect`) | enabled |
| `resources` | CPU/Memory requests and limits | `50m`/`64Mi` req, `200m`/`128Mi` lim |
