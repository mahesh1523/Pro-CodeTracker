import { useState } from 'react';
import { X, Upload, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api';

export function BulkImportModal({ open, remainingSlots, onClose, onImported }) {
  const [text, setText] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  if (!open) return null;

  const parseLines = (raw) => {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    return lines.map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      if (parts.length === 1) {
        return { codolioUrl: parts[0] };
      }
      if (/codolio\.com/i.test(parts[1]) && !/codolio\.com/i.test(parts[0])) {
        return {
          name: parts[0] || undefined,
          codolioUrl: parts[1],
          rollNo: parts[2] || null,
          department: parts[3] || null,
          year: parts[4] || null,
        };
      }
      return {
        codolioUrl: parts[0],
        name: parts[1] || undefined,
        rollNo: parts[2] || null,
        department: parts[3] || null,
        year: parts[4] || null,
      };
    });
  };

  const handleImport = async () => {
    setError('');
    setResult(null);
    const entries = parseLines(text);
    if (entries.length === 0) {
      setError('Paste at least one Codolio profile link.');
      return;
    }

    setImporting(true);
    try {
      const res = await api.post('/api/students/bulk', { entries: entries.slice(0, 67) });
      setResult(res);
      if (res.addedCount > 0) {
        onImported(res);
      }
    } catch (err) {
      setError(err.message || 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  const previewCount = parseLines(text).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Bulk Import Students</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {remainingSlots} slot{remainingSlots === 1 ? '' : 's'} remaining out of 67 maximum.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
            <p className="font-medium text-slate-700">Accepted formats (one student per line):</p>
            <p className="font-mono">https://codolio.com/profile/username</p>
            <p className="font-mono">Name, https://codolio.com/profile/username, RollNo, Dept, Year</p>
            <p className="text-slate-500 pt-1">
              After importing, run <span className="font-medium">Sync All</span> in Sync Center to extract LeetCode &amp; CodeChef IDs from each Codolio link.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <textarea
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Aarav Verma, https://codolio.com/profile/aarav_v, 22CS01, CSE-A, 2026\nhttps://codolio.com/profile/meera_k`}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-mono leading-relaxed focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">{previewCount} line(s) detected</span>
            {previewCount > remainingSlots && (
              <span className="text-amber-700 font-medium">
                Only first {remainingSlots} new students can fit within the 67-student cap.
              </span>
            )}
          </div>

          {result && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Added {result.addedCount} student(s) · Now {result.enrolledCount}/67 enrolled
              </div>
              {result.skippedCount > 0 && (
                <div className="space-y-1 text-amber-800">
                  <p className="flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Skipped {result.skippedCount}:
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5 text-[11px] max-h-24 overflow-y-auto">
                    {result.skipped.map((s, idx) => (
                      <li key={idx}>
                        <span className="font-mono">{s.input}</span> — {s.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={importing || remainingSlots <= 0 || previewCount === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Import Students
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
