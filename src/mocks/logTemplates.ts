/** Realistic log fixtures (with ANSI SGR sequences, as emitted by real CI tools). */

const ESC = '\u001b[';
const c = {
  dim: (s: string) => `${ESC}90m${s}${ESC}0m`,
  green: (s: string) => `${ESC}32m${s}${ESC}0m`,
  red: (s: string) => `${ESC}31m${s}${ESC}0m`,
  yellow: (s: string) => `${ESC}33m${s}${ESC}0m`,
  cyan: (s: string) => `${ESC}36m${s}${ESC}0m`,
  bold: (s: string) => `${ESC}1m${s}${ESC}0m`,
  boldRed: (s: string) => `${ESC}1;31m${s}${ESC}0m`,
};

export const gitClone = (url: string, revision: string): string[] => [
  c.dim('+ git config --global --add safe.directory /workspace/output'),
  c.dim(`+ /ko-app/git-init -url=${url} -revision=${revision} -path=/workspace/output/ -sslVerify=true -depth=1`),
  `{"level":"info","ts":1730203201.1,"caller":"git/git.go:178","msg":"Successfully cloned ${url} @ ${revision} (grafted, HEAD) in path /workspace/output/"}`,
  `{"level":"info","ts":1730203201.4,"caller":"git/git.go:217","msg":"Successfully initialized and updated submodules in path /workspace/output/"}`,
  c.dim('+ cd /workspace/output/'),
  c.dim('+ git rev-parse HEAD'),
  revision,
  c.green('Results written: commit, url, committer-date'),
];

export const goModDownload = (): string[] => [
  c.dim('+ go mod download -x'),
  'go: downloading github.com/stretchr/testify v1.10.0',
  'go: downloading github.com/prometheus/client_golang v1.21.1',
  'go: downloading go.uber.org/zap v1.27.0',
  'go: downloading k8s.io/apimachinery v0.32.3',
  'go: downloading google.golang.org/grpc v1.71.0',
  c.green('✔ modules downloaded (182 packages, 41.2 MiB)'),
];

export const goVet = (): string[] => [
  c.dim('+ go vet ./...'),
  c.green('✔ go vet: no issues found'),
];

export const goTestPass = (pkg: string): string[] => [
  c.dim('+ go test -race -count=1 -coverprofile=coverage.out ./...'),
  `ok  \t${pkg}/internal/api\t2.184s\tcoverage: 81.4% of statements`,
  `ok  \t${pkg}/internal/ledger\t3.912s\tcoverage: 88.0% of statements`,
  `ok  \t${pkg}/internal/store\t1.553s\tcoverage: 74.9% of statements`,
  `ok  \t${pkg}/pkg/money\t0.311s\tcoverage: 96.2% of statements`,
  `?   \t${pkg}/cmd/server\t[no test files]`,
  c.green('PASS'),
];

export const goTestFail = (pkg: string): string[] => [
  c.dim('+ go test -race -count=1 -coverprofile=coverage.out ./...'),
  `ok  \t${pkg}/internal/api\t2.091s\tcoverage: 80.9% of statements`,
  '=== RUN   TestSettlement_IdempotentRetry',
  '=== RUN   TestSettlement_IdempotentRetry/duplicate_key',
  '    settlement_test.go:142:',
  '        \tError Trace:\t/workspace/source/internal/ledger/settlement_test.go:142',
  '        \tError:      \tNot equal:',
  '        \t            \texpected: 1',
  '        \t            \tactual  : 2',
  '        \tTest:       \tTestSettlement_IdempotentRetry/duplicate_key',
  '        \tMessages:   \tledger entry must be written exactly once per idempotency key',
  c.red('--- FAIL: TestSettlement_IdempotentRetry (0.04s)'),
  c.red('    --- FAIL: TestSettlement_IdempotentRetry/duplicate_key (0.02s)'),
  c.red('FAIL'),
  c.red(`FAIL\t${pkg}/internal/ledger\t4.207s`),
  `ok  \t${pkg}/internal/store\t1.602s\tcoverage: 75.1% of statements`,
  c.boldRed('FAIL'),
  c.dim('Error: process completed with exit code 1'),
];

export const golangciLint = (): string[] => [
  c.dim('+ golangci-lint run --timeout=5m --out-format=colored-line-number'),
  c.dim('level=info msg="[config_reader] Config search paths: [./ /workspace/source /workspace /]"'),
  c.dim('level=info msg="[lintersdb] Active 14 linters: [errcheck gosec govet ineffassign revive staticcheck unused ...]"'),
  c.yellow('internal/api/handler.go:88:2: G104: Errors unhandled (gosec)'),
  c.dim('level=info msg="File cache stats: 214 entries of total size 1.9MiB"'),
  c.green('✔ 0 issues (1 warning suppressed by //nolint)'),
];

export const npmLint = (): string[] => [
  c.dim('+ npm ci --no-audit --prefer-offline'),
  'added 1284 packages in 21s',
  c.dim('+ npm run lint'),
  '> eslint . --max-warnings=0',
  c.green('✔ No ESLint warnings or errors'),
];

export const npmBuild = (app: string): string[] => [
  c.dim('+ npm ci --no-audit --prefer-offline'),
  'added 1284 packages in 19s',
  c.dim(`+ npm run build --workspace=${app}`),
  `> ${app}@4.12.0 build`,
  '> vite build',
  c.cyan('vite v8.3.5 building for production...'),
  'transforming...',
  '✓ 1873 modules transformed.',
  'rendering chunks...',
  'computing gzip size...',
  `dist/index.html                   0.62 kB │ gzip:   0.38 kB`,
  `dist/assets/index-Cq2x8hZp.css   48.11 kB │ gzip:   9.02 kB`,
  `dist/assets/index-B7f1kLmA.js   312.44 kB │ gzip:  98.71 kB`,
  c.green('✓ built in 14.82s'),
];

