/**
 * Mock fixtures for local development (`VITE_TEKTON_DATA_SOURCE=mock`).
 *
 * Canonical scenarios:
 *   1. SUCCESS      payments/build-and-deploy-x7k2p   — fan-out/fan-in + result-ref edges + finally
 *   2. FAILURE      ci/go-ci-9fd3m                     — `go-test` fails on intermediate step `test`;
 *                                                         downstream skipped, finally still runs
 *   3. IN PROGRESS  platform/monorepo-release-r4n8q    — 3 parallel branches, progresses in real time
 *
 * Plus a deterministic history (seeded PRNG) to exercise pagination & filters.
 * Plans are plain JSON-serialisable objects; `materialize()` turns them into
 * `tekton.dev/v1` PipelineRun/TaskRun objects at a given instant.
 */
import type { Param, PipelineRun, TaskRun, WorkspaceBinding } from '@/types/tekton';
import { materialize, type ScenarioPlan, type TaskPlan } from './engine';
import * as L from './logTemplates';

/** Anchor: fixtures are relative to app boot so relative timestamps always look fresh. */
const BOOT = Date.now();
const MIN = 60_000;

/* ------------------------------------------------------------------ */
/* Deterministic PRNG                                                  */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(0x7e4702);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
const jitter = (base: number, pct = 0.25) => Math.max(1, Math.round(base * (1 + (rng() * 2 - 1) * pct)));
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('');
const suffix = () => Array.from({ length: 5 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(rng() * 36)]).join('');

/* ------------------------------------------------------------------ */
/* Shared workspace bindings                                           */
/* ------------------------------------------------------------------ */

const sharedVct = (size = '1Gi'): WorkspaceBinding => ({
  name: 'shared-data',
  volumeClaimTemplate: {
    spec: { accessModes: ['ReadWriteOnce'], storageClassName: 'standard-rwo', resources: { requests: { storage: size } } },
  },
});
const gitCreds: WorkspaceBinding = { name: 'git-credentials', secret: { secretName: 'github-deploy-key' } };
const dockerCfg: WorkspaceBinding = { name: 'docker-config', secret: { secretName: 'registry-push-credentials' } };
const goCache: WorkspaceBinding = { name: 'build-cache', persistentVolumeClaim: { claimName: 'go-build-cache' } };
const npmCache: WorkspaceBinding = { name: 'build-cache', persistentVolumeClaim: { claimName: 'npm-cache-rwx' } };

const fetchSource = (url: string, revision: string, dur = 6): TaskPlan => ({
  name: 'fetch-source',
  taskRef: 'git-clone',
  params: [
    { name: 'url', value: '$(params.repo-url)' },
    { name: 'revision', value: '$(params.revision)' },
    { name: 'depth', value: '1' },
  ],
  workspaces: [
    { name: 'output', workspace: 'shared-data' },
    { name: 'ssh-directory', workspace: 'git-credentials' },
  ],
  results: [
    { name: 'commit', description: 'The precise commit SHA fetched', value: revision },
    { name: 'url', description: 'The repository URL', value: url },
  ],
  steps: [{ name: 'clone', image: 'gcr.io/tekton-releases/github.com/tektoncd/pipeline/cmd/git-init:v0.62.1', durationSec: dur, log: L.gitClone(url, revision) }],
});

/* ------------------------------------------------------------------ */
/* Pipeline templates                                                  */
/* ------------------------------------------------------------------ */

interface TemplateOpts {
  url: string;
  revision: string;
  failTask?: string;
  /** Multiplier for durations (history variety). */
  scale?: number;
}

