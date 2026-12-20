import { snapshotAll, snapshotLog, snapshotPipelineRun, snapshotTaskRuns } from '@/mocks/mockPipelineRuns';
import { ApiError, type TektonDataSource } from './types';

/** Simulated network latency so loading states are exercised. */
function delay<T>(value: () => T, signal?: AbortSignal, ms = 120 + Math.random() * 180): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      try {
        resolve(value());
      } catch (e) {
        reject(e);
      }
    }, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

export function createMockDataSource(): TektonDataSource {
  return {
    kind: 'mock',
    listPipelineRuns: ({ namespace }, signal) =>
      delay(() => snapshotAll().filter((pr) => !namespace || pr.metadata.namespace === namespace), signal),
    getPipelineRun: (ns, name, signal) =>
      delay(() => {
        const pr = snapshotPipelineRun(ns, name);
        if (!pr) throw new ApiError(404, 'not found');
        return pr;
      }, signal),
    listTaskRuns: (ns, pr, signal) => delay(() => snapshotTaskRuns(ns, pr), signal),
    getStepLog: ({ namespace, podName, container }, signal) =>
      delay(
        () => {
          const log = snapshotLog(namespace, podName, container);
          if (log === undefined) throw new ApiError(404, 'log not found');
          return log;
        },
        signal,
        60,
      ),
    cancelPipelineRun: (namespace, name) =>
      delay(() => {
        const pr = snapshotPipelineRun(namespace, name);
        if (!pr) throw new ApiError(404, 'not found');
        pr.spec.status = 'Cancelled';
        return pr;
      }),
    rerunPipelineRun: (_namespace, originalRun) =>
      delay(() => {
        return originalRun;
      }),
    // Emulates a watch stream: the simulator mutates state continuously.
    subscribe: (onChange) => {
      const id = setInterval(() => {
        onChange({ resource: 'pipelineruns' });
        onChange({ resource: 'taskruns' });
      }, 2_000);
      return () => clearInterval(id);
    },
  };
}
