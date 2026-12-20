import type {
  Condition,
  Param,
  ParamValue,
  PipelineRun,
  PipelineSpec,
  StepState,
  TaskRun,
} from '@/types/tekton';
import { TektonLabels } from '@/types/tekton';
import { getGitParamFallbacks } from '@/api/config';

/** Normalised UI status derived from the `Succeeded` condition. */
export type RunStatus = 'Succeeded' | 'Failed' | 'Running' | 'Pending' | 'Cancelled' | 'Skipped';

export const RUN_STATUSES: readonly RunStatus[] = [
  'Succeeded',
  'Failed',
  'Running',
  'Pending',
  'Cancelled',
  'Skipped',
];

const CANCELLED_REASONS = new Set([
  'Cancelled',
  'PipelineRunCancelled',
  'TaskRunCancelled',
  'CancelledRunFinally',
  'StoppedRunFinally',
]);

const PENDING_REASONS = new Set(['Pending', 'PipelineRunPending', 'ResolvingPipelineRef', 'ResolvingTaskRef']);

export function getSucceededCondition(conditions: Condition[] | undefined): Condition | undefined {
  return conditions?.find((c) => c.type === 'Succeeded');
}

export function statusFromCondition(cond: Condition | undefined): RunStatus {
  if (!cond) return 'Pending';
  switch (cond.status) {
    case 'True':
      return 'Succeeded';
    case 'False':
      return cond.reason && CANCELLED_REASONS.has(cond.reason) ? 'Cancelled' : 'Failed';
    default:
      return cond.reason && PENDING_REASONS.has(cond.reason) ? 'Pending' : 'Running';
  }
}

export function getPipelineRunStatus(pr: PipelineRun): RunStatus {
  if (pr.spec.status === 'PipelineRunPending' && !pr.status?.startTime) return 'Pending';
  return statusFromCondition(getSucceededCondition(pr.status?.conditions));
}

export function getTaskRunStatus(tr: TaskRun | undefined): RunStatus {
  if (!tr) return 'Pending';
  return statusFromCondition(getSucceededCondition(tr.status?.conditions));
}

export function getStepStatus(step: StepState): RunStatus {
  if (step.terminationReason === 'Skipped') return 'Skipped';
  if (step.terminated) {
    const reason = step.terminationReason ?? step.terminated.reason;
    if (reason === 'TaskRunCancelled') return 'Cancelled';
    return step.terminated.exitCode === 0 ? 'Succeeded' : 'Failed';
  }
  if (step.running) return 'Running';
  return 'Pending';
}

export function stepTimes(step: StepState): { start?: string; end?: string } {
  if (step.terminated) return { start: step.terminated.startedAt, end: step.terminated.finishedAt };
  if (step.running) return { start: step.running.startedAt };
  return {};
}

export function isActive(status: RunStatus): boolean {
  return status === 'Running' || status === 'Pending';
}

/** Resolved spec: `status.pipelineSpec` is authoritative (covers pipelineRef + remote resolution). */
export function getPipelineSpec(pr: PipelineRun): PipelineSpec | undefined {
  return pr.status?.pipelineSpec ?? pr.spec.pipelineSpec;
}

export function getPipelineName(pr: PipelineRun): string {
  return (
    pr.metadata.labels?.[TektonLabels.pipeline] ??
    pr.spec.pipelineRef?.name ??
    pr.spec.pipelineSpec?.displayName ??
    '(inline)'
  );
}

export function paramValueToString(v: ParamValue | undefined): string {
  if (v === undefined) return '';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

function findParam(params: Param[] | undefined, names: readonly string[]): string | undefined {
  if (!params) return undefined;
  for (const n of names) {
    const p = params.find((x) => x.name === n);
    if (p && typeof p.value === 'string' && p.value) return p.value;
  }
  return undefined;
}

export interface GitMetadata {
  sha?: string;
  message?: string;
  author?: string;
  branch?: string;
  repoUrl?: string;
  repoName?: string;
  eventType?: string;
}

/**
 * Best-effort SCM metadata from Pipelines-as-Code annotations, Triggers labels,
 * or custom params. All values are rendered as plain text (React-escaped).
 */
export function getGitMetadata(pr: PipelineRun): GitMetadata {
  const a = pr.metadata.annotations ?? {};
  const l = pr.metadata.labels ?? {};
  const params = pr.spec.params;
  const gp = getGitParamFallbacks();
  return {
    sha:
      a['pipelinesascode.tekton.dev/sha'] ??
      l['pipelinesascode.tekton.dev/sha'] ??
      findParam(params, gp.sha),
    message:
      a['pipelinesascode.tekton.dev/sha-title'] ??
      a['tekton.dev/git-commit-message'] ??
      findParam(params, gp.message),
    author:
      a['pipelinesascode.tekton.dev/sender'] ??
      l['pipelinesascode.tekton.dev/sender'] ??
      findParam(params, gp.author),
    branch:
      a['pipelinesascode.tekton.dev/branch'] ??
      a['pipelinesascode.tekton.dev/source-branch'] ??
      findParam(params, gp.branch),
    repoUrl:
      a['pipelinesascode.tekton.dev/repo-url'] ??
      findParam(params, gp.repoUrl),
    repoName:
      findParam(params, gp.repoName),
    eventType: a['pipelinesascode.tekton.dev/event-type'] ?? l[TektonLabels.eventListener],
  };
}

/** Only allow http(s) links derived from cluster data (blocks `javascript:` etc.). */
export function safeHttpUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export interface TaskCounts {
  completed: number;
  failed: number;
  cancelled: number;
  incomplete: number;
  skipped: number;
}

/**
 * Parses the controller-written summary, e.g.
 * `Tasks Completed: 2 (Failed: 0, Cancelled 0), Incomplete: 3, Skipped: 0`.
 * Lets the list view render progress without fetching every TaskRun.
 */
export function parseTaskCounts(message: string | undefined): TaskCounts | undefined {
  if (!message) return undefined;
  const m = /Tasks Completed:\s*(\d+)\s*\(Failed:\s*(\d+),\s*Cancelled:?\s*(\d+)\)(?:,\s*Incomplete:\s*(\d+))?,\s*Skipped:\s*(\d+)/.exec(
    message,
  );
  if (!m) return undefined;
  return {
    completed: Number(m[1]),
    failed: Number(m[2]),
    cancelled: Number(m[3]),
    incomplete: Number(m[4] ?? 0),
    skipped: Number(m[5]),
  };
}

export function taskRunPipelineTaskName(tr: TaskRun): string | undefined {
  return tr.metadata.labels?.[TektonLabels.pipelineTask];
}
