/**
 * Deterministic, time-driven Tekton simulator used by the mock data source.
 *
 * A `ScenarioPlan` is a declarative (JSON-serialisable) description of a PipelineRun:
 * the task graph plus per-step durations / exit codes. `materialize(plan, now)` turns it
 * into canonical `tekton.dev/v1` PipelineRun + TaskRun objects *as the controller would
 * report them at instant `now`* — so in-flight scenarios progress naturally under polling.
 */
import type {
  Condition,
  Param,
  ParamValue,
  PipelineRun,
  PipelineSpec,
  PipelineTask,
  SkippedTask,
  StepState,
  TaskRun,
  TaskRunResult,
  WhenExpression,
  WorkspaceBinding,
  WorkspacePipelineTaskBinding,
} from '@/types/tekton';
import { TEKTON_API_VERSION, TektonLabels } from '@/types/tekton';

/* ------------------------------------------------------------------ */
/* Plan schema                                                         */
/* ------------------------------------------------------------------ */

export interface StepPlan {
  name: string;
  image: string;
  durationSec: number;
  exitCode?: number;
  script?: string;
  log?: string[];
}

export interface TaskPlan {
  name: string;
  taskRef: string;
  runAfter?: string[];
  params?: Param[];
  workspaces?: WorkspacePipelineTaskBinding[];
  results?: Array<{ name: string; description?: string; value: ParamValue }>;
  when?: WhenExpression[];
  /** Simulate `when` evaluating to false. */
  whenSkipped?: boolean;
  steps: StepPlan[];
}

export interface ScenarioPlan {
  name: string;
  namespace: string;
  pipeline: string;
  /** Absolute epoch (ms) at which the PipelineRun started. */
  startEpoch: number;
  serviceAccountName?: string;
  params?: Param[];
  workspaces?: WorkspaceBinding[];
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  tasks: TaskPlan[];
  finally?: TaskPlan[];
  /** Seconds after start when `spec.status: Cancelled` is applied. */
  cancelAtSec?: number;
  /** `spec.status: PipelineRunPending` — never starts. */
  pending?: boolean;
}

/* ------------------------------------------------------------------ */
/* Scheduling                                                          */
/* ------------------------------------------------------------------ */

const SCHEDULING_DELAY = 1.5; // controller reconcile → pod created
const POD_INIT = 2.5; // init containers (prepare, place-scripts)

type Outcome = 'Succeeded' | 'Failed' | 'Cancelled';

interface StepWindow {
  start: number;
  end: number;
  skipped: boolean;
  cancelled: boolean;
}

interface Scheduled {
  plan: TaskPlan;
  isFinally: boolean;
  skipped?: { reason: string; at: number };
  start?: number;
  podReady?: number;
  end?: number;
  outcome?: Outcome;
  failedStep?: number;
  steps: StepWindow[];
}

const RESULT_REF = /\$\(tasks\.([a-z0-9-]+)\.results\.([A-Za-z0-9_.-]+)\)/g;

export function taskDependencies(t: Pick<PipelineTask, 'runAfter' | 'params' | 'when'>): string[] {
  const deps = new Set(t.runAfter ?? []);
  const scan = (s: string) => {
    for (const m of s.matchAll(RESULT_REF)) if (m[1]) deps.add(m[1]);
  };
  for (const p of t.params ?? []) scan(JSON.stringify(p.value));
  for (const w of t.when ?? []) scan(w.input ?? '');
  return [...deps];
}

function runTask(s: Scheduled, start: number, cancelAt: number): void {
  s.start = start;
  s.podReady = start + POD_INIT;
  let cursor = s.podReady;
  s.plan.steps.forEach((st, i) => {
    if (s.failedStep !== undefined) {
      s.steps.push({ start: cursor, end: cursor, skipped: true, cancelled: false });
      return;
    }
    const w: StepWindow = { start: cursor, end: cursor + st.durationSec, skipped: false, cancelled: false };
    if ((st.exitCode ?? 0) !== 0) s.failedStep = i;
    s.steps.push(w);
    cursor = w.end;
  });
  s.end = cursor;
  s.outcome = s.failedStep === undefined ? 'Succeeded' : 'Failed';
  if (cancelAt < s.end) {
    s.outcome = 'Cancelled';
    s.failedStep = undefined;
    s.end = Math.max(cancelAt, start);
    for (const w of s.steps) {
      if (w.end > cancelAt) {
        w.cancelled = true;
        w.skipped = false;
        w.end = Math.max(w.start, cancelAt);
        if (w.start > cancelAt) w.start = cancelAt;
      }
    }
  }
}

