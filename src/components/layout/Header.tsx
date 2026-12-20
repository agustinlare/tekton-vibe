import { Workflow, Database, Server, RefreshCw } from 'lucide-react';
import { useDataSource } from '@/api/DataSourceProvider';
import { Button } from '@/components/ui/Button';

interface HeaderProps {
  onGoHome?: () => void;
}

export function Header({ onGoHome }: HeaderProps) {
  const { kind, setKind, pushActive, liveMode } = useDataSource();

  return (
    <header className="flex items-center justify-between px-6 py-3.5 bg-card/80 backdrop-blur border-b border-border z-20">
      {/* Brand logo & title */}
      <div
        className="flex items-center gap-2.5 cursor-pointer select-none"
        onClick={onGoHome}
      >
        <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
          <Workflow className="w-4 h-4" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight text-foreground">tekton-vibe</span>
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
              v1
            </span>
          </div>
          <div className="text-[11px] text-muted-foreground leading-none">
            Cloud Native Pipeline Inspector
          </div>
        </div>
      </div>

      {/* Connection & Data Source Switcher */}
      <div className="flex items-center gap-3">
        {/* Stream indicator */}
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground font-mono bg-muted/30 px-2.5 py-1 rounded-md border border-border/50">
          <span
            className={`w-2 h-2 rounded-full ${
              pushActive
                ? 'bg-emerald-400 animate-pulse'
                : 'bg-sky-400 animate-pulse'
            }`}
          />
          <span className="capitalize">{pushActive ? 'watch stream' : `${liveMode}`}</span>
        </div>

        {/* Source Toggle */}
        <div className="flex items-center bg-muted/60 p-1 rounded-lg border border-border text-xs">
          <button
            onClick={() => setKind('mock')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
              kind === 'mock'
                ? 'bg-card text-foreground shadow-xs font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Database className="w-3.5 h-3.5 text-amber-400" />
            <span>Mock Engine</span>
          </button>

          <button
            onClick={() => setKind('kube')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
              kind === 'kube'
                ? 'bg-card text-foreground shadow-xs font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Server className="w-3.5 h-3.5 text-sky-400" />
            <span>Kube REST</span>
          </button>
        </div>

        <Button
          variant="outline"
          size="iconSm"
          onClick={() => window.location.reload()}
          title="Reload window"
          className="text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </Button>
      </div>
    </header>
  );
}