export const npmTest = (app: string): string[] => [
  c.dim(`+ npm test --workspace=${app} -- --reporter=dot`),
  '',
  c.cyan(' RUN  v3.2.4 /workspace/source/apps/' + app),
  '',
  ' ············································································',
  ' ··································',
  '',
  c.green(' Test Files  38 passed (38)'),
  c.green('      Tests  412 passed (412)'),
  '   Start at  15:02:11',
  '   Duration  18.94s',
];

export const kanikoBuild = (image: string, digest: string): string[] => [
  c.dim(`+ /kaniko/executor --dockerfile=./Dockerfile --context=dir:///workspace/source --destination=${image} --digest-file=/tekton/results/IMAGE_DIGEST --cache=true`),
  'INFO[0000] Retrieving image manifest gcr.io/distroless/static-debian12:nonroot',
  'INFO[0001] Retrieving image manifest golang:1.24-alpine',
  'INFO[0002] Built cross stage deps: map[0:[/out/server]]',
  'INFO[0002] Executing 0 build triggers',
  'INFO[0003] Checking for cached layer registry.internal/cache:5c1f8...',
  c.green('INFO[0003] Using caching version of cmd: RUN go mod download'),
  'INFO[0004] RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server',
  'INFO[0019] Taking snapshot of full filesystem...',
  'INFO[0021] COPY --from=0 /out/server /server',
  'INFO[0021] USER 65532:65532',
  'INFO[0021] ENTRYPOINT ["/server"]',
  `INFO[0023] Pushing image to ${image}`,
  c.green(`INFO[0026] Pushed ${image.split(':')[0]}@${digest}`),
];

export const trivyScan = (image: string): string[] => [
  c.dim(`+ trivy image --exit-code 1 --severity CRITICAL,HIGH --ignore-unfixed ${image}`),
  '2026-10-29T15:04:12.118Z\tINFO\tVulnerability scanning is enabled',
  '2026-10-29T15:04:14.502Z\tINFO\tDetected OS\tfamily="debian" version="12.7"',
  '2026-10-29T15:04:14.502Z\tINFO\tNumber of language-specific files\tnum=1',
  '',
  `${image} (debian 12.7)`,
  '=======================================',
  c.green('Total: 0 (HIGH: 0, CRITICAL: 0)'),
  '',
  c.dim('+ cosign verify-attestation --type slsaprovenance ... OK'),
];

export const kubectlDeploy = (ns: string, app: string): string[] => [
  c.dim(`+ kustomize edit set image ${app}=$(params.image)`),
  c.dim(`+ kubectl apply -k overlays/staging -n ${ns}`),
  `serviceaccount/${app} unchanged`,
  `configmap/${app}-config-5h2kd8m9 created`,
  `service/${app} unchanged`,
  `deployment.apps/${app} configured`,
  `horizontalpodautoscaler.autoscaling/${app} unchanged`,
  c.dim(`+ kubectl rollout status deployment/${app} -n ${ns} --timeout=180s`),
  `Waiting for deployment "${app}" rollout to finish: 1 of 3 updated replicas are available...`,
  `Waiting for deployment "${app}" rollout to finish: 2 of 3 updated replicas are available...`,
  c.green(`deployment "${app}" successfully rolled out`),
];

export const notify = (channel: string, status: string): string[] => [
  c.dim(`+ curl -sS -X POST "$WEBHOOK_URL" -H 'Content-Type: application/json' --data @payload.json`),
  `Posting pipeline status "${status}" to ${channel}`,
  'ok',
];

export const integrationTests = (): string[] => [
  c.dim('+ docker compose -f e2e/compose.yaml up -d --wait'),
  ' ✔ Container e2e-postgres-1  Healthy',
  ' ✔ Container e2e-redis-1     Healthy',
  ' ✔ Container e2e-backend-1   Healthy',
  ' ✔ Container e2e-worker-1    Healthy',
  ' ✔ Container e2e-frontend-1  Healthy',
  c.dim('+ npx playwright test --reporter=line'),
  'Running 64 tests using 4 workers',
  '[1/64] [chromium] › checkout.spec.ts:12:3 › guest checkout',
  '[16/64] [chromium] › orders.spec.ts:44:5 › order history paginates',
  '[32/64] [chromium] › admin.spec.ts:9:3 › RBAC hides billing for viewers',
  '[48/64] [chromium] › search.spec.ts:21:3 › faceted search',
  '[64/64] [chromium] › webhooks.spec.ts:77:3 › retries on 503',
  c.green('  64 passed (2.1m)'),
];

export const publishRelease = (version: string): string[] => [
  c.dim(`+ goreleaser release --clean --skip=validate`),
  `  • starting release version=${version}`,
  '  • building binaries',
  '  • archives',
  '  • calculating checksums',
  '  • signing artifacts (cosign keyless)',
  '  • publishing',
  c.green(`  • release succeeded after 41s`),
];

export const cleanup = (): string[] => [
  c.dim('+ find /workspace/source -mindepth 1 -delete'),
  'workspace cleaned',
];

export const buildGoBinary = (): string[] => [
  c.dim('+ CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o dist/app ./cmd/app'),
  c.green('✔ dist/app (18.4 MiB)'),
];
