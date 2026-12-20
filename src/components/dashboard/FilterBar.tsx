import { Search, FunnelX } from 'lucide-react';
import type { RunStatus } from '@/lib/tekton';
import { RUN_STATUSES } from '@/lib/tekton';
import { Button } from '@/components/ui/Button';

interface FilterBarProps {
  namespaces: string[];
  selectedNamespace: string;
  onSelectNamespace: (ns: string) => void;
  selectedStatus: string;
  onSelectStatus: (st: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onReset: () => void;
  hasFilters: boolean;
}

export function FilterBar({
  namespaces,
  selectedNamespace,
  onSelectNamespace,
  selectedStatus,
  onSelectStatus,
  searchQuery,
  onSearchChange,
  onReset,
  hasFilters,
}: FilterBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-card/60 backdrop-blur rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
        {/* Search Input */}
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Filter runs, commits, authors..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full bg-background/80 border border-input rounded-md pl-9 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Namespace selector */}
        <select
          value={selectedNamespace}
          onChange={(e) => onSelectNamespace(e.target.value)}
          aria-label="Filter by Namespace"
          className="bg-background/80 border border-input rounded-md px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">All Namespaces</option>
          {namespaces.map((ns) => (
            <option key={ns} value={ns}>
              {ns}
            </option>
          ))}
        </select>

        {/* Status Filter */}
        <select
          value={selectedStatus}
          onChange={(e) => onSelectStatus(e.target.value)}
          aria-label="Filter by Status"
          className="bg-background/80 border border-input rounded-md px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">All Statuses</option>
          {RUN_STATUSES.map((st: RunStatus) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="text-xs text-muted-foreground hover:text-foreground h-8"
          >
            <FunnelX className="w-3.5 h-3.5 mr-1" />
            Reset
          </Button>
        )}
      </div>
    </div>
  );
}