function buildAndDeploy(o: TemplateOpts): Pick<ScenarioPlan, 'tasks' | 'finally' | 'workspaces' | 'pipeline'> {
  const s = o.scale ?? 1;
  const d = (n: number) => Math.max(1, Math.round(n * s));
  const image = `registry.internal/payments/ledger-api:${o.revision.slice(0, 7)}`;
  const digest = `sha256:${o.revision.repeat(2).slice(0, 64)}`;
  const fail = (t: string) => (o.failTask === t ? 1 : 0);
  return {
    pipeline: 'build-and-deploy',
    workspaces: [sharedVct('2Gi'), gitCreds, dockerCfg, goCache],
    tasks: [
      fetchSource(o.url, o.revision, d(6)),
      {
        name: 'unit-tests',
        taskRef: 'golang-test',
        runAfter: ['fetch-source'],
        params: [{ name: 'packages', value: './...' }, { name: 'flags', value: '-race -count=1' }],
        workspaces: [{ name: 'source', workspace: 'shared-data' }, { name: 'cache', workspace: 'build-cache' }],
        steps: [
          { name: 'download-deps', image: 'golang:1.24', durationSec: d(9), log: L.goModDownload() },
          { name: 'test', image: 'golang:1.24', durationSec: d(31), exitCode: fail('unit-tests'), log: fail('unit-tests') ? L.goTestFail('github.com/acme/ledger') : L.goTestPass('github.com/acme/ledger') },
        ],
      },
      {
        name: 'lint',
        taskRef: 'golangci-lint',
        runAfter: ['fetch-source'],
        params: [{ name: 'flags', value: '--timeout=5m' }],
        workspaces: [{ name: 'source', workspace: 'shared-data' }],
        steps: [{ name: 'lint', image: 'golangci/golangci-lint:v1.62', durationSec: d(18), exitCode: fail('lint'), log: L.golangciLint() }],
      },
      {
        name: 'build-image',
        taskRef: 'kaniko',
        runAfter: ['fetch-source'],
        params: [
          { name: 'IMAGE', value: `registry.internal/payments/ledger-api:$(tasks.fetch-source.results.commit)` },
          { name: 'DOCKERFILE', value: './Dockerfile' },
          { name: 'EXTRA_ARGS', value: ['--cache=true', '--snapshot-mode=redo'] },
        ],
        workspaces: [{ name: 'source', workspace: 'shared-data' }, { name: 'dockerconfig', workspace: 'docker-config' }],
        results: [
          { name: 'IMAGE_DIGEST', description: 'Digest of the image just built', value: digest },
          { name: 'IMAGE_URL', description: 'URL of the image just built', value: image },
        ],
        steps: [
          { name: 'build-and-push', image: 'gcr.io/kaniko-project/executor:v1.23.2', durationSec: d(38), exitCode: fail('build-image'), log: L.kanikoBuild(image, digest) },
          { name: 'write-url', image: 'docker.io/library/bash:5.2', durationSec: 1, script: '#!/usr/bin/env bash\necho -n "$(params.IMAGE)" > $(results.IMAGE_URL.path)' },
        ],
      },
      {
        // No runAfter: ordering is implicit through the result reference.
        name: 'security-scan',
        taskRef: 'trivy-scanner',
        params: [{ name: 'IMAGE_PATH', value: '$(tasks.build-image.results.IMAGE_URL)' }],
        steps: [
          { name: 'trivy-scan', image: 'aquasec/trivy:0.57.1', durationSec: d(14), exitCode: fail('security-scan'), log: L.trivyScan(image) },
        ],
      },
      {
        name: 'deploy-staging',
        taskRef: 'kubernetes-actions',
        runAfter: ['unit-tests', 'lint', 'security-scan'],
        params: [
          { name: 'image', value: '$(tasks.build-image.results.IMAGE_URL)@$(tasks.build-image.results.IMAGE_DIGEST)' },
          { name: 'namespace', value: 'payments-staging' },
        ],
        workspaces: [{ name: 'manifest-dir', workspace: 'shared-data', subPath: 'deploy' }],
        steps: [{ name: 'apply', image: 'bitnami/kubectl:1.31', durationSec: d(22), exitCode: fail('deploy-staging'), log: L.kubectlDeploy('payments-staging', 'ledger-api') }],
      },
    ],
    finally: [
      {
        name: 'notify-slack',
        taskRef: 'send-to-webhook-slack',
        params: [
          { name: 'webhook-secret', value: 'slack-webhook' },
          { name: 'message', value: 'build-and-deploy $(context.pipelineRun.name) finished: $(tasks.status)' },
        ],
        steps: [{ name: 'post', image: 'curlimages/curl:8.10.1', durationSec: 2, log: L.notify('#payments-deploys', 'Completed') }],
      },
    ],
  };
}

