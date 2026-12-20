import type { Edge, Node } from '@xyflow/react';
import type { PipelineRun, PipelineTask, TaskRun } from '@/types/tekton';
import { TektonLabels } from '@/types/tekton';
import { getPipelineSpec, getTaskRunStatus } from '@/lib/tekton';
import { taskDependencies } from '@/mocks/engine';
import type { TaskNodeData } from './TaskNode';

const NODE_WIDTH = 230;
const NODE_HEIGHT = 86;
const X_GAP = 90;
const Y_GAP = 30;

export interface DagGraph {
  nodes: Node<TaskNodeData>[];
  edges: Edge[];
}

export function buildDag(pipelineRun: PipelineRun, taskRuns: TaskRun[]): DagGraph {
  const spec = getPipelineSpec(pipelineRun);
  const tasks: PipelineTask[] = spec?.tasks ?? [];
  const finallyTasks: PipelineTask[] = spec?.finally ?? [];

  // Map TaskRuns by pipelineTask name
  const trMap = new Map<string, TaskRun>();
  for (const tr of taskRuns) {
    const ptName = tr.metadata.labels?.[TektonLabels.pipelineTask];
    if (ptName) trMap.set(ptName, tr);
  }

  // Calculate dependency graph for standard tasks
  const adj = new Map<string, string[]>(); // downstream map
  const inDegree = new Map<string, number>();
  const allNames = new Set(tasks.map((t) => t.name));

  tasks.forEach((t) => {
    adj.set(t.name, []);
    inDegree.set(t.name, 0);
  });

  tasks.forEach((t) => {
    const deps = taskDependencies(t).filter((d) => allNames.has(d));
    inDegree.set(t.name, deps.length);
    deps.forEach((d) => {
      adj.get(d)?.push(t.name);
    });
  });

  // Assign column ranks via Topological Longest Path
  const rank = new Map<string, number>();
  const queue: string[] = [];

  tasks.forEach((t) => {
    if ((inDegree.get(t.name) ?? 0) === 0) {
      rank.set(t.name, 0);
      queue.push(t.name);
    }
  });

  while (queue.length > 0) {
    const u = queue.shift()!;
    const uRank = rank.get(u) ?? 0;

    for (const v of adj.get(u) ?? []) {
      const currentVRank = rank.get(v) ?? 0;
      rank.set(v, Math.max(currentVRank, uRank + 1));

      const newIn = (inDegree.get(v) ?? 1) - 1;
      inDegree.set(v, newIn);
      if (newIn === 0) {
        queue.push(v);
      }
    }
  }

  // Group regular tasks by column
  const columns: string[][] = [];
  tasks.forEach((t) => {
    const r = rank.get(t.name) ?? 0;
    if (!columns[r]) columns[r] = [];
    columns[r].push(t.name);
  });

  // Finally tasks occupy the final column
  const maxRegRank = columns.length;
  if (finallyTasks.length > 0) {
    columns[maxRegRank] = finallyTasks.map((f) => f.name);
  }

  // Assign positions (x, y)
  const nodes: Node<TaskNodeData>[] = [];
  const edges: Edge[] = [];

  const taskSpecMap = new Map<string, { task: PipelineTask; isFinally: boolean }>();
  tasks.forEach((t) => taskSpecMap.set(t.name, { task: t, isFinally: false }));
  finallyTasks.forEach((f) => taskSpecMap.set(f.name, { task: f, isFinally: true }));

  columns.forEach((colTasks, colIdx) => {
    const x = colIdx * (NODE_WIDTH + X_GAP) + 50;
    const totalHeight = colTasks.length * NODE_HEIGHT + (colTasks.length - 1) * Y_GAP;
    const startY = Math.max(50, 150 - totalHeight / 2);

    colTasks.forEach((name, rowIdx) => {
      const y = startY + rowIdx * (NODE_HEIGHT + Y_GAP);
      const specItem = taskSpecMap.get(name);
      const t = specItem?.task;
      const isFinally = !!specItem?.isFinally;

      const tr = trMap.get(name);
      const status = getTaskRunStatus(tr);

      const steps = tr?.status?.steps ?? [];
      const completedSteps = steps.filter((s) => !!s.terminated).length;

      nodes.push({
        id: name,
        type: 'taskNode',
        position: { x, y },
        data: {
          pipelineTaskName: name,
          taskRef: t?.taskRef?.name ?? t?.taskSpec?.displayName,
          taskRun: tr,
          status,
          isFinally,
          stepCount: steps.length || undefined,
          completedStepCount: completedSteps,
          hasWhen: !!t?.when && t.when.length > 0,
        },
      });
    });
  });

  // Build edges
  tasks.forEach((t) => {
    const deps = taskDependencies(t).filter((d) => allNames.has(d));
    deps.forEach((d) => {
      const targetTr = trMap.get(t.name);
      const isTargetRunning = targetTr ? getTaskRunStatus(targetTr) === 'Running' : false;

      edges.push({
        id: `e-${d}-${t.name}`,
        source: d,
        target: t.name,
        type: 'smoothstep',
        animated: isTargetRunning,
        className: isTargetRunning ? 'edge-running' : undefined,
        style: {
          stroke: isTargetRunning ? 'oklch(0.72 0.14 230)' : 'oklch(0.35 0.01 286)',
          strokeWidth: 2,
        },
      });
    });
  });

  // Add subtle edges to finally tasks from terminal regular tasks if helpful
  if (finallyTasks.length > 0 && maxRegRank > 0) {
    const lastColTasks = columns[maxRegRank - 1] ?? [];
    finallyTasks.forEach((f) => {
      const targetTr = trMap.get(f.name);
      const isTargetRunning = targetTr ? getTaskRunStatus(targetTr) === 'Running' : false;
      lastColTasks.forEach((l) => {
        edges.push({
          id: `e-${l}-${f.name}`,
          source: l,
          target: f.name,
          type: 'smoothstep',
          style: {
            stroke: 'oklch(0.3 0.01 286)',
            strokeWidth: 1.5,
            strokeDasharray: '4 4',
          },
          animated: isTargetRunning,
        });
      });
    });
  }

  return { nodes, edges };
}
