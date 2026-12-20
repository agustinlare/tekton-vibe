import { useState, useRef, useEffect, useMemo, memo } from 'react';
import { WrapText, Copy, ArrowDownToLine, Check, Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { parseAnsi } from '@/lib/ansi';
import { cn } from '@/lib/utils';

interface AnsiTerminalProps {
  rawLog?: string;
  isLoading?: boolean;
  isStreaming?: boolean;
  stepName?: string;
  className?: string;
}

const LogLine = memo(function LogLine({ line, index }: { line: string; index: number }) {
  const spans = useMemo(() => parseAnsi(line), [line]);

  return (
    <div className="log-line flex items-start hover:bg-white/[0.03] transition-colors py-0.5 px-2">
      <span className="w-10 shrink-0 text-right pr-3 select-none text-zinc-600 font-mono text-[11px] leading-relaxed">
        {index + 1}
      </span>
      <div className="flex-1 font-mono text-xs leading-relaxed break-all select-text whitespace-pre-wrap">
        {spans.map((s, i) => (
          <span
            key={i}
            className={cn(
              s.color ?? 'text-zinc-300',
              s.bgColor,
              s.bold && 'font-bold',
              s.dim && 'opacity-60',
              s.italic && 'italic',
              s.underline && 'underline'
            )}
          >
            {s.text}
          </span>
        ))}
      </div>
    </div>
  );
});

export function AnsiTerminal({
  rawLog = '',
  isLoading = false,
  isStreaming = false,
  stepName,
  className,
}: AnsiTerminalProps) {
  const [wrap, setWrap] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => {
    if (!rawLog) return [];
    return rawLog.split(/\r?\n/);
  }, [rawLog]);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines, autoScroll]);

  const handleCopy = async () => {
    if (!rawLog) return;
    try {
      await navigator.clipboard.writeText(rawLog);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    if (!rawLog) return;
    const blob = new Blob([rawLog], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${stepName ?? 'step'}-logs.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={cn('flex flex-col h-full bg-[#0d1117] rounded-lg border border-border overflow-hidden', className)}>
      {/* Terminal Toolbar */}
      <div className="flex items-center justify-between px-3 py-2 bg-zinc-900/80 border-b border-border/60 text-xs">
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5 mr-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block" />
          </div>
          <span className="font-mono text-xs text-zinc-400 font-medium">
            {stepName ? `container: ${stepName}` : 'terminal output'}
          </span>
          {isStreaming && (
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 text-[10px] font-mono border border-sky-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
              STREAMING
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => setWrap(!wrap)}
            className={cn('text-zinc-400 hover:text-zinc-200', wrap && 'bg-zinc-800 text-zinc-100')}
            title={wrap ? 'Disable line wrap' : 'Enable line wrap'}
          >
            <WrapText className="w-3.5 h-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => setAutoScroll(!autoScroll)}
            className={cn('text-zinc-400 hover:text-zinc-200', autoScroll && 'bg-zinc-800 text-sky-400')}
            title={autoScroll ? 'Autoscroll active' : 'Autoscroll paused'}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="iconSm"
            onClick={handleCopy}
            className="text-zinc-400 hover:text-zinc-200"
            title="Copy logs"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </Button>

          <Button
            variant="ghost"
            size="iconSm"
            onClick={handleDownload}
            className="text-zinc-400 hover:text-zinc-200"
            title="Download log file"
          >
            <Download className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Terminal Content Body */}
      <div
        ref={scrollRef}
        className={cn(
          'flex-1 overflow-auto p-2 font-mono text-xs select-text',
          !wrap && 'whitespace-pre overflow-x-auto'
        )}
      >
        {isLoading && lines.length === 0 ? (
          <div className="flex items-center justify-center h-36 text-zinc-500 text-xs">
            Loading container output...
          </div>
        ) : lines.length === 0 ? (
          <div className="flex items-center justify-center h-36 text-zinc-600 text-xs">
            No logs available for this step yet.
          </div>
        ) : (
          lines.map((line, idx) => <LogLine key={idx} line={line} index={idx} />)
        )}
      </div>
    </div>
  );
}
