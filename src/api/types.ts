import type { PipelineRun, TaskRun } from '@/types/tekton';

export type DataSourceKind = 'mock' | 'kube';
export type LiveMode = 'polling' | 'watch';

export interface ListPipelineRunsParams {
  namespace?: string;
}

export interface StepLogRef {
  namespace: string;
  podName: string;
  container: string;
}

export type ResourceChange = { resource: 'pipelineruns' | 'taskruns'; namespace?: string };

/**
 * Transport-agnostic contract consumed by the hooks. Implementations: in-memory mock
 * simulator, Kubernetes REST (kubectl proxy / BFF). A WebSocket/SSE BFF only needs to
 * implement this interface.
 */
export interface TektonDataSource {
  readonly kind: DataSourceKind;
  listPipelineRuns(params: ListPipelineRunsParams, signal?: AbortSignal): Promise<PipelineRun[]>;
  getPipelineRun(namespace: string, name: string, signal?: AbortSignal): Promise<PipelineRun>;
  listTaskRuns(namespace: string, pipelineRunName: string, signal?: AbortSignal): Promise<TaskRun[]>;
  getStepLog(ref: StepLogRef, signal?: AbortSignal): Promise<string>;
  cancelPipelineRun(namespace: string, name: string): Promise<PipelineRun>;
  rerunPipelineRun(namespace: string, originalRun: PipelineRun): Promise<PipelineRun>;
  /**
   * Optional push channel (K8s watch, SSE, WebSocket). Invokes `onChange` whenever
   * resources change so the query cache can be invalidated. Returns an unsubscribe fn.
   */
  subscribe?(onChange: (change: ResourceChange) => void, onError: (err: unknown) => void): () => void;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Generic, user-safe message (details stay out of the UI). */
export function userFacingError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) return 'Not authorized to read this resource.';
    if (err.status === 404) return 'Resource not found (it may have been pruned).';
    if (err.status === 0) return 'Cannot reach the Kubernetes API proxy.';
    return `Request failed (HTTP ${err.status}).`;
  }
  if (err instanceof Error && err.name === 'ValidationError') return err.message;
  return 'Unexpected error while loading data.';
}
