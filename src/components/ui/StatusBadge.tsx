import {
  CircleCheck,
  CircleX,
  LoaderCircle,
  Clock,
  Ban,
  CircleDashed,
  SkipForward,
} from 'lucide-react';
import type { RunStatus } from '@/lib/tekton';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

interface StatusBadgeProps {
  status: RunStatus;
  showIcon?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, showIcon = true, className, size = 'sm' }: StatusBadgeProps) {
  const iconClass = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  switch (status) {
    case 'Succeeded':
      return (
        <Badge variant="success" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <CircleCheck className={cn(iconClass, 'text-emerald-400')} />}
          <span>Succeeded</span>
        </Badge>
      );
    case 'Failed':
      return (
        <Badge variant="failed" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <CircleX className={cn(iconClass, 'text-rose-400')} />}
          <span>Failed</span>
        </Badge>
      );
    case 'Running':
      return (
        <Badge variant="running" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <LoaderCircle className={cn(iconClass, 'text-sky-400 animate-spin')} />}
          <span>Running</span>
        </Badge>
      );
    case 'Pending':
      return (
        <Badge variant="pending" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <Clock className={cn(iconClass, 'text-amber-400')} />}
          <span>Pending</span>
        </Badge>
      );
    case 'Cancelled':
      return (
        <Badge variant="cancelled" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <Ban className={cn(iconClass, 'text-zinc-400')} />}
          <span>Cancelled</span>
        </Badge>
      );
    case 'Skipped':
      return (
        <Badge variant="skipped" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <SkipForward className={cn(iconClass, 'text-zinc-500')} />}
          <span>Skipped</span>
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className={cn(className, size === 'md' && 'px-2.5 py-1 text-xs')}>
          {showIcon && <CircleDashed className={cn(iconClass, 'text-zinc-400')} />}
          <span>{status}</span>
        </Badge>
      );
  }
}
