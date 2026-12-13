import { Check, Copy, Download, FileJson, Printer } from 'lucide-react';
import { useState } from 'react';

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const escape = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  };
  return [
    headers.map(escape).join(','),
    ...rows.map((row) => row.map(escape).join(',')),
  ].join('\n');
}

export function ExportActions({
  filePrefix,
  jsonPayload,
  csvHeaders,
  csvRows,
  copyText,
  showPrint = true,
}: {
  filePrefix: string;
  jsonPayload: unknown;
  csvHeaders?: string[];
  csvRows?: (string | number | boolean | null | undefined)[][];
  copyText?: string;
  showPrint?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!copyText) return;
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      {csvHeaders && csvRows && (
        <button
          type="button"
          onClick={() =>
            downloadTextFile(
              `${filePrefix}.csv`,
              toCsv(csvHeaders, csvRows),
              'text/csv;charset=utf-8',
            )
          }
          className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      )}
      <button
        type="button"
        onClick={() =>
          downloadTextFile(
            `${filePrefix}.json`,
            JSON.stringify(jsonPayload, null, 2),
            'application/json;charset=utf-8',
          )
        }
        className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs"
      >
        <FileJson className="h-3.5 w-3.5" />
        Export JSON
      </button>
      {copyText && (
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-success" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy
            </>
          )}
        </button>
      )}
      {showPrint && (
        <button
          type="button"
          onClick={() => window.print()}
          className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs"
        >
          <Printer className="h-3.5 w-3.5" />
          Print / PDF
        </button>
      )}
    </div>
  );
}
