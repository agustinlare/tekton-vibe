import type { DataSourceKind, LiveMode } from './types';

function oneOf<T extends string>(raw: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(raw as T) ? (raw as T) : fallback;
}

/** Only same-origin, path-absolute bases are accepted (no credentials to third-party hosts). */
function sanitizeBase(raw: string | undefined): string {
  const v = (raw ?? '/k8s').trim();
  if (!/^\/[A-Za-z0-9/_-]*$/.test(v) || v.startsWith('//')) {
    throw new Error('VITE_TEKTON_API_BASE must be a same-origin absolute path, e.g. "/k8s"');
  }
  return v.replace(/\/+$/, '');
}

const DNS1123_LABEL = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

function parseNamespaces(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => DNS1123_LABEL.test(s));
}

export interface GitParamFallbacks {
  sha: readonly string[];
  message: readonly string[];
  author: readonly string[];
  branch: readonly string[];
  repoUrl: readonly string[];
  repoName: readonly string[];
}

export const DEFAULT_GIT_PARAM_FALLBACKS: GitParamFallbacks = {
  sha: ['revision', 'git-revision', 'commit-sha', 'git-sha', 'gitrevision'],
  message: ['commit-message', 'git-commit-message'],
  author: ['git-author', 'author', 'sender'],
  branch: ['branch', 'git-branch', 'git-ref'],
  repoUrl: ['repo-url', 'git-url', 'gitrepositoryurl'],
  repoName: ['repo-name', 'repository-name'],
};

let gitParamFallbacks: GitParamFallbacks = DEFAULT_GIT_PARAM_FALLBACKS;
let configuredNamespaces: readonly string[] = parseNamespaces(import.meta.env.VITE_TEKTON_NAMESPACES);

export function getGitParamFallbacks(): GitParamFallbacks {
  return gitParamFallbacks;
}

export function getConfiguredNamespaces(): readonly string[] {
  return configuredNamespaces;
}

function parseParamList(raw: unknown, fallback: readonly string[]): readonly string[] {
  if (!Array.isArray(raw)) return fallback;
  const list = raw
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 32);
  return list.length > 0 ? list : fallback;
}

/** Loads optional runtime overrides from `/config/config.json` (mounted via ConfigMap). */
export async function loadRuntimeConfig(): Promise<void> {
  try {
    const res = await fetch('/config/config.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object') return;
    const root = data as { gitParams?: unknown; namespaces?: unknown };
    if (Array.isArray(root.namespaces)) {
      const valid = root.namespaces
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter((v) => DNS1123_LABEL.test(v))
        .slice(0, 64);
      if (valid.length > 0) configuredNamespaces = valid;
    }
    const gp = root.gitParams;
    if (!gp || typeof gp !== 'object') return;
    const rec = gp as Record<string, unknown>;
    gitParamFallbacks = {
      sha: parseParamList(rec.sha, DEFAULT_GIT_PARAM_FALLBACKS.sha),
      message: parseParamList(rec.message, DEFAULT_GIT_PARAM_FALLBACKS.message),
      author: parseParamList(rec.author, DEFAULT_GIT_PARAM_FALLBACKS.author),
      branch: parseParamList(rec.branch, DEFAULT_GIT_PARAM_FALLBACKS.branch),
      repoUrl: parseParamList(rec.repoUrl, DEFAULT_GIT_PARAM_FALLBACKS.repoUrl),
      repoName: parseParamList(rec.repoName, DEFAULT_GIT_PARAM_FALLBACKS.repoName),
    };
  } catch {
    // Missing or malformed config.json falls back to defaults.
  }
}

export const appConfig = {
  defaultDataSource: oneOf<DataSourceKind>(import.meta.env.VITE_TEKTON_DATA_SOURCE, ['mock', 'kube'], 'mock'),
  apiBase: sanitizeBase(import.meta.env.VITE_TEKTON_API_BASE),
  namespaces: parseNamespaces(import.meta.env.VITE_TEKTON_NAMESPACES),
  liveMode: oneOf<LiveMode>(import.meta.env.VITE_TEKTON_LIVE_MODE, ['polling', 'watch'], 'polling'),
  polling: {
    activeMs: 3_000,
    idleMs: 30_000,
    logsMs: 2_000,
  },
} as const;
