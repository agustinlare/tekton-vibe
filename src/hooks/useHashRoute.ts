import { useCallback, useSyncExternalStore } from 'react';

export type Route =
  | { name: 'dashboard' }
  | { name: 'pipelinerun'; namespace: string; pipelineRun: string; task?: string; step?: string };

const SEG = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;

export function parseHash(hash: string): Route {
  const [path = '', qs = ''] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'namespaces' && parts[2] === 'pipelineruns' && parts[1] && parts[3]) {
    const [, namespace, , pipelineRun] = parts as [string, string, string, string];
    if (SEG.test(namespace) && SEG.test(pipelineRun)) {
      const q = new URLSearchParams(qs);
      const task = q.get('task') ?? undefined;
      const step = q.get('step') ?? undefined;
      return {
        name: 'pipelinerun',
        namespace,
        pipelineRun,
        task: task && SEG.test(task) ? task : undefined,
        step: step && SEG.test(step) ? step : undefined,
      };
    }
  }
  return { name: 'dashboard' };
}

export function routeHref(r: Route): string {
  if (r.name === 'dashboard') return '#/';
  const q = new URLSearchParams();
  if (r.task) q.set('task', r.task);
  if (r.step) q.set('step', r.step);
  const s = q.toString();
  return `#/namespaces/${encodeURIComponent(r.namespace)}/pipelineruns/${encodeURIComponent(r.pipelineRun)}${s ? `?${s}` : ''}`;
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

/** Minimal hash router: deep-linkable, zero dependencies, works on any static host. */
export function useHashRoute(): [Route, (r: Route, opts?: { replace?: boolean }) => void] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  const navigate = useCallback((r: Route, opts?: { replace?: boolean }) => {
    const href = routeHref(r);
    if (opts?.replace) {
      history.replaceState(null, '', href);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      window.location.hash = href;
    }
  }, []);
  return [parseHash(hash), navigate];
}
