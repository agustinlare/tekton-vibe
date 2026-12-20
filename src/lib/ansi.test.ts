import { describe, expect, it } from 'vitest';
import { parseAnsi } from './ansi';

describe('parseAnsi', () => {
  it('returns plain text as a single unstyled span', () => {
    expect(parseAnsi('hello world')).toEqual([
      {
        text: 'hello world',
        color: undefined,
        bgColor: undefined,
        bold: false,
        dim: false,
        italic: false,
        underline: false,
      },
    ]);
    expect(parseAnsi('')).toEqual([]);
  });

  it('parses SGR colors, styles, and resets', () => {
    const spans = parseAnsi('\u001b[1;32mPASS\u001b[0m done \u001b[31mERR');
    expect(spans).toEqual([
      {
        text: 'PASS',
        color: 'text-emerald-400',
        bgColor: undefined,
        bold: true,
        dim: false,
        italic: false,
        underline: false,
      },
      {
        text: ' done ',
        color: undefined,
        bgColor: undefined,
        bold: false,
        dim: false,
        italic: false,
        underline: false,
      },
      {
        text: 'ERR',
        color: 'text-rose-400',
        bgColor: undefined,
        bold: false,
        dim: false,
        italic: false,
        underline: false,
      },
    ]);
  });

  it('keeps HTML-like characters as plain text', () => {
    const spans = parseAnsi('\u001b[33m<script>alert(1)</script>\u001b[0m');
    expect(spans[0]?.text).toBe('<script>alert(1)</script>');
  });
});
