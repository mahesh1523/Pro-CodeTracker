import { useState, useEffect } from 'react';
import { X, Search, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api';

export function StudentModal({ open, student, onClose, onSaved }) {
  const isEdit = Boolean(student);
  const [name, setName] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [codolioUrl, setCodolioUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [autoSync, setAutoSync] = useState(true);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setLookupResult(null);
    if (student) {
      setName(student.name || '');
      setRollNo(student.rollNo || '');
      setDepartment(student.department || '');
      setYear(student.year || '');
      setCodolioUrl(student.codolioUrl || '');
      setNotes(student.notes || '');
      setAutoSync(false);
    } else {
      setName('');
      setRollNo('');
      setDepartment('');
      setYear('');
      setCodolioUrl('');
      setNotes('');
      setAutoSync(true);
    }
  }, [open, student]);

  if (!open) return null;

  const handleLookup = async () => {
    if (!codolioUrl.trim()) {
      setError('Enter a Codolio profile link first.');
      return;
    }
    setError('');
    setLookupLoading(true);
    setLookupResult(null);
    try {
      const data = await api.post('/api/codolio/lookup', { url: codolioUrl.trim() });
      setLookupResult(data);
      if (data.codolioUrl) setCodolioUrl(data.codolioUrl);
      if (!name && data.displayName) setName(data.displayName);
    } catch (err) {
      setError(err.message || 'Codolio lookup failed.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        rollNo: rollNo.trim() || null,
        department: department.trim() || null,
        year: year.trim() || null,
        codolioUrl: codolioUrl.trim(),
        notes: notes.trim() || null,
        ...(isEdit ? {} : { autoSync }),
      };

      if (isEdit) {
        await api.put(`/api/students/${student.id}`, payload);
      } else {
        await api.post('/api/students', payload);
      }
      onSaved(isEdit ? 'Student updated.' : autoSync ? 'Student added and synced from Codolio link.' : 'Student added.');
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save student.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {isEdit ? 'Edit Student' : 'Add Student via Codolio Link'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracks LeetCode &amp; CodeChef IDs found in the Codolio profile.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Codolio Profile Link (optional)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={codolioUrl}
                onChange={(e) => setCodolioUrl(e.target.value)}
                placeholder="https://codolio.com/profile/username (leave blank if none)"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="button"
                onClick={handleLookup}
                disabled={lookupLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {lookupLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                Check Link
              </button>
            </div>
          </div>

          {lookupResult && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                lookupResult.status === 'resolved'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {lookupResult.status === 'resolved' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <p className="font-semibold">{lookupResult.note}</p>
                <div className="flex items-center gap-3 text-[11px] font-mono flex-wrap">
                  <span>
                    LeetCode: <strong>{lookupResult.handles?.leetcode || 'Missing'}</strong>
                  </span>
                  <span>
                    CodeChef: <strong>{lookupResult.handles?.codechef || 'Missing'}</strong>
                  </span>
                  <span>
                    Codeforces: <strong>{lookupResult.handles?.codeforces || 'Missing'}</strong>
                  </span>
                  <span>
                    AtCoder: <strong>{lookupResult.handles?.atcoder || 'Missing'}</strong>
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Verma"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number</label>
              <input
                type="text"
                value={rollNo}
                onChange={(e) => setRollNo(e.target.value)}
                placeholder="22CS041"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department / Section</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="CSE-A"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Year / Batch</label>
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2026"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Admin Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes visible only to admin..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {!isEdit && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              Immediately resolve LeetCode &amp; CodeChef IDs from Codolio and sync available stats
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isEdit ? 'Save Changes' : saving ? 'Adding & Syncing...' : 'Add Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