function schedule(plan: ScenarioPlan): Scheduled[] {
  const cancelAt = plan.cancelAtSec ?? Number.POSITIVE_INFINITY;
  let stopAt = Number.POSITIVE_INFINITY;
  const byName = new Map<string, Scheduled>();
  const pending = plan.tasks.map((t) => ({ plan: t, isFinally: false, steps: [] }) as Scheduled);

  const finishedAt = (s: Scheduled) => s.end ?? s.skipped?.at ?? 0;

  while (pending.length) {
    const ready = pending.filter((s) => taskDependencies(s.plan).every((d) => byName.has(d) || !plan.tasks.some((t) => t.name === d)));
    if (!ready.length) break; // cycle guard
    const depsEnd = (s: Scheduled) =>
      Math.max(0, ...taskDependencies(s.plan).map((d) => byName.get(d)).filter(Boolean).map((d) => finishedAt(d!)));
    ready.sort((a, b) => depsEnd(a) - depsEnd(b));
    const s = ready[0]!;
    pending.splice(pending.indexOf(s), 1);
    byName.set(s.plan.name, s);

    const deps = taskDependencies(s.plan).map((d) => byName.get(d)).filter((d): d is Scheduled => !!d);
    const at = depsEnd(s);
    const blocked = deps.find((d) => d.outcome !== 'Succeeded');
    const start = at + SCHEDULING_DELAY;

    if (blocked) {
      const reason =
        blocked.skipped?.reason === 'When Expressions evaluated to false' || blocked.skipped?.reason === 'Parent Tasks were skipped'
          ? 'Parent Tasks were skipped'
          : 'PipelineRun was stopping';
      s.skipped = { reason, at: Math.min(at, stopAt, cancelAt) };
    } else if (s.plan.whenSkipped) {
      s.skipped = { reason: 'When Expressions evaluated to false', at };
    } else if (start >= Math.min(stopAt, cancelAt)) {
      s.skipped = { reason: 'PipelineRun was stopping', at: Math.min(stopAt, cancelAt) };
    } else {
      runTask(s, start, cancelAt);
      if (s.outcome === 'Failed') stopAt = Math.min(stopAt, s.end!);
    }
  }

  const all = [...byName.values()];
  const tasksEnd = Math.max(0, ...all.map(finishedAt));
  for (const f of plan.finally ?? []) {
    const s: Scheduled = { plan: f, isFinally: true, steps: [] };
    if (cancelAt <= tasksEnd) {
      s.skipped = { reason: 'PipelineRun was cancelled', at: cancelAt };
    } else {
      runTask(s, tasksEnd + SCHEDULING_DELAY, cancelAt);
    }
    all.push(s);
  }
  return all;
}

/* ------------------------------------------------------------------ */
/* Materialization                                                     */
/* ------------------------------------------------------------------ */

function hashUid(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const a = hex(h1);
  const b = hex(h2);
  const c = hex(h1 ^ h2);
  return `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-a${c.slice(1, 4)}-${c.slice(4)}${a.slice(0, 4)}`;
}

function resolveRefs(
  value: ParamValue,
  ctx: { params: Map<string, ParamValue>; results: Map<string, ParamValue>; prName: string; ns: string },
): ParamValue {
  const sub = (s: string) =>
    s
      .replace(/\$\(params\.([A-Za-z0-9_.-]+)\)/g, (m, p: string) => {
        const v = ctx.params.get(p);
        return typeof v === 'string' ? v : m;
      })
      .replace(RESULT_REF, (m, t: string, r: string) => {
        const v = ctx.results.get(`${t}.${r}`);
        return typeof v === 'string' ? v : m;
      })
      .replace(/\$\(context\.pipelineRun\.name\)/g, ctx.prName)
      .replace(/\$\(context\.pipelineRun\.namespace\)/g, ctx.ns);
  if (typeof value === 'string') return sub(value);
  if (Array.isArray(value)) return value.map(sub);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sub(v)]));
}