function goCi(o: TemplateOpts): Pick<ScenarioPlan, 'tasks' | 'finally' | 'workspaces' | 'pipeline'> {
  const s = o.scale ?? 1;
  const d = (n: number) => Math.max(1, Math.round(n * s));
  const failTest = o.failTask === 'go-test';
  return {
    pipeline: 'go-ci',
    workspaces: [sharedVct(), gitCreds, goCache],
    tasks: [
      fetchSource(o.url, o.revision, d(5)),
      {
        name: 'go-test',
        taskRef: 'golang-test',
        runAfter: ['fetch-source'],
        params: [{ name: 'packages', value: './...' }, { name: 'GOFLAGS', value: '-mod=readonly' }],
        workspaces: [{ name: 'source', workspace: 'shared-data' }, { name: 'cache', workspace: 'build-cache' }],
        results: [{ name: 'coverage', description: 'Total statement coverage', value: '83.1%' }],
        steps: [
          { name: 'download-deps', image: 'golang:1.24', durationSec: d(8), log: L.goModDownload() },
          { name: 'vet', image: 'golang:1.24', durationSec: d(6), log: L.goVet() },
          { name: 'test', image: 'golang:1.24', durationSec: d(27), exitCode: failTest ? 1 : 0, log: failTest ? L.goTestFail('github.com/acme/ledger') : L.goTestPass('github.com/acme/ledger') },
          { name: 'coverage-report', image: 'golang:1.24', durationSec: d(3) },
        ],
      },
      {
        name: 'golangci-lint',
        taskRef: 'golangci-lint',
        runAfter: ['fetch-source'],
        workspaces: [{ name: 'source', workspace: 'shared-data' }],
        steps: [{ name: 'lint', image: 'golangci/golangci-lint:v1.62', durationSec: d(21), exitCode: o.failTask === 'golangci-lint' ? 1 : 0, log: L.golangciLint() }],
      },
      {
        name: 'build-binary',
        taskRef: 'golang-build',
        runAfter: ['go-test', 'golangci-lint'],
        workspaces: [{ name: 'source', workspace: 'shared-data' }, { name: 'cache', workspace: 'build-cache' }],
        results: [{ name: 'artifact-path', value: 'dist/app' }],
        steps: [{ name: 'build', image: 'golang:1.24', durationSec: d(16), log: L.buildGoBinary() }],
      },
      {
        name: 'publish-artifact',
        taskRef: 'gcs-upload',
        params: [{ name: 'path', value: '$(tasks.build-binary.results.artifact-path)' }, { name: 'bucket', value: 'gs://acme-ci-artifacts' }],
        workspaces: [{ name: 'source', workspace: 'shared-data' }],
        steps: [{ name: 'upload', image: 'gcr.io/google.com/cloudsdktool/google-cloud-cli:slim', durationSec: d(7) }],
      },
    ],
    finally: [
      {
        name: 'report-status',
        taskRef: 'github-set-status',
        params: [
          { name: 'SHA', value: '$(params.revision)' },
          { name: 'STATE', value: '$(tasks.status)' },
        ],
        steps: [{ name: 'set-status', image: 'registry.access.redhat.com/ubi9/python-311', durationSec: 3, log: L.notify('GitHub commit status', failTest ? 'failure' : 'success') }],
      },
    ],
  };
}

