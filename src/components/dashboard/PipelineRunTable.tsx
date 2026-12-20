import { useState, useMemo } from 'react';
import {
  GitCommitHorizontal,
  GitBranch,
  User,
  Clock,
  ChevronLeft,
  ChevronRight,
  Workflow,
  Radio,
  Ban,
  RotateCw,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import type { PipelineRun } from '@/types/tekton';
import {
  getPipelineRunStatus,
  getPipelineName,
  getGitMetadata,
  parseTaskCounts,
} from '@/lib/tekton';
import { formatDuration, durationMs, formatRelative, shortSha } from '@/lib/format';
import { useNow } from '@/hooks/useNow';
import { useCancelPipelineRun, useRerunPipelineRun } from '@/hooks/useTekton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';

interface PipelineRunTableProps {
  runs: PipelineRun[];
  onSelectRun: (namespace: string, name: string) => void;
  pageSize?: number;
}

export function PipelineRunTable({ runs, onSelectRun, pageSize = 10 }: PipelineRunTableProps) {
  const [page, setPage] = useState(1);
  const [loadingRun, setLoadingRun] = useState<string | null>(null);
  const now = useNow();
  const queryClient = useQueryClient();
  const { cancel } = useCancelPipelineRun();
  const { rerun } = useRerunPipelineRun();

  const totalPages = Math.max(1, Math.ceil(runs.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  const paginatedRuns = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return runs.slice(start, start + pageSize);
  }, [runs, currentPage, pageSize]);

  const handleCancel = async (e: React.MouseEvent, pr: PipelineRun) => {
    e.stopPropagation();
    const runKey = `${pr.metadata.namespace}/${pr.metadata.name}`;
    setLoadingRun(runKey);
    try {
      await cancel(pr.metadata.namespace, pr.metadata.name);
      await queryClient.invalidateQueries();
    } catch {
      // error handled
    } finally {
      setLoadingRun(null);
    }
  };

  const handleRerun = async (e: React.MouseEvent, pr: PipelineRun) => {
    e.stopPropagation();
    const runKey = `${pr.metadata.namespace}/${pr.metadata.name}`;
    setLoadingRun(runKey);
    try {
      await rerun(pr.metadata.namespace, pr);
      await queryClient.invalidateQueries();
    } catch {
      // error handled
    } finally {
      setLoadingRun(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Responsive table container adhering to MWG responsive table guidelines */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Tekton PipelineRuns directory"
        className="table-wrapper rounded-lg border border-border bg-card/60 backdrop-blur overflow-x-auto shadow-xs"
      >
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-muted-foreground font-medium">
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">PipelineRun & Namespace</th>
              <th className="py-3 px-4">Pipeline</th>
              <th className="py-3 px-4">Commit / SCM Trigger</th>
              <th className="py-3 px-4">Tasks</th>
              <th className="py-3 px-4">Duration</th>
              <th className="py-3 px-4">Started</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {paginatedRuns.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-muted-foreground">
                  No PipelineRuns match current filters.
                </td>
              </tr>
            ) : (
              paginatedRuns.map((pr) => {
                const status = getPipelineRunStatus(pr);
                const pipelineName = getPipelineName(pr);
                const git = getGitMetadata(pr);
                const duration = durationMs(pr.status?.startTime, pr.status?.completionTime, now);
                const counts = parseTaskCounts(pr.status?.conditions?.[0]?.message);

                return (
                  <tr
                    key={`${pr.metadata.namespace}/${pr.metadata.name}`}
                    onClick={() => onSelectRun(pr.metadata.namespace, pr.metadata.name)}
                    className="hover:bg-muted/30 cursor-pointer transition-colors group"
                  >
                    {/* Status */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={status} size="sm" />
                    </td>

                    {/* Name & Namespace */}
                    <td className="py-3 px-4 font-mono">
                      <div className="font-semibold text-foreground group-hover:text-primary transition-colors">
                        {pr.metadata.name}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        ns: {pr.metadata.namespace}
                      </div>
                    </td>

                    {/* Pipeline Spec */}
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Workflow className="w-3.5 h-3.5 text-primary opacity-70" />
                        <span>{pipelineName}</span>
                      </div>
                    </td>

                    {/* Git Commit / SCM Trigger */}
                    <td className="py-3 px-4 max-w-xs">
                      {git.sha || git.branch || git.author ? (
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-300">
                            {git.sha && (
                              <div className="flex items-center gap-1">
                                <GitCommitHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                <span className="font-semibold text-primary">{shortSha(git.sha)}</span>
                              </div>
                            )}
                            {git.branch && (
                              <span className="flex items-center gap-0.5 text-muted-foreground text-[10px]">
                                <GitBranch className="w-3 h-3" />
                                {git.branch.replace('refs/heads/', '')}
                              </span>
                            )}
                          </div>
                          {git.repoName && (
                            <div className="text-[10px] font-mono text-zinc-400 truncate">
                              repo: {git.repoName}
                            </div>
                          )}
                          {git.message && (
                            <div className="text-[11px] text-muted-foreground truncate" title={git.message}>
                              {git.message}
                            </div>
                          )}
                          {git.author && (
                            <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                              <User className="w-3 h-3 opacity-60" />
                              <span>{git.author}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-[11px] italic">No Git trigger</span>
                      )}
                    </td>

                    {/* Task Progress */}
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px]">
                      {counts ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-emerald-400">{counts.completed} ok</span>
                          {counts.failed > 0 && (
                            <span className="text-rose-400">/ {counts.failed} fail</span>
                          )}
                          {counts.incomplete > 0 && (
                            <span className="text-sky-400">/ {counts.incomplete} run</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>

                    {/* Duration */}
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-zinc-300">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{formatDuration(duration)}</span>
                      </div>
                    </td>

                    {/* Relative Start Time */}
                    <td className="py-3 px-4 whitespace-nowrap text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Radio className="w-3 h-3 opacity-40 text-primary" />
                        <span>{formatRelative(pr.status?.startTime ?? pr.metadata.creationTimestamp, now)}</span>
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {status === 'Running' || status === 'Pending' ? (
                          <Button
                            variant="ghost"
                            size="iconSm"
                            disabled={loadingRun === `${pr.metadata.namespace}/${pr.metadata.name}`}
                            onClick={(e) => handleCancel(e, pr)}
                            className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                            title="Cancel PipelineRun"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </Button>
                        ) : null}

                        <Button
                          variant="ghost"
                          size="iconSm"
                          disabled={loadingRun === `${pr.metadata.namespace}/${pr.metadata.name}`}
                          onClick={(e) => handleRerun(e, pr)}
                          className="text-sky-400 hover:text-sky-300 hover:bg-sky-500/10"
                          title="Rerun Pipeline"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-2 text-xs text-muted-foreground">
          <div>
            Showing {(currentPage - 1) * pageSize + 1} to{' '}
            {Math.min(currentPage * pageSize, runs.length)} of {runs.length} runs
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="iconSm"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </Button>
            <span className="px-2">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="iconSm"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
