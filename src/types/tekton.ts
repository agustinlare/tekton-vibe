/**
 * Canonical Tekton Pipelines types aligned with the `tekton.dev/v1` API.
 * Only fields consumed (or plausibly consumed) by the UI are modelled; every field
 * coming from the cluster is optional unless the API guarantees it.
 *
 * Ref: https://tekton.dev/docs/pipelines/pipeline-api/
 */

export const TEKTON_API_VERSION = 'tekton.dev/v1' as const;

/* ------------------------------------------------------------------ */
/* Kubernetes primitives                                               */
/* ------------------------------------------------------------------ */

export interface ObjectMeta {
  name: string;
  generateName?: string;
  namespace: string;
  uid?: string;
  resourceVersion?: string;
  generation?: number;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  ownerReferences?: Array<{ apiVersion: string; kind: string; name: string; uid: string; controller?: boolean }>;
}

export interface ListMeta {
  resourceVersion?: string;
  continue?: string;
  remainingItemCount?: number;
}

export interface KubeList<T> {
  apiVersion: string;
  kind: string;
  metadata: ListMeta;
  items: T[];
}

export type WatchEventType = 'ADDED' | 'MODIFIED' | 'DELETED' | 'BOOKMARK' | 'ERROR';

export interface WatchEvent<T> {
  type: WatchEventType;
  object: T;
}

/* ------------------------------------------------------------------ */
/* knative.dev/pkg/apis duck types                                     */
/* ------------------------------------------------------------------ */

export type ConditionStatus = 'True' | 'False' | 'Unknown';

export interface Condition {
  /** Tekton runs expose a single top-level condition of type `Succeeded`. */
  type: 'Succeeded' | (string & {});
  status: ConditionStatus;
  reason?: string;
  message?: string;
  severity?: 'Error' | 'Warning' | 'Info' | '';
  lastTransitionTime?: string;
}

/* ------------------------------------------------------------------ */
/* Params, results, workspaces                                         */
/* ------------------------------------------------------------------ */

export type ParamValue = string | string[] | Record<string, string>;
export type ParamType = 'string' | 'array' | 'object';

export interface Param {
  name: string;
  value: ParamValue;
}

export interface ParamSpec {
  name: string;
  type?: ParamType;
  description?: string;
  default?: ParamValue;
}

export interface TaskResult {
  name: string;
  type?: ParamType;
  description?: string;
}

export interface TaskRunResult {
  name: string;
  type?: ParamType;
  value: ParamValue;
}

export type PipelineRunResult = TaskRunResult;

export interface WorkspaceDeclaration {
  name: string;
  description?: string;
  mountPath?: string;
  readOnly?: boolean;
  optional?: boolean;
}

export interface PipelineWorkspaceDeclaration {
  name: string;
  description?: string;
  optional?: boolean;
}

export interface WorkspacePipelineTaskBinding {
  name: string;
  workspace?: string;
  subPath?: string;
}

export interface PersistentVolumeClaimSpec {
  accessModes?: string[];
  storageClassName?: string;
  resources?: { requests?: { storage?: string } };
}

export interface WorkspaceBinding {
  name: string;
  subPath?: string;
  persistentVolumeClaim?: { claimName: string; readOnly?: boolean };
  volumeClaimTemplate?: { metadata?: Partial<ObjectMeta>; spec: PersistentVolumeClaimSpec };
  emptyDir?: { medium?: string; sizeLimit?: string };
  configMap?: { name: string; items?: Array<{ key: string; path: string }> };
  secret?: { secretName: string; items?: Array<{ key: string; path: string }> };
  projected?: { sources: unknown[] };
  csi?: { driver: string; readOnly?: boolean };
}

/* ------------------------------------------------------------------ */
/* Task / Pipeline specs                                               */
/* ------------------------------------------------------------------ */

export interface EnvVar {
  name: string;
  value?: string;
  valueFrom?: unknown;
}

export interface Step {
  name: string;
  displayName?: string;
  image?: string;
  command?: string[];
  args?: string[];
  script?: string;
  workingDir?: string;
  env?: EnvVar[];
  onError?: 'continue' | 'stopAndFail';
  timeout?: string;
}

export interface TaskSpec {
  displayName?: string;
  description?: string;
  params?: ParamSpec[];
  steps: Step[];
  sidecars?: Step[];
  results?: TaskResult[];
  workspaces?: WorkspaceDeclaration[];
}

export interface ResolverRef {
  resolver?: 'git' | 'bundles' | 'hub' | 'cluster' | 'http' | (string & {});
  params?: Param[];
}

export interface TaskRef extends ResolverRef {
  name?: string;
  kind?: 'Task' | 'ClusterTask' | (string & {});
  apiVersion?: string;
}

export interface PipelineRef extends ResolverRef {
  name?: string;
}

export interface WhenExpression {
  input?: string;
  operator?: 'in' | 'notin';
  values?: string[];
  cel?: string;
}

export interface PipelineTask {
  name: string;
  displayName?: string;
  description?: string;
  taskRef?: TaskRef;
  taskSpec?: TaskSpec;
  /** Explicit ordering edges. Implicit edges also come from `$(tasks.<name>.results.<r>)` refs. */
  runAfter?: string[];
  params?: Param[];
  workspaces?: WorkspacePipelineTaskBinding[];
  when?: WhenExpression[];
  retries?: number;
  timeout?: string;
  matrix?: { params?: Param[]; include?: Array<{ name?: string; params: Param[] }> };
}