function toPipelineTask(t: TaskPlan): PipelineTask {
  return {
    name: t.name,
    taskRef: { kind: 'Task', name: t.taskRef },
    ...(t.runAfter?.length ? { runAfter: t.runAfter } : {}),
    ...(t.params?.length ? { params: t.params } : {}),
    ...(t.workspaces?.length ? { workspaces: t.workspaces } : {}),
    ...(t.when?.length ? { when: t.when } : {}),
  };
}

export function buildPipelineSpec(plan: ScenarioPlan): PipelineSpec {
  return {
    params: (plan.params ?? []).map((p) => ({
      name: p.name,
      type: typeof p.value === 'string' ? 'string' : Array.isArray(p.value) ? 'array' : 'object',
    })),
    workspaces: (plan.workspaces ?? []).map((w) => ({ name: w.name })),
    tasks: plan.tasks.map(toPipelineTask),
    ...(plan.finally?.length ? { finally: plan.finally.map(toPipelineTask) } : {}),
  };
}

export interface MaterializedRun {
  pipelineRun: PipelineRun;
  taskRuns: TaskRun[];
  /** Returns the log content visible at `now` for a given pod/container. */
  getLog: (podName: string, container: string) => string | undefined;
}

export function materialize(plan: ScenarioPlan, nowEpoch: number): MaterializedRun {
  const iso = (rel: number) => new Date(plan.startEpoch + rel * 1000).toISOString();
  const now = (nowEpoch - plan.startEpoch) / 1000;
  const sched = plan.pending ? [] : schedule(plan);
  const prName = plan.name;
  const ns = plan.namespace;
  const sa = plan.serviceAccountName ?? 'pipeline';

  const prParams = new Map((plan.params ?? []).map((p) => [p.name, p.value]));
  const results = new Map<string, ParamValue>();
  const wsByName = new Map((plan.workspaces ?? []).map((w) => [w.name, w]));
  const taskRuns: TaskRun[] = [];
  const logIndex = new Map<string, { step: StepPlan; window: StepWindow }>();

  // Process in start order so result refs resolve against upstream results.
  const ordered = [...sched].sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));

  for (const s of ordered) {
    if (s.start === undefined || now < s.start) continue;
    const trName = `${prName}-${s.plan.name}`;
    const podName = `${trName}-pod`;
    const done = s.end !== undefined && now >= s.end;
    const initialising = now < s.podReady!;

    const steps: StepState[] = s.plan.steps.map((st, i) => {
      const w = s.steps[i]!;
      const container = `step-${st.name}`;
      logIndex.set(`${podName}/${container}`, { step: st, window: w });
      const base = { name: st.name, container, imageID: `${st.image}@sha256:${hashUid(st.image).replace(/-/g, '')}` };
      if (initialising) return { ...base, waiting: { reason: 'PodInitializing' } };
      if (w.cancelled && now >= w.end) {
        return {
          ...base,
          terminated: { exitCode: 1, reason: 'TaskRunCancelled', startedAt: iso(w.start), finishedAt: iso(w.end) },
          terminationReason: 'TaskRunCancelled',
        };
      }
      if (w.skipped) {
        return done
          ? {
              ...base,
              terminated: { exitCode: 1, reason: 'Error', startedAt: iso(w.start), finishedAt: iso(w.end) },
              terminationReason: 'Skipped',
            }
          : { ...base, waiting: { reason: 'PodInitializing' } };
      }
      if (now >= w.end) {
        const code = st.exitCode ?? 0;
        return {
          ...base,
          terminated: {
            exitCode: code,
            reason: code === 0 ? 'Completed' : 'Error',
            startedAt: iso(w.start),
            finishedAt: iso(w.end),
          },
          terminationReason: code === 0 ? 'Completed' : 'Error',
        };
      }
      if (now >= w.start) return { ...base, running: { startedAt: iso(w.start) } };
      return { ...base, waiting: { reason: 'PodInitializing' } };
    });

    let condition: Condition;
    if (initialising) {
      condition = {
        type: 'Succeeded',
        status: 'Unknown',
        reason: 'Pending',
        message: 'pod status "Initialized":"False"; message: "containers with incomplete status: [prepare place-scripts]"',
      };
    } else if (!done) {
      condition = {
        type: 'Succeeded',
        status: 'Unknown',
        reason: 'Running',
        message: 'Not all Steps in the Task have finished executing',
      };
    } else if (s.outcome === 'Succeeded') {
      condition = { type: 'Succeeded', status: 'True', reason: 'Succeeded', message: 'All Steps have completed executing' };
    } else if (s.outcome === 'Cancelled') {
      condition = {
        type: 'Succeeded',
        status: 'False',
        reason: 'TaskRunCancelled',
        message: `TaskRun "${trName}" was cancelled. TaskRun cancelled as the PipelineRun it belongs to has been cancelled.`,
      };
    } else {
      const failed = s.plan.steps[s.failedStep!]!;
      condition = {
        type: 'Succeeded',
        status: 'False',
        reason: 'Failed',
        message: `"step-${failed.name}" exited with code ${failed.exitCode ?? 1}`,
      };
    }
    condition.lastTransitionTime = iso(done ? s.end! : Math.max(s.start, Math.min(now, s.podReady!)));

    const ctx = { params: prParams, results, prName, ns };
    const resolvedParams = (s.plan.params ?? []).map((p) => ({ name: p.name, value: resolveRefs(p.value, ctx) }));
    const trResults: TaskRunResult[] | undefined =
      done && s.outcome === 'Succeeded'
        ? (s.plan.results ?? []).map((r) => ({ name: r.name, type: 'string', value: r.value }))
        : undefined;
    trResults?.forEach((r) => results.set(`${s.plan.name}.${r.name}`, r.value));

    const workspaces: WorkspaceBinding[] = (s.plan.workspaces ?? []).flatMap((b) => {
      const src = wsByName.get(b.workspace ?? b.name);
      if (!src) return [];
      return [{ ...src, name: b.name, ...(b.subPath ? { subPath: b.subPath } : {}) }];
    });

    taskRuns.push({
      apiVersion: TEKTON_API_VERSION,
      kind: 'TaskRun',
      metadata: {
        name: trName,
        namespace: ns,
        uid: hashUid(`${ns}/${trName}`),
        creationTimestamp: iso(s.start),
        labels: {
          'app.kubernetes.io/managed-by': 'tekton-pipelines',
          [TektonLabels.pipeline]: plan.pipeline,
          [TektonLabels.pipelineRun]: prName,
          [TektonLabels.pipelineTask]: s.plan.name,
          [TektonLabels.task]: s.plan.taskRef,
          [TektonLabels.memberOf]: s.isFinally ? 'finally' : 'tasks',
        },
        ownerReferences: [
          { apiVersion: TEKTON_API_VERSION, kind: 'PipelineRun', name: prName, uid: hashUid(`${ns}/${prName}`), controller: true },
        ],
      },
      spec: {
        params: resolvedParams,
        taskRef: { kind: 'Task', name: s.plan.taskRef },
        serviceAccountName: sa,
        timeout: '1h0m0s',
        workspaces,
      },
      status: {
        podName,
        startTime: iso(s.start),
        ...(done ? { completionTime: iso(s.end!) } : {}),
        conditions: [condition],
        steps,
        ...(trResults?.length ? { results: trResults } : {}),
        taskSpec: {
          params: (s.plan.params ?? []).map((p) => ({ name: p.name, type: 'string' })),
          results: (s.plan.results ?? []).map((r) => ({ name: r.name, type: 'string', description: r.description })),
          workspaces: (s.plan.workspaces ?? []).map((w) => ({ name: w.name, mountPath: `/workspace/${w.name}` })),
          steps: s.plan.steps.map((st) => ({ name: st.name, image: st.image, ...(st.script ? { script: st.script } : {}) })),
        },
      },
    });
  }

  /* ---------------- PipelineRun ---------------- */
  const completion = sched.length ? Math.max(...sched.map((s) => s.end ?? s.skipped?.at ?? 0)) + 0.5 : Infinity;
  const finished = !plan.pending && now >= completion;
  const visibleSkipped: SkippedTask[] = sched
    .filter((s) => s.skipped && now >= s.skipped.at)
    .map((s) => ({ name: s.plan.name, reason: s.skipped!.reason, ...(s.plan.when ? { whenExpressions: s.plan.when } : {}) }));

  const completed = sched.filter((s) => s.end !== undefined && now >= s.end);
  const failed = completed.filter((s) => s.outcome === 'Failed').length;
  const cancelled = completed.filter((s) => s.outcome === 'Cancelled').length;
  const incomplete = sched.length - completed.length - visibleSkipped.length;
  const cancelledRun = plan.cancelAtSec !== undefined && now >= plan.cancelAtSec;

  let condition: Condition;
  if (plan.pending) {
    condition = { type: 'Succeeded', status: 'Unknown', reason: 'PipelineRunPending', message: 'PipelineRun is pending' };
  } else if (!finished) {
    condition = {
      type: 'Succeeded',
      status: 'Unknown',
      reason: cancelledRun ? 'PipelineRunStopping' : 'Running',
      message: `Tasks Completed: ${completed.length} (Failed: ${failed}, Cancelled ${cancelled}), Incomplete: ${incomplete}, Skipped: ${visibleSkipped.length}`,
    };
  } else if (cancelledRun) {
    condition = {
      type: 'Succeeded',
      status: 'False',
      reason: 'Cancelled',
      message: `PipelineRun "${prName}" was cancelled`,
    };
  } else {
    const summary = `Tasks Completed: ${completed.length} (Failed: ${failed}, Cancelled ${cancelled}), Skipped: ${visibleSkipped.length}`;
    condition = failed
      ? { type: 'Succeeded', status: 'False', reason: 'Failed', message: summary }
      : { type: 'Succeeded', status: 'True', reason: 'Succeeded', message: summary };
  }
  condition.lastTransitionTime = iso(finished ? completion : Math.max(0, Math.min(now, completion)));

  const finallyStart = sched.find((s) => s.isFinally && s.start !== undefined)?.start;
  const pipelineRun: PipelineRun = {
    apiVersion: TEKTON_API_VERSION,
    kind: 'PipelineRun',
    metadata: {
      name: prName,
      namespace: ns,
      uid: hashUid(`${ns}/${prName}`),
      creationTimestamp: iso(-1),
      labels: { [TektonLabels.pipeline]: plan.pipeline, ...plan.labels },
      annotations: { ...plan.annotations },
    },
    spec: {
      pipelineRef: { name: plan.pipeline },
      params: plan.params ?? [],
      workspaces: plan.workspaces ?? [],
      taskRunTemplate: { serviceAccountName: sa },
      timeouts: { pipeline: '1h0m0s' },
      ...(plan.pending ? { status: 'PipelineRunPending' as const } : cancelledRun ? { status: 'Cancelled' as const } : {}),
    },
    status: plan.pending
      ? { conditions: [condition] }
      : {
          startTime: iso(0),
          ...(finished ? { completionTime: iso(completion) } : {}),
          ...(finallyStart !== undefined && now >= finallyStart ? { finallyStartTime: iso(finallyStart) } : {}),
          conditions: [condition],
          pipelineSpec: buildPipelineSpec(plan),
          childReferences: taskRuns.map((tr) => ({
            apiVersion: TEKTON_API_VERSION,
            kind: 'TaskRun',
            name: tr.metadata.name,
            pipelineTaskName: tr.metadata.labels![TektonLabels.pipelineTask]!,
          })),
          ...(visibleSkipped.length ? { skippedTasks: visibleSkipped } : {}),
        },
  };

  const getLog = (podName: string, container: string): string | undefined => {
    const entry = logIndex.get(`${podName}/${container}`);
    if (!entry) return undefined;
    const { step, window: w } = entry;
    if (w.skipped || now < w.start) return '';
    const lines = step.log ?? defaultLog(step);
    if (now >= w.end) {
      return (w.cancelled ? [...lines.slice(0, visibleCount(lines, w, w.end)), '\u001b[33mTerminated: TaskRun cancelled\u001b[0m'] : lines).join('\n');
    }
    return lines.slice(0, visibleCount(lines, w, now)).join('\n');
  };

  return { pipelineRun, taskRuns, getLog };
}

function visibleCount(lines: string[], w: StepWindow, at: number): number {
  const span = Math.max(0.001, w.end - w.start);
  return Math.min(lines.length, Math.ceil(((at - w.start) / span) * lines.length));
}

function defaultLog(step: StepPlan): string[] {
  return [
    `\u001b[90m+ entrypoint: running step "${step.name}" (${step.image})\u001b[0m`,
    `Starting ${step.name}...`,
    `Done.`,
  ];
}
