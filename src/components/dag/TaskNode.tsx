import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Clock, Layers, LoaderCircle } from 'lucide-react';
import type { TaskRun } from '@/types/tekton';
import type { RunStatus } from '@/lib/tekton';
import { formatDuration, durationMs } from '@/lib/format';
import { useNow } from '@/hooks/useNow';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/utils';

export interface TaskNodeData {
  pipelineTaskName: string;
  taskRef?: string;
  taskRun?: TaskRun;
  status: RunStatus;
  isFinally?: boolean;
  stepCount?: number;
  completedStepCount?: number;
  hasWhen?: boolean;
  [key: string]: unknown;
}

export const TaskNode = memo(function TaskNode({ data, selected }: NodeProps) {
  const nodeData = data as unknown as TaskNodeData;
  const now = useNow();

  const tr = nodeData.taskRun;
  const duration = durationMs(tr?.status?.startTime, tr?.status?.completionTime, now);

  const status = nodeData.status;
  const isRunning = status === 'Running';
  const isFailed = status === 'Failed';
  const isSucceeded = status === 'Succeeded';

  return (
    <div
      className={cn(
        'group relative min-w-[210px] max-w-[260px] rounded-lg border bg-card/95 backdrop-blur-md p-3 transition-all cursor-pointer shadow-md select-none',
        selected
          ? 'border-primary ring-2 ring-primary/40 shadow-primary/20'
          : isFailed
          ? 'border-rose-500/40 hover:border-rose-500'
          : isRunning
          ? 'border-sky-500/50 hover:border-sky-400 shadow-sky-500/10'
          : isSucceeded
          ? 'border-emerald-500/30 hover:border-emerald-500/60'
          : 'border-border hover:border-muted-foreground/50',
        nodeData.isFinally && 'border-dashed'
      )}
    >
      {/* Target Handle (Left) */}
      <Handle
        type="target"
        position={Position.Left}
        className="w-2.5 h-2.5 !bg-zinc-600 group-hover:!bg-primary transition-colors border-2 border-background"
      />

      {/* Top Header: task status and tag */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <StatusBadge status={status} size="sm" />
        {nodeData.isFinally && (
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
            finally
          </span>
        )}
        {nodeData.hasWhen && !nodeData.isFinally && (
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400">
            when
          </span>
        )}
      </div>

      {/* Title & Ref */}
      <div className="mb-2">
        <div className="font-semibold text-xs text-foreground truncate group-hover:text-primary transition-colors">
          {nodeData.pipelineTaskName}
        </div>
        <div className="text-[10px] text-muted-foreground font-mono truncate">
          {nodeData.taskRef ?? 'inline task'}
        </div>
      </div>

      {/* Footer Info: Steps & Duration */}
      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border/50">
        <div className="flex items-center gap-1">
          <Layers className="w-3 h-3 opacity-60" />
          <span>
            {nodeData.stepCount !== undefined
              ? `${nodeData.completedStepCount ?? 0}/${nodeData.stepCount}`
              : '—'}
          </span>
        </div>

        <div className="flex items-center gap-1 font-mono text-[10px]">
          {isRunning ? (
            <LoaderCircle className="w-3 h-3 text-sky-400 animate-spin" />
          ) : (
            <Clock className="w-3 h-3 opacity-60" />
          )}
          <span>{formatDuration(duration)}</span>
        </div>
      </div>

      {/* Source Handle (Right) */}
      <Handle
        type="source"
        position={Position.Right}
        className="w-2.5 h-2.5 !bg-zinc-600 group-hover:!bg-primary transition-colors border-2 border-background"
      />
    </div>
  );
});