function monorepoRelease(o: TemplateOpts & { release?: boolean }): Pick<ScenarioPlan, 'tasks' | 'finally' | 'workspaces' | 'pipeline'> {
  const s = o.scale ?? 1;
  const d = (n: number) => Math.max(1, Math.round(n * s));
  const branch = (app: 'frontend' | 'backend' | 'worker', build: number, test: number): TaskPlan[] => [
    {
      name: `build-${app}`,
      taskRef: app === 'frontend' ? 'npm-build' : 'golang-build',
      runAfter: ['fetch-source'],
      params: [{ name: 'workspace-path', value: `apps/${app}` }],
      workspaces: [{ name: 'source', workspace: 'shared-data' }, { name: 'cache', workspace: 'build-cache' }],
      results: [{ name: 'artifact-digest', value: `sha256:${hex(64)}` }],
      steps:
        app === 'frontend'
          ? [
              { name: 'install', image: 'node:22-alpine', durationSec: d(build * 0.4), log: L.npmLint().slice(0, 2) },
              { name: 'build', image: 'node:22-alpine', durationSec: d(build * 0.6), exitCode: o.failTask === `build-${app}` ? 1 : 0, log: L.npmBuild(app) },
            ]
          : [
              { name: 'download-deps', image: 'golang:1.24', durationSec: d(build * 0.3), log: L.goModDownload() },
              { name: 'build', image: 'golang:1.24', durationSec: d(build * 0.7), exitCode: o.failTask === `build-${app}` ? 1 : 0, log: L.buildGoBinary() },
            ],
    },
    {
      name: `test-${app}`,
      taskRef: app === 'frontend' ? 'npm-test' : 'golang-test',
      runAfter: [`build-${app}`],
      params: [{ name: 'workspace-path', value: `apps/${app}` }],
      workspaces: [{ name: 'source', workspace: 'shared-data' }],
      steps: [
        {
          name: 'test',
          image: app === 'frontend' ? 'node:22-alpine' : 'golang:1.24',
          durationSec: d(test),
          exitCode: o.failTask === `test-${app}` ? 1 : 0,
          log: app === 'frontend' ? L.npmTest(app) : o.failTask === `test-${app}` ? L.goTestFail(`github.com/acme/mono/${app}`) : L.goTestPass(`github.com/acme/mono/${app}`),
        },
      ],
    },
  ];
  return {
    pipeline: 'monorepo-release',
    workspaces: [sharedVct('5Gi'), gitCreds, npmCache, dockerCfg],
    tasks: [
      fetchSource(o.url, o.revision, d(7)),
      ...branch('frontend', 48, 24),
      ...branch('backend', 36, 30),
      ...branch('worker', 22, 18),
      {
        name: 'integration-tests',
        taskRef: 'playwright-e2e',
        runAfter: ['test-frontend', 'test-backend', 'test-worker'],
        workspaces: [{ name: 'source', workspace: 'shared-data' }],
        steps: [
          { name: 'compose-up', image: 'docker:27-dind', durationSec: d(9) },
          { name: 'e2e', image: 'mcr.microsoft.com/playwright:v1.49.0-noble', durationSec: d(42), exitCode: o.failTask === 'integration-tests' ? 1 : 0, log: L.integrationTests() },
        ],
      },
      {
        name: 'publish-release',
        taskRef: 'goreleaser',
        runAfter: ['integration-tests'],
        when: [{ input: '$(params.branch)', operator: 'in', values: ['main'] }],
        whenSkipped: o.release === false,
        params: [{ name: 'version', value: '$(params.version)' }],
        workspaces: [{ name: 'source', workspace: 'shared-data' }, { name: 'dockerconfig', workspace: 'docker-config' }],
        results: [{ name: 'release-url', value: 'https://github.com/acme/mono/releases/tag/v4.12.0' }],
        steps: [{ name: 'release', image: 'goreleaser/goreleaser:v2.4.8', durationSec: d(16), log: L.publishRelease('v4.12.0') }],
      },
    ],
    finally: [
      {
        name: 'cleanup-workspace',
        taskRef: 'cleanup',
        workspaces: [{ name: 'source', workspace: 'shared-data' }],
        steps: [{ name: 'clean', image: 'docker.io/library/busybox:1.37', durationSec: 2, log: L.cleanup() }],
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Scenario assembly                                                   */
/* ------------------------------------------------------------------ */

const REPOS = {
  ledger: 'https://github.com/acme/ledger',
  mono: 'https://github.com/acme/mono',
} as const;

const AUTHORS = ['agustin', 'mfernandez', 'jdoe', 'lchen', 'sofia-r', 'dependabot[bot]', 'renovate[bot]'] as const;
const MESSAGES = [
  'fix(ledger): make settlement retries idempotent',
  'feat(api): add cursor pagination to /v2/transactions',
  'chore(deps): bump google.golang.org/grpc to v1.71.0',
  'refactor(store): extract outbox publisher',
  'perf(ledger): batch balance snapshots',
  'ci: pin trivy to 0.57.1',
  'feat(frontend): new run timeline view',
  'fix(worker): handle SIGTERM gracefully during drain',
  'docs: document RBAC requirements',
  'feat(backend): tenant-scoped rate limiting',
] as const;

function pacAnnotations(o: { sha: string; message: string; author: string; branch: string; repo: string; event?: string }) {
  return {
    'pipelinesascode.tekton.dev/sha': o.sha,
    'pipelinesascode.tekton.dev/sha-title': o.message,
    'pipelinesascode.tekton.dev/sender': o.author,
    'pipelinesascode.tekton.dev/branch': `refs/heads/${o.branch}`,
    'pipelinesascode.tekton.dev/repo-url': o.repo,
    'pipelinesascode.tekton.dev/event-type': o.event ?? 'push',
  };
}

function runParams(repo: string, sha: string, branch: string, extra: Param[] = []): Param[] {
  return [
    { name: 'repo-url', value: repo },
    { name: 'revision', value: sha },
    { name: 'branch', value: branch },
    ...extra,
  ];
}

const canonical: ScenarioPlan[] = (() => {
  const s1 = 'c0ffee5d1a2b3c4d5e6f708192a3b4c5d6e7f809';
  const s2 = '9fd3ab47e21c08d55b6f1a2e3c4d5e6f7a8b9c0d';
  const s3 = '4e8a1f0b9c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f';
  return [
    {
      name: 'build-and-deploy-x7k2p',
      namespace: 'payments',
      startEpoch: BOOT - 47 * MIN,
      serviceAccountName: 'pipeline-deployer',
      params: runParams(REPOS.ledger, s1, 'main', [{ name: 'environment', value: 'staging' }]),
      annotations: pacAnnotations({ sha: s1, message: MESSAGES[1], author: 'agustin', branch: 'main', repo: REPOS.ledger }),
      labels: { 'pipelinesascode.tekton.dev/repository': 'ledger' },
      ...buildAndDeploy({ url: REPOS.ledger, revision: s1 }),
    },
    {
      name: 'go-ci-9fd3m',
      namespace: 'ci',
      startEpoch: BOOT - 12 * MIN,
      params: runParams(REPOS.ledger, s2, 'fix/settlement-retry'),
      annotations: pacAnnotations({ sha: s2, message: MESSAGES[0], author: 'mfernandez', branch: 'fix/settlement-retry', repo: REPOS.ledger, event: 'pull_request' }),
      labels: { 'pipelinesascode.tekton.dev/repository': 'ledger' },
      ...goCi({ url: REPOS.ledger, revision: s2, failTask: 'go-test' }),
    },
    {
      name: 'monorepo-release-r4n8q',
      namespace: 'platform',
      startEpoch: BOOT - 22_000,
      params: runParams(REPOS.mono, s3, 'main', [{ name: 'version', value: 'v4.12.0' }]),
      annotations: pacAnnotations({ sha: s3, message: MESSAGES[6], author: 'lchen', branch: 'main', repo: REPOS.mono }),
      labels: { 'pipelinesascode.tekton.dev/repository': 'mono' },
      ...monorepoRelease({ url: REPOS.mono, revision: s3, release: true }),
    },
  ];
})();

const history: ScenarioPlan[] = (() => {
  const out: ScenarioPlan[] = [];
  const outcomes = ['ok', 'ok', 'ok', 'ok', 'fail', 'ok', 'cancel', 'ok', 'fail', 'ok'] as const;
  for (let i = 0; i < 26; i++) {
    const kind = i % 3;
    const sha = hex(40);
    const author = pick(AUTHORS);
    const message = pick(MESSAGES);
    const startEpoch = BOOT - (70 + i * jitter(190, 0.6)) * MIN;
    const outcome = pick(outcomes);
    const scale = 0.7 + rng() * 0.8;

    if (kind === 0) {
      const branch = pick(['main', 'main', 'release/2026.10']);
      const failTask = outcome === 'fail' ? pick(['unit-tests', 'security-scan', 'deploy-staging']) : undefined;
      const t = buildAndDeploy({ url: REPOS.ledger, revision: sha, failTask, scale });
      out.push({
        name: `build-and-deploy-${suffix()}`,
        namespace: 'payments',
        startEpoch,
        serviceAccountName: 'pipeline-deployer',
        params: runParams(REPOS.ledger, sha, branch, [{ name: 'environment', value: 'staging' }]),
        annotations: pacAnnotations({ sha, message, author, branch, repo: REPOS.ledger }),
        ...(outcome === 'cancel' ? { cancelAtSec: 30 } : {}),
        ...t,
      });
    } else if (kind === 1) {
      const branch = pick(['main', 'feat/pagination', 'chore/deps', 'fix/settlement-retry']);
      const t = goCi({ url: REPOS.ledger, revision: sha, failTask: outcome === 'fail' ? pick(['go-test', 'golangci-lint']) : undefined, scale });
      out.push({
        name: `go-ci-${suffix()}`,
        namespace: 'ci',
        startEpoch,
        params: runParams(REPOS.ledger, sha, branch),
        annotations: pacAnnotations({ sha, message, author, branch, repo: REPOS.ledger, event: branch === 'main' ? 'push' : 'pull_request' }),
        ...(outcome === 'cancel' ? { cancelAtSec: 18 } : {}),
        ...t,
      });
    } else {
      const branch = pick(['main', 'feat/timeline', 'main']);
      const failTask = outcome === 'fail' ? pick(['test-backend', 'integration-tests', 'build-frontend']) : undefined;
      const t = monorepoRelease({ url: REPOS.mono, revision: sha, failTask, scale, release: branch === 'main' });
      out.push({
        name: `monorepo-release-${suffix()}`,
        namespace: 'platform',
        startEpoch,
        params: runParams(REPOS.mono, sha, branch, [{ name: 'version', value: `v4.${11 - Math.floor(i / 3)}.0` }]),
        annotations: pacAnnotations({ sha, message, author, branch, repo: REPOS.mono }),
        ...(outcome === 'cancel' ? { cancelAtSec: 55 } : {}),
        ...t,
      });
    }
  }
  // A queued run (spec.status: PipelineRunPending) — not started, spec not yet resolved.
  const sha = hex(40);
  out.push({
    name: 'go-ci-queued-p2w9z',
    namespace: 'ci',
    startEpoch: BOOT - 40_000,
    pending: true,
    params: runParams(REPOS.ledger, sha, 'chore/deps'),
    annotations: pacAnnotations({ sha, message: MESSAGES[2], author: 'renovate[bot]', branch: 'chore/deps', repo: REPOS.ledger, event: 'pull_request' }),
    ...goCi({ url: REPOS.ledger, revision: sha }),
  });
  return out;
})();

export const mockScenarios: readonly ScenarioPlan[] = [...canonical, ...history];

/* ------------------------------------------------------------------ */
/* Query helpers used by the mock data source                          */
/* ------------------------------------------------------------------ */

export function snapshotAll(now: number = Date.now()): PipelineRun[] {
  return mockScenarios.map((p) => materialize(p, now).pipelineRun);
}

function find(ns: string, name: string) {
  return mockScenarios.find((p) => p.namespace === ns && p.name === name);
}

export function snapshotPipelineRun(ns: string, name: string, now: number = Date.now()): PipelineRun | undefined {
  const p = find(ns, name);
  return p ? materialize(p, now).pipelineRun : undefined;
}

export function snapshotTaskRuns(ns: string, pipelineRun: string, now: number = Date.now()): TaskRun[] {
  const p = find(ns, pipelineRun);
  return p ? materialize(p, now).taskRuns : [];
}

export function snapshotLog(ns: string, podName: string, container: string, now: number = Date.now()): string | undefined {
  // Pod name convention: `<pipelineRun>-<pipelineTask>-pod`.
  const p = mockScenarios.find((s) => s.namespace === ns && podName.startsWith(`${s.name}-`));
  return p ? materialize(p, now).getLog(podName, container) : undefined;
}

/** Static JSON fixture: canonical scenarios frozen at boot (handy for tests/storybook). */
export const mockPipelineRuns: readonly PipelineRun[] = canonical.map((p) => materialize(p, BOOT).pipelineRun);
export const mockTaskRuns: Readonly<Record<string, TaskRun[]>> = Object.fromEntries(
  canonical.map((p) => [`${p.namespace}/${p.name}`, materialize(p, BOOT).taskRuns]),
);