export interface PipelineResult {
  name: string;
  type?: ParamType;
  description?: string;
  value: ParamValue;
}

export interface PipelineSpec {
  displayName?: string;
  description?: string;
  params?: ParamSpec[];
  workspaces?: PipelineWorkspaceDeclaration[];
  tasks: PipelineTask[];
  finally?: PipelineTask[];
  results?: PipelineResult[];
}

/* ------------------------------------------------------------------ */
/* PipelineRun                                                         */
/* ------------------------------------------------------------------ */

export type PipelineRunSpecStatus =
  | 'Cancelled'
  | 'CancelledRunFinally'
  | 'StoppedRunFinally'
  | 'PipelineRunPending';

export interface TimeoutFields {
  pipeline?: string;
  tasks?: string;
  finally?: string;
}

export interface PipelineRunSpec {
  pipelineRef?: PipelineRef;
  pipelineSpec?: PipelineSpec;
  params?: Param[];
  workspaces?: WorkspaceBinding[];
  status?: PipelineRunSpecStatus;
  timeouts?: TimeoutFields;
  taskRunTemplate?: { serviceAccountName?: string; podTemplate?: Record<string, unknown> };
  taskRunSpecs?: Array<{ pipelineTaskName: string; serviceAccountName?: string }>;
}

export interface ChildStatusReference {
  apiVersion?: string;
  kind: 'TaskRun' | 'CustomRun' | (string & {});
  name: string;
  displayName?: string;
  pipelineTaskName: string;
  whenExpressions?: WhenExpression[];
}

export interface SkippedTask {
  name: string;
  reason: string;
  whenExpressions?: WhenExpression[];
}

export interface PipelineRunStatus {
  observedGeneration?: number;
  conditions?: Condition[];
  annotations?: Record<string, string>;
  startTime?: string;
  completionTime?: string;
  finallyStartTime?: string;
  /** Fully-resolved spec (inline, pipelineRef or remote resolver). Source of truth for the DAG. */
  pipelineSpec?: PipelineSpec;
  childReferences?: ChildStatusReference[];
  skippedTasks?: SkippedTask[];
  results?: PipelineRunResult[];
  provenance?: Record<string, unknown>;
}

export interface PipelineRun {
  apiVersion: typeof TEKTON_API_VERSION;
  kind: 'PipelineRun';
  metadata: ObjectMeta;
  spec: PipelineRunSpec;
  status?: PipelineRunStatus;
}

/* ------------------------------------------------------------------ */
/* TaskRun                                                             */
/* ------------------------------------------------------------------ */

export interface ContainerStateRunning {
  startedAt?: string;
}

export interface ContainerStateWaiting {
  reason?: string;
  message?: string;
}

export interface ContainerStateTerminated {
  exitCode: number;
  signal?: number;
  reason?: string;
  message?: string;
  startedAt?: string;
  finishedAt?: string;
  containerID?: string;
}

export type StepTerminationReason =
  | 'Completed'
  | 'Continued'
  | 'Error'
  | 'Skipped'
  | 'TimeoutExceeded'
  | 'TaskRunCancelled'
  | (string & {});

export interface StepState {
  name: string;
  container?: string;
  imageID?: string;
  running?: ContainerStateRunning;
  waiting?: ContainerStateWaiting;
  terminated?: ContainerStateTerminated;
  terminationReason?: StepTerminationReason;
  results?: TaskRunResult[];
}

export interface SidecarState {
  name: string;
  container?: string;
  imageID?: string;
  running?: ContainerStateRunning;
  waiting?: ContainerStateWaiting;
  terminated?: ContainerStateTerminated;
}

export interface TaskRunSpec {
  params?: Param[];
  taskRef?: TaskRef;
  taskSpec?: TaskSpec;
  workspaces?: WorkspaceBinding[];
  serviceAccountName?: string;
  timeout?: string;
  retries?: number;
  status?: 'TaskRunCancelled';
  statusMessage?: string;
  podTemplate?: Record<string, unknown>;
}

export interface TaskRunStatusFields {
  podName?: string;
  startTime?: string;
  completionTime?: string;
  steps?: StepState[];
  sidecars?: SidecarState[];
  results?: TaskRunResult[];
  taskSpec?: TaskSpec;
  provenance?: Record<string, unknown>;
}

export interface TaskRunStatus extends TaskRunStatusFields {
  observedGeneration?: number;
  conditions?: Condition[];
  retriesStatus?: Array<TaskRunStatusFields & { conditions?: Condition[] }>;
}

export interface TaskRun {
  apiVersion: typeof TEKTON_API_VERSION;
  kind: 'TaskRun';
  metadata: ObjectMeta;
  spec: TaskRunSpec;
  status?: TaskRunStatus;
}

/* ------------------------------------------------------------------ */
/* Well-known labels                                                   */
/* ------------------------------------------------------------------ */

export const TektonLabels = {
  pipeline: 'tekton.dev/pipeline',
  pipelineRun: 'tekton.dev/pipelineRun',
  pipelineTask: 'tekton.dev/pipelineTask',
  task: 'tekton.dev/task',
  taskRun: 'tekton.dev/taskRun',
  memberOf: 'tekton.dev/memberOf',
  eventListener: 'triggers.tekton.dev/eventlistener',
  trigger: 'triggers.tekton.dev/trigger',
} as const;
