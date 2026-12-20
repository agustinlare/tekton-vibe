import { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Clock,
  GitCommitHorizontal,
  GitBranch,
  User,
  Workflow,
  Radio,
} from 'lucide-react';
import { usePipelineRun, useTaskRuns } from '@/hooks/useTekton';
import { useNow } from '@/hooks/useNow';
import {
  getPipelineRunStatus,
  getPipelineName,
  getGitMetadata,
} from '@/lib/tekton';
import { formatDuration, durationMs, formatRelative, shortSha } from '@/lib/format';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { PipelineDag } from '@/components/dag/PipelineDag';
import { TaskDetailDrawer } from '@/components/logs/TaskDetailDrawer';

interface PipelineRunDetailViewProps {
  namespace: string;
  pipelineRunName: string;
  initialTaskName?: string;
  initialStepIndex?: number;
  onBack: () => void;
  onSelectTask: (taskName: string | undefined) => void;
}

export function PipelineRunDetailView({
  namespace,
  pipelineRunName,
  initialTaskName,
  initialStepIndex,
  onBack,
  onSelectTask,
}: PipelineRunDetailViewProps) {
  const { data: pr, isLoading: isPrLoading } = usePipelineRun(namespace, pipelineRunName);
  const { data: taskRuns = [] } = useTaskRuns(namespace, pr);

  const [selectedTaskName, setSelectedTaskName] = useState<string | undefined>(initialTaskName);
  const now = useNow();

  const handleSelectTask = (name: string) => {
    setSelectedTaskName(name);
    onSelectTask(name);
  };

  const handleCloseDrawer = () => {
    setSelectedTaskName(undefined);
    onSelectTask(undefined);
  };

  const selectedTaskRun = useMemo(() => {
    if (!selectedTaskName) return undefined;
    return taskRuns.find(
      (tr) => tr.metadata.labels?.['tekton.dev/pipelineTask'] === selectedTaskName
    );
  }, [taskRuns, selectedTaskName]);

  if (isPrLoading && !pr) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
        Loading PipelineRun details...
      </div>
    );
  }

  if (!pr) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3">
        <p className="text-sm text-muted-foreground">PipelineRun not found</p>
        <Button variant="outline" size="sm" onClick={onBack}>
          Back to Dashboard
        </Button>
      </div>
    );
  }

  const status = getPipelineRunStatus(pr);
  const pipelineName = getPipelineName(pr);
  const git = getGitMetadata(pr);
  const duration = durationMs(pr.status?.startTime, pr.status?.completionTime, now);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top Context Subheader */}
      <div className="flex items-center justify-between px-6 py-2.5 bg-muted/20 border-b border-border/80 text-xs">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="iconSm" onClick={onBack} title="Back to PipelineRuns">
            <ArrowLeft className="w-4 h-4 text-muted-foreground hover:text-foreground" />
          </Button>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-foreground">
              {pr.metadata.name}
            </span>
            <span className="text-muted-foreground font-mono text-[11px]">
              ({pr.metadata.namespace})
            </span>
            <StatusBadge status={status} size="sm" />
          </div>

          <span className="text-muted-foreground">•</span>

          <div className="flex items-center gap-1.5 text-muted-foreground font-mono text-[11px]">
            <Workflow className="w-3.5 h-3.5 text-primary opacity-80" />
            <span>{pipelineName}</span>
          </div>

          {git.sha && (
            <>
              <span className="text-muted-foreground">•</span>
              <div className="flex items-center gap-2 text-muted-foreground text-[11px]">
                <span className="flex items-center gap-1 font-mono text-zinc-300">
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-sky-400" />
                  {shortSha(git.sha)}
                </span>
                {git.branch && (
                  <span className="flex items-center gap-1 font-mono text-[10px]">
                    <GitBranch className="w-3 h-3 text-muted-foreground" />
                    {git.branch.replace('refs/heads/', '')}
                  </span>
                )}
                {git.author && (
                  <span className="flex items-center gap-1 text-[11px] text-zinc-400">
                    <User className="w-3 h-3 opacity-60" />
                    {git.author}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Duration & relative start */}
        <div className="flex items-center gap-4 text-muted-foreground font-mono text-[11px]">
          <div className="flex items-center gap-1 text-zinc-300">
            <Clock className="w-3.5 h-3.5 text-muted-foreground" />
            <span>{formatDuration(duration)}</span>
          </div>
          <div className="flex items-center gap-1">
            <Radio className="w-3 h-3 opacity-40 text-primary" />
            <span>{formatRelative(pr.status?.startTime, now)}</span>
          </div>
        </div>
      </div>

      {/* Center Layout: DAG Graph + Split Panel Drawer */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* DAG View */}
        <div className="flex-1 h-full min-w-0">
          <PipelineDag
            pipelineRun={pr}
            taskRuns={taskRuns}
            selectedTaskName={selectedTaskName}
            onSelectTask={handleSelectTask}
          />
        </div>

        {/* Task Details Drawer / Full Screen Panel */}
        {selectedTaskName && (
          <div className="absolute inset-0 w-full h-full z-20 animate-in fade-in zoom-in-95 duration-150">
            <TaskDetailDrawer
              taskRun={selectedTaskRun}
              pipelineTaskName={selectedTaskName}
              onClose={handleCloseDrawer}
              initialStepIndex={initialStepIndex}
            />
          </div>
        )}
      </div>
    </div>
  );
}
