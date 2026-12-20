import type { KubeList, PipelineRun, TaskRun, WatchEvent } from '@/types/tekton';
import { TektonLabels } from '@/types/tekton';
import { appConfig, getConfiguredNamespaces } from './config';
import { ApiError, type ResourceChange, type TektonDataSource } from './types';

const DNS1123_LABEL = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;
const DNS1123_SUBDOMAIN = /^(?=.{1,253}$)[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

function assertLabel(kind: string, v: string): string {
  if (!DNS1123_LABEL.test(v)) throw new ValidationError(`Invalid ${kind}.`);
  return v;
}

function assertName(kind: string, v: string): string {
  if (!DNS1123_SUBDOMAIN.test(v)) throw new ValidationError(`Invalid ${kind}.`);
  return v;
}

const TEKTON = '/apis/tekton.dev/v1';

/**
 * Kubernetes REST client targeting a same-origin proxy (`kubectl proxy`, an
 * authenticating reverse proxy, or a BFF). The browser never holds cluster credentials.
 *
 * TODO(security): in production, front this with an HTTPS BFF/OAuth2-proxy that injects
 * the user's identity (OIDC) and enforces read-only RBAC (get/list/watch on
 * pipelineruns, taskruns, pods/log). `kubectl proxy` is for local development only.
 */
export function createKubeDataSource(base: string = appConfig.apiBase): TektonDataSource {
  async function request<T>(path: string, signal?: AbortSignal, accept = 'application/json'): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method: 'GET',
        headers: { Accept: accept },
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      throw new ApiError(0, 'network error');
    }
    if (!res.ok) throw new ApiError(res.status, res.statusText);
    return (accept === 'application/json' ? res.json() : res.text()) as Promise<T>;
  }

  async function listAcross<T>(resource: string, query: string, ns: string | undefined, signal?: AbortSignal): Promise<T[]> {
    const q = query ? `?${query}` : '';
    const namespaces = getConfiguredNamespaces();
    if (ns) {
      const list = await request<KubeList<T>>(`${TEKTON}/namespaces/${assertLabel('namespace', ns)}/${resource}${q}`, signal);
      return list.items;
    }
    if (namespaces.length) {
      const lists = await Promise.all(
        namespaces.map((n) => request<KubeList<T>>(`${TEKTON}/namespaces/${n}/${resource}${q}`, signal)),
      );
      return lists.flatMap((l) => l.items);
    }
    // TODO(perf): use `limit` + `continue` for server-side pagination on large clusters.
    const list = await request<KubeList<T>>(`${TEKTON}/${resource}${q}`, signal);
    return list.items;
  }

  return {
    kind: 'kube',
    listPipelineRuns: ({ namespace }, signal) => listAcross<PipelineRun>('pipelineruns', '', namespace, signal),

    getPipelineRun: (ns, name, signal) =>
      request<PipelineRun>(
        `${TEKTON}/namespaces/${assertLabel('namespace', ns)}/pipelineruns/${encodeURIComponent(assertName('name', name))}`,
        signal,
      ),

    listTaskRuns: async (ns, pr, signal) => {
      const selector = encodeURIComponent(`${TektonLabels.pipelineRun}=${assertName('pipelineRun', pr)}`);
      const list = await request<KubeList<TaskRun>>(
        `${TEKTON}/namespaces/${assertLabel('namespace', ns)}/taskruns?labelSelector=${selector}`,
        signal,
      );
      return list.items;
    },

    getStepLog: ({ namespace, podName, container }, signal) =>
      request<string>(
        `/api/v1/namespaces/${assertLabel('namespace', namespace)}/pods/${encodeURIComponent(
          assertName('pod', podName),
        )}/log?container=${encodeURIComponent(assertLabel('container', container))}&limitBytes=5242880`,
        signal,
        '*/*',
      ),

    cancelPipelineRun: async (ns, name) => {
      const path = `${TEKTON}/namespaces/${assertLabel('namespace', ns)}/pipelineruns/${encodeURIComponent(assertName('name', name))}`;
      const patch = [{ op: 'replace', path: '/spec/status', value: 'Cancelled' }];
      let res: Response;
      try {
        res = await fetch(`${base}${path}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json-patch+json',
            Accept: 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify(patch),
        });
      } catch {
        throw new ApiError(0, 'network error');
      }
      if (!res.ok) throw new ApiError(res.status, res.statusText);
      return res.json() as Promise<PipelineRun>;
    },

    rerunPipelineRun: async (ns, originalRun) => {
      const path = `${TEKTON}/namespaces/${assertLabel('namespace', ns)}/pipelineruns`;
      const baseName = originalRun.metadata.name.replace(/-r-[a-z0-9]+$/, '').replace(/-[a-z0-9]{5}$/, '');
      const generateName = `${baseName}-r-`;

      // Sanitizar metadata para un nuevo run limpio
      const newPr: Partial<PipelineRun> = {
        apiVersion: originalRun.apiVersion,
        kind: 'PipelineRun',
        metadata: {
          name: '',
          generateName,
          namespace: ns,
          labels: {
            ...(originalRun.metadata.labels ?? {}),
            'tekton.dev/rerunOf': originalRun.metadata.name,
          },
          annotations: {
            ...(originalRun.metadata.annotations ?? {}),
          },
        },
        spec: {
          ...originalRun.spec,
          status: undefined, // eliminar status Cancelled previo
        },
      };

      let res: Response;
      try {
        res = await fetch(`${base}${path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify(newPr),
        });
      } catch {
        throw new ApiError(0, 'network error');
      }
      if (!res.ok) throw new ApiError(res.status, res.statusText);
      return res.json() as Promise<PipelineRun>;
    },

    subscribe: (onChange, onError) => {
      const ctrl = new AbortController();
      const namespaces = getConfiguredNamespaces();
      const scopes = namespaces.length ? namespaces.map((n) => `/namespaces/${n}`) : [''];
      for (const scope of scopes) {
        for (const resource of ['pipelineruns', 'taskruns'] as const) {
          void watchLoop(`${base}${TEKTON}${scope}/${resource}?watch=1&allowWatchBookmarks=true`, ctrl.signal, (ev) => {
            if (ev.type === 'BOOKMARK') return;
            if (ev.type === 'ERROR') return onError(new ApiError(410, 'watch expired'));
            onChange({ resource, namespace: (ev.object as PipelineRun).metadata?.namespace } satisfies ResourceChange);
          }, onError);
        }
      }
      return () => ctrl.abort();
    },
  };
}

/** Streams newline-delimited watch events with exponential backoff reconnects. */
async function watchLoop(
  url: string,
  signal: AbortSignal,
  onEvent: (ev: WatchEvent<unknown>) => void,
  onError: (err: unknown) => void,
): Promise<void> {
  let backoff = 1_000;
  while (!signal.aborted) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal });
      if (!res.ok || !res.body) throw new ApiError(res.status, res.statusText);
      backoff = 1_000;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            onEvent(JSON.parse(line) as WatchEvent<unknown>);
          } catch {
            /* ignore malformed frame */
          }
        }
      }
    } catch (e) {
      if (signal.aborted) return;
      onError(e);
    }
    await new Promise((r) => setTimeout(r, backoff));
    backoff = Math.min(backoff * 2, 30_000);
  }
}
