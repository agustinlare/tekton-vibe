import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDataSource } from '@/api/DataSourceProvider';
import { appConfig } from '@/api/config';
import { getPipelineRunStatus, getStepStatus, getTaskRunStatus, isActive } from '@/lib/tekton';
import type { PipelineRun, StepState, TaskRun } from '@/types/tekton';

/** Adaptive polling: fast while anything is in flight, slow when idle, off when push is live. */
function interval(pushActive: boolean, active: boolean): number | false {
  if (pushActive) return false;
  return active ? appConfig.polling.activeMs : appConfig.polling.idleMs;
}

export function usePipelineRuns(namespace?: string) {
  const { source, kind, pushActive } = useDataSource();
  return useQuery({
    queryKey: [kind, 'pipelineruns', 'list', namespace ?? '*'],
    queryFn: ({ signal }) => source.listPipelineRuns({ namespace }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      interval(pushActive, (q.state.data ?? []).some((pr) => isActive(getPipelineRunStatus(pr)))),
  });
}

export function usePipelineRun(namespace: string, name: string) {
  const { source, kind, pushActive } = useDataSource();
  return useQuery({
    queryKey: [kind, 'pipelineruns', 'detail', namespace, name],
    queryFn: ({ signal }) => source.getPipelineRun(namespace, name, signal),
    refetchInterval: (q) => interval(pushActive, !q.state.data || isActive(getPipelineRunStatus(q.state.data))),
  });
}

export function useTaskRuns(namespace: string, pipelineRun: PipelineRun | undefined) {
  const { source, kind, pushActive } = useDataSource();
  const name = pipelineRun?.metadata.name ?? '';
  const prActive = pipelineRun ? isActive(getPipelineRunStatus(pipelineRun)) : false;
  return useQuery({
    queryKey: [kind, 'taskruns', namespace, name],
    queryFn: ({ signal }) => source.listTaskRuns(namespace, name, signal),
    enabled: !!pipelineRun,
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      interval(pushActive, prActive || (q.state.data ?? []).some((tr) => isActive(getTaskRunStatus(tr)))),
  });
}

export function useStepLog(taskRun: TaskRun | undefined, step: StepState | undefined) {
  const { source, kind, pushActive } = useDataSource();
  const namespace = taskRun?.metadata.namespace ?? '';
  const podName = taskRun?.status?.podName ?? '';
  const container = step?.container ?? (step ? `step-${step.name}` : '');
  const status = step ? getStepStatus(step) : 'Pending';
  const streaming = status === 'Running';
  return useQuery({
    queryKey: [kind, 'logs', namespace, podName, container],
    queryFn: ({ signal }) => source.getStepLog({ namespace, podName, container }, signal),
    enabled: !!podName && !!container && status !== 'Pending' && status !== 'Skipped',
    placeholderData: keepPreviousData,
    // Completed logs are immutable: cache them for the session.
    staleTime: streaming ? 0 : Number.POSITIVE_INFINITY,
    refetchInterval: streaming && !pushActive ? appConfig.polling.logsMs : false,
    retry: (count, err) => count < 2 && !(err instanceof Error && err.name === 'ValidationError'),
  });
}

export function useCancelPipelineRun() {
  const { source, kind } = useDataSource();
  return {
    cancel: (namespace: string, name: string) => source.cancelPipelineRun(namespace, name),
    kind,
  };
}

export function useRerunPipelineRun() {
  const { source, kind } = useDataSource();
  return {
    rerun: (namespace: string, originalRun: PipelineRun) => source.rerunPipelineRun(namespace, originalRun),
    kind,
  };
}
