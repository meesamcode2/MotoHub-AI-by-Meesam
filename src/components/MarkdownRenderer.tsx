import React from 'react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function isSafeHref(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: **bold**, *italic*, `code`, [label](url)
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-zinc-100">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic text-zinc-200">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="font-mono text-[0.84em] px-1.5 py-0.5 rounded bg-zinc-800/90 text-red-300 border border-zinc-700/60"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const [, label, rawUrl] = linkMatch;
        if (isSafeHref(rawUrl)) {
          nodes.push(
            <a
              key={key}
              href={rawUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-red-400 underline underline-offset-2 hover:text-red-300 transition-colors"
            >
              {label}
            </a>,
          );
        } else {
          nodes.push(label);
        }
      } else {
        nodes.push(token);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function MarkdownRenderer({ content, className = '' }: MarkdownRendererProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      const lang = trimmed.slice(3).trim();
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <div
          key={`code-${blockIdx++}`}
          className="my-3 rounded-lg bg-[#0c0c0f] border border-zinc-800 overflow-hidden"
        >
          {lang && (
            <div className="px-3 py-1.5 text-[11px] font-mono text-zinc-400 border-b border-zinc-800/80 bg-zinc-900/50">
              {lang}
            </div>
          )}
          <pre className="p-3 overflow-x-auto text-xs font-mono text-zinc-200 leading-relaxed">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>,
      );
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2; // Skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }

      const key = `table-${blockIdx++}`;
      blocks.push(
        <div key={key} className="my-3 overflow-x-auto rounded-lg border border-zinc-800 bg-[#0d0d11]">
          <table className="w-full text-left border-collapse text-[13px] min-w-[440px]">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-900/80">
                {headers.map((header, hIdx) => (
                  <th
                    key={`${key}-h-${hIdx}`}
                    className="px-3.5 py-2.5 font-semibold text-zinc-100 whitespace-nowrap"
                  >
                    {renderInline(header, `${key}-th-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {rows.map((row, rIdx) => (
                <tr key={`${key}-r-${rIdx}`} className="hover:bg-zinc-800/35 transition-colors">
                  {headers.map((_, cIdx) => {
                    const cellText = row[cIdx] ?? '';
                    const isNumeric = /^[\sPKR$Rs.,0-9%–-]+$/.test(cellText) && /\d/.test(cellText);
                    return (
                      <td
                        key={`${key}-c-${rIdx}-${cIdx}`}
                        className={`px-3.5 py-2.5 text-zinc-300 align-top ${
                          isNumeric ? 'font-mono text-[12.5px] tabular-nums whitespace-nowrap' : ''
                        }`}
                      >
                        {renderInline(cellText, `${key}-td-${rIdx}-${cIdx}`)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `h-${blockIdx++}`;
      const classes =
        level === 1
          ? 'text-lg font-semibold text-white mt-4 mb-2'
          : level === 2
            ? 'text-base font-semibold text-white mt-3.5 mb-1.5'
            : 'text-sm font-semibold text-zinc-100 mt-3 mb-1';
      blocks.push(
        <div key={key} className={classes}>
          {renderInline(text, key)}
        </div>,
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${blockIdx++}`} className="my-3 border-zinc-800" />);
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      const key = `ul-${blockIdx++}`;
      blocks.push(
        <ul key={key} className="my-2 space-y-1.5 pl-4 list-disc marker:text-red-500/80 text-zinc-200">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`} className="leading-relaxed">
              {renderInline(item, `${key}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      const key = `ol-${blockIdx++}`;
      blocks.push(
        <ol key={key} className="my-2 space-y-1.5 pl-5 list-decimal marker:text-zinc-400 text-zinc-200">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`} className="leading-relaxed">
              {renderInline(item, `${key}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const key = `bq-${blockIdx++}`;
      blocks.push(
        <blockquote
          key={key}
          className="my-2.5 px-3.5 py-2 rounded-md bg-zinc-900/70 border border-zinc-800 text-zinc-300 text-sm italic"
        >
          {renderInline(quoteLines.join(' '), key)}
        </blockquote>,
      );
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i].trim();
      if (
        !current ||
        current.startsWith('```') ||
        current.startsWith('#') ||
        current.startsWith('>') ||
        /^[-*•]\s+/.test(current) ||
        /^\d+\.\s+/.test(current) ||
        (current.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(current);
      i++;
    }

    const key = `p-${blockIdx++}`;
    blocks.push(
      <p key={key} className="my-1.5 leading-relaxed text-zinc-200">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={`${key}-${idx}`}>
            {renderInline(pl, `${key}-l-${idx}`)}
            {idx < paraLines.length - 1 && <br />}
          </React.Fragment>
        ))}
      </p>,
    );
  }

  return <div className={`text-[14.5px] break-words ${className}`}>{blocks}</div>;
}
