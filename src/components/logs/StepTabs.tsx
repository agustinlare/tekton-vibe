import { Layers } from 'lucide-react';
import type { StepState } from '@/types/tekton';
import { getStepStatus, stepTimes } from '@/lib/tekton';
import { formatDuration, durationMs } from '@/lib/format';
import { useNow } from '@/hooks/useNow';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/utils';

interface StepTabsProps {
  steps: StepState[];
  activeStepIndex: number;
  onSelectStep: (index: number) => void;
  className?: string;
}

export function StepTabs({ steps, activeStepIndex, onSelectStep, className }: StepTabsProps) {
  const now = useNow();

  return (
    <div className={cn('flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none', className)}>
      {steps.map((step, idx) => {
        const status = getStepStatus(step);
        const { start, end } = stepTimes(step);
        const duration = durationMs(start, end, now);
        const isSelected = idx === activeStepIndex;

        return (
          <button
            key={step.name}
            onClick={() => onSelectStep(idx)}
            className={cn(
              'group flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium border transition-all shrink-0',
              isSelected
                ? 'bg-zinc-800 border-zinc-600 text-zinc-100 shadow-xs'
                : 'bg-zinc-900/60 border-border/60 text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
            )}
          >
            <Layers className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
            <span className="font-mono">{step.name}</span>
            <StatusBadge status={status} size="sm" showIcon />
            {duration !== undefined && (
              <span className="text-[10px] text-zinc-500 font-mono">
                {formatDuration(duration)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
