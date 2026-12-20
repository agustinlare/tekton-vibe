import { useState, useMemo } from 'react';
import { usePipelineRuns } from '@/hooks/useTekton';
import { useHashRoute } from '@/hooks/useHashRoute';
import { Header } from '@/components/layout/Header';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { PipelineRunTable } from '@/components/dashboard/PipelineRunTable';
import { PipelineRunDetailView } from '@/components/dashboard/PipelineRunDetailView';
import { getPipelineRunStatus, getGitMetadata, getPipelineName } from '@/lib/tekton';

export function App() {
  const [route, navigate] = useHashRoute();
  const [selectedNamespace, setSelectedNamespace] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const { data: runs = [], isLoading, error } = usePipelineRuns(selectedNamespace || undefined);

  // Extract distinct namespaces for the filter dropdown
  const namespaces = useMemo(() => {
    const set = new Set<string>();
    runs.forEach((r) => set.add(r.metadata.namespace));
    return Array.from(set).sort();
  }, [runs]);

  // Filter runs by search, namespace, status and sort descending by start/creation time
  const filteredRuns = useMemo(() => {
    const list = runs.filter((r) => {
      if (selectedNamespace && r.metadata.namespace !== selectedNamespace) return false;
      if (selectedStatus && getPipelineRunStatus(r) !== selectedStatus) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const git = getGitMetadata(r);
        const name = r.metadata.name.toLowerCase();
        const pName = getPipelineName(r).toLowerCase();
        const author = git.author?.toLowerCase() ?? '';
        const msg = git.message?.toLowerCase() ?? '';
        const sha = git.sha?.toLowerCase() ?? '';

        const match =
          name.includes(q) ||
          pName.includes(q) ||
          author.includes(q) ||
          msg.includes(q) ||
          sha.includes(q);

        if (!match) return false;
      }

      return true;
    });

    // Ordenar descendentemente por tiempo de inicio o fecha de creación
    return list.sort((a, b) => {
      const timeA = Date.parse(a.status?.startTime ?? a.metadata.creationTimestamp ?? '') || 0;
      const timeB = Date.parse(b.status?.startTime ?? b.metadata.creationTimestamp ?? '') || 0;
      return timeB - timeA;
    });
  }, [runs, selectedNamespace, selectedStatus, searchQuery]);

  const hasFilters = Boolean(selectedNamespace || selectedStatus || searchQuery);

  const resetFilters = () => {
    setSelectedNamespace('');
    setSelectedStatus('');
    setSearchQuery('');
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-background text-foreground">
      <Header onGoHome={() => navigate({ name: 'dashboard' })} />

      <main className="flex-1 overflow-hidden relative">
        {route.name === 'dashboard' ? (
          <div className="h-full overflow-auto p-6 flex flex-col gap-5 max-w-7xl mx-auto">
            {/* Header info */}
            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-bold tracking-tight">PipelineRuns</h1>
              <p className="text-xs text-muted-foreground">
                Inspect, observe, and debug Kubernetes Tekton Pipelines in real-time.
              </p>
            </div>

            {/* Filter bar */}
            <FilterBar
              namespaces={namespaces}
              selectedNamespace={selectedNamespace}
              onSelectNamespace={setSelectedNamespace}
              selectedStatus={selectedStatus}
              onSelectStatus={setSelectedStatus}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onReset={resetFilters}
              hasFilters={hasFilters}
            />

            {/* Table */}
            {isLoading && runs.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">
                Fetching PipelineRuns from cluster...
              </div>
            ) : error ? (
              <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
                Failed to load PipelineRuns. Ensure the API proxy or mock engine is reachable.
              </div>
            ) : (
              <PipelineRunTable
                runs={filteredRuns}
                onSelectRun={(namespace, pipelineRun) =>
                  navigate({ name: 'pipelinerun', namespace, pipelineRun })
                }
              />
            )}
          </div>
        ) : (
          <PipelineRunDetailView
            namespace={route.namespace}
            pipelineRunName={route.pipelineRun}
            initialTaskName={route.task}
            initialStepIndex={route.step ? parseInt(route.step, 10) : undefined}
            onBack={() => navigate({ name: 'dashboard' })}
            onSelectTask={(task) =>
              navigate(
                {
                  name: 'pipelinerun',
                  namespace: route.namespace,
                  pipelineRun: route.pipelineRun,
                  task,
                },
                { replace: true }
              )
            }
          />
        )}
      </main>
    </div>
  );
}
