import { useState } from 'react';
import {
  X,
  Boxes,
  Database,
  Braces,
  Clock,
  HardDrive,
  Terminal,
  CircleAlert,
} from 'lucide-react';
import type { TaskRun } from '@/types/tekton';
import { getTaskRunStatus, paramValueToString } from '@/lib/tekton';
import { formatDuration, durationMs, formatAbsolute } from '@/lib/format';
import { useNow } from '@/hooks/useNow';
import { useStepLog } from '@/hooks/useTekton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs';
import { StepTabs } from '@/components/logs/StepTabs';
import { AnsiTerminal } from '@/components/logs/AnsiTerminal';

interface TaskDetailDrawerProps {
  taskRun: TaskRun | undefined;
  pipelineTaskName: string;
  onClose: () => void;
  initialStepIndex?: number;
}

export function TaskDetailDrawer({
  taskRun,
  pipelineTaskName,
  onClose,
  initialStepIndex = 0,
}: TaskDetailDrawerProps) {
  const [activeStepIndex, setActiveStepIndex] = useState(initialStepIndex);
  const now = useNow();

  const steps = taskRun?.status?.steps ?? [];
  const safeStepIndex = Math.min(Math.max(0, activeStepIndex), Math.max(0, steps.length - 1));
  const activeStep = steps[safeStepIndex];

  const { data: rawLog, isLoading: isLogLoading } = useStepLog(taskRun, activeStep);

  const status = getTaskRunStatus(taskRun);
  const duration = durationMs(taskRun?.status?.startTime, taskRun?.status?.completionTime, now);

  const params = taskRun?.spec?.params ?? [];
  const results = taskRun?.status?.results ?? [];
  const workspaces = taskRun?.spec?.workspaces ?? [];

  return (
    <div className="flex flex-col h-full bg-card border-l border-border shadow-2xl overflow-hidden w-full">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/20">
        <div className="flex items-center gap-3">
          <Boxes className="w-5 h-5 text-primary" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-foreground tracking-tight">
                {pipelineTaskName}
              </h2>
              <StatusBadge status={status} size="md" />
            </div>
            <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground font-mono">
              <span>taskRef: {taskRun?.spec?.taskRef?.name ?? 'inline'}</span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {formatDuration(duration)}
              </span>
              {taskRun?.status?.podName && (
                <>
                  <span>•</span>
                  <span>pod: {taskRun.status.podName}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <Button variant="ghost" size="iconSm" onClick={onClose} className="text-muted-foreground">
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Main Tabs: Steps & Logs / Params & Results / Workspaces */}
      <Tabs defaultValue="logs" className="flex-1 flex flex-col min-h-0">
        <div className="px-5 border-b border-border bg-muted/10">
          <TabsList className="bg-transparent h-10 p-0 gap-6">
            <TabsTrigger
              value="logs"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none px-1 pb-2 pt-1 font-medium text-xs flex items-center gap-1.5"
            >
              <Terminal className="w-3.5 h-3.5" />
              Steps & Logs ({steps.length})
            </TabsTrigger>
            <TabsTrigger
              value="params"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none px-1 pb-2 pt-1 font-medium text-xs flex items-center gap-1.5"
            >
              <Braces className="w-3.5 h-3.5" />
              Params & Results ({params.length + results.length})
            </TabsTrigger>
            <TabsTrigger
              value="workspaces"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none px-1 pb-2 pt-1 font-medium text-xs flex items-center gap-1.5"
            >
              <HardDrive className="w-3.5 h-3.5" />
              Workspaces ({workspaces.length})
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: STEPS & LOGS */}
        <TabsContent value="logs" className="flex-1 flex flex-col min-h-0 m-0 p-5 gap-3">
          {steps.length > 0 ? (
            <>
              <StepTabs
                steps={steps}
                activeStepIndex={safeStepIndex}
                onSelectStep={setActiveStepIndex}
              />
              <div className="flex-1 min-h-0">
                <AnsiTerminal
                  rawLog={rawLog}
                  isLoading={isLogLoading}
                  isStreaming={status === 'Running'}
                  stepName={activeStep?.name}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-64 text-muted-foreground gap-2">
              <CircleAlert className="w-8 h-8 opacity-40" />
              <p className="text-sm">No steps recorded for this TaskRun yet.</p>
            </div>
          )}
        </TabsContent>

        {/* TAB 2: PARAMS & RESULTS */}
        <TabsContent value="params" className="flex-1 overflow-auto p-5 space-y-6 m-0">
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Braces className="w-3.5 h-3.5" /> Input Parameters
            </h3>
            {params.length > 0 ? (
              <div className="rounded-lg border border-border divide-y divide-border/60 bg-muted/20">
                {params.map((p) => (
                  <div key={p.name} className="p-3 text-xs flex flex-col gap-1">
                    <span className="font-mono font-medium text-primary">{p.name}</span>
                    <pre className="font-mono text-[11px] text-zinc-300 bg-background/50 p-2 rounded border border-border/40 overflow-x-auto whitespace-pre-wrap">
                      {paramValueToString(p.value)}
                    </pre>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No parameters declared.</p>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" /> Task Results
            </h3>
            {results.length > 0 ? (
              <div className="rounded-lg border border-border divide-y divide-border/60 bg-muted/20">
                {results.map((r) => (
                  <div key={r.name} className="p-3 text-xs flex flex-col gap-1">
                    <span className="font-mono font-medium text-emerald-400">{r.name}</span>
                    <pre className="font-mono text-[11px] text-zinc-300 bg-background/50 p-2 rounded border border-border/40 overflow-x-auto whitespace-pre-wrap">
                      {paramValueToString(r.value)}
                    </pre>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No results produced.</p>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: WORKSPACES */}
        <TabsContent value="workspaces" className="flex-1 overflow-auto p-5 m-0 space-y-4">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5" /> Bound Workspaces & Volumes
          </h3>
          {workspaces.length > 0 ? (
            <div className="grid gap-3">
              {workspaces.map((ws) => (
                <div key={ws.name} className="p-3 rounded-lg border border-border bg-muted/20 text-xs">
                  <div className="font-mono font-medium text-foreground flex items-center justify-between">
                    <span>{ws.name}</span>
                    <span className="text-[10px] text-muted-foreground uppercase">
                      {ws.persistentVolumeClaim
                        ? 'PVC'
                        : ws.volumeClaimTemplate
                        ? 'VCT'
                        : ws.secret
                        ? 'Secret'
                        : ws.configMap
                        ? 'ConfigMap'
                        : 'EmptyDir'}
                    </span>
                  </div>
                  {ws.persistentVolumeClaim && (
                    <div className="mt-2 text-muted-foreground font-mono text-[11px]">
                      PVC: <span className="text-zinc-300">{ws.persistentVolumeClaim.claimName}</span>
                    </div>
                  )}
                  {ws.subPath && (
                    <div className="mt-1 text-muted-foreground font-mono text-[11px]">
                      subPath: <span className="text-zinc-300">{ws.subPath}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic">No workspaces bound to this TaskRun.</p>
          )}

          {taskRun?.status?.startTime && (
            <div className="pt-4 border-t border-border/60 text-xs text-muted-foreground space-y-1">
              <div>Started: {formatAbsolute(taskRun.status.startTime)}</div>
              {taskRun.status.completionTime && (
                <div>Finished: {formatAbsolute(taskRun.status.completionTime)}</div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
