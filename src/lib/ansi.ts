export interface AnsiSpan {
  text: string;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

const ANSI_COLORS: Record<number, string> = {
  30: 'text-zinc-500',
  31: 'text-rose-400',
  32: 'text-emerald-400',
  33: 'text-amber-300',
  34: 'text-sky-400',
  35: 'text-fuchsia-400',
  36: 'text-cyan-300',
  37: 'text-zinc-200',
  90: 'text-zinc-500',
  91: 'text-rose-300',
  92: 'text-emerald-300',
  93: 'text-amber-200',
  94: 'text-sky-300',
  95: 'text-fuchsia-300',
  96: 'text-cyan-200',
  97: 'text-white',
};

const ANSI_BG_COLORS: Record<number, string> = {
  40: 'bg-zinc-900',
  41: 'bg-rose-950/70',
  42: 'bg-emerald-950/70',
  43: 'bg-amber-950/70',
  44: 'bg-sky-950/70',
  45: 'bg-fuchsia-950/70',
  46: 'bg-cyan-950/70',
  47: 'bg-zinc-700',
};

/**
 * Parses ANSI escape sequences into React-safe tokenized spans without any raw HTML injection.
 */
export function parseAnsi(text: string): AnsiSpan[] {
  const result: AnsiSpan[] = [];
  const regex = /\u001b\[([0-9;]*)m/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  let currentColor: string | undefined;
  let currentBgColor: string | undefined;
  let isBold = false;
  let isDim = false;
  let isItalic = false;
  let isUnderline = false;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result.push({
        text: text.slice(lastIndex, match.index),
        color: currentColor,
        bgColor: currentBgColor,
        bold: isBold,
        dim: isDim,
        italic: isItalic,
        underline: isUnderline,
      });
    }

    const codes = match[1] ? match[1].split(';').map(Number) : [0];
    for (const code of codes) {
      if (code === 0) {
        currentColor = undefined;
        currentBgColor = undefined;
        isBold = false;
        isDim = false;
        isItalic = false;
        isUnderline = false;
      } else if (code === 1) {
        isBold = true;
      } else if (code === 2) {
        isDim = true;
      } else if (code === 3) {
        isItalic = true;
      } else if (code === 4) {
        isUnderline = true;
      } else if (ANSI_COLORS[code]) {
        currentColor = ANSI_COLORS[code];
      } else if (ANSI_BG_COLORS[code]) {
        currentBgColor = ANSI_BG_COLORS[code];
      }
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    result.push({
      text: text.slice(lastIndex),
      color: currentColor,
      bgColor: currentBgColor,
      bold: isBold,
      dim: isDim,
      italic: isItalic,
      underline: isUnderline,
    });
  }

  return result;
}
