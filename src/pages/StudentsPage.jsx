import { useEffect, useState } from 'react';
import {
  Plus,
  Upload,
  Search,
  RefreshCw,
  Edit3,
  Trash2,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { api } from '../api';
import { SyncStatusBadge } from '../components/Badges';
import { StudentModal } from '../components/StudentModal';
import { BulkImportModal } from '../components/BulkImportModal';

export function StudentsPage({ onSelectStudent, onNotify }) {
  const [data, setData] = useState({ count: 0, maxStudents: 67, students: [], departments: [], years: [] });
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [syncingId, setSyncingId] = useState(null);
  const [retryingLimited, setRetryingLimited] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/students');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (s, e) => {
    e.stopPropagation();
    if (!window.confirm(`Remove "${s.name}" and all their synced history from the tracker?`)) return;
    try {
      await api.del(`/api/students/${s.id}`);
      onNotify?.(`Removed ${s.name}.`);
      await load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  };

  const handleSyncOne = async (s, e) => {
    e.stopPropagation();
    setSyncingId(s.id);
    try {
      await api.post(`/api/students/${s.id}/sync`, { resolveCodolio: true });
      onNotify?.(`Synced ${s.name}.`);
      await load();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const filtered = data.students.filter((s) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      (s.rollNo || '').toLowerCase().includes(q) ||
      (s.department || '').toLowerCase().includes(q) ||
      (s.codolioKey || '').toLowerCase().includes(q) ||
      (s.leetcodeUsername || '').toLowerCase().includes(q) ||
      (s.codechefUsername || '').toLowerCase().includes(q) ||
      (s.codeforcesHandle || '').toLowerCase().includes(q) ||
      (s.atcoderHandle || '').toLowerCase().includes(q)
    );
  });

  const remainingSlots = Math.max(0, data.maxStudents - data.count);
  const lcSyncedCount = data.students.filter((s) => s.profiles?.leetcode?.status === 'ok').length;
  const ccSyncedCount = data.students.filter((s) => s.profiles?.codechef?.status === 'ok').length;
  const cfSyncedCount = data.students.filter((s) => s.profiles?.codeforces?.status === 'ok').length;
  const acSyncedCount = data.students.filter((s) => s.profiles?.atcoder?.status === 'ok').length;
  const rateLimitedStudentsCount = data.students.filter((s) =>
    ['leetcode', 'codechef', 'codeforces', 'atcoder'].some((p) =>
      ['rate_limited', 'error', 'blocked'].includes(s.profiles?.[p]?.status)
    )
  ).length;

  const handleRetryLimited = async () => {
    setRetryingLimited(true);
    try {
      const res = await api.post('/api/sync/retry-limited', {});
      onNotify?.(
        res.alreadyRunning
          ? 'A sync is already running...'
          : `Retrying ${res.targetCount} rate-limited/errored student(s) with polite spacing...`
      );
      const poll = setInterval(async () => {
        try {
          const st = await api.get('/api/sync/status');
          if (!st.isRunning) {
            clearInterval(poll);
            setRetryingLimited(false);
            await load();
            onNotify?.('Rate-limited students sync finished!');
          }
        } catch {
          clearInterval(poll);
          setRetryingLimited(false);
        }
      }, 2500);
    } catch (err) {
      setRetryingLimited(false);
      onNotify?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Students Roster</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Add and manage up to {data.maxStudents} students using Codolio profile links (tracks LeetCode &amp; CodeChef).
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {rateLimitedStudentsCount > 0 && (
            <button
              onClick={handleRetryLimited}
              disabled={retryingLimited}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
            >
              {retryingLimited ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {retryingLimited
                ? 'Syncing Rate Limited...'
                : `Sync Rate Limited (${rateLimitedStudentsCount})`}
            </button>
          )}
          <button
            onClick={() => setBulkOpen(true)}
            disabled={remainingSlots === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Bulk Import
          </button>
          <button
            onClick={() => {
              setEditingStudent(null);
              setModalOpen(true);
            }}
            disabled={remainingSlots === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Student
          </button>
        </div>
      </div>

      {/* Capacity meter & search */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-[240px]">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Cohort Capacity</p>
            <p className="text-sm font-bold text-slate-900 tabular-nums">
              {data.count} / {data.maxStudents} enrolled
            </p>
          </div>
          <div className="flex-1 max-w-[160px] h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                data.count >= data.maxStudents ? 'bg-amber-500' : 'bg-slate-900'
              }`}
              style={{ width: `${Math.min(100, (data.count / data.maxStudents) * 100)}%` }}
            />
          </div>
        </div>

        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, roll no, Codolio or handle..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Roster Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading && data.students.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400">Loading students...</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-500">
            {data.count === 0
              ? 'No students enrolled yet. Click "Add Student" or "Bulk Import" to get started.'
              : 'No students match your search query.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-3 py-3 font-medium">Codolio Profile</th>
                  <th className="px-3 py-3 font-medium">
                    LeetCode <span className="font-mono text-amber-700">({lcSyncedCount}/{data.count})</span>
                  </th>
                  <th className="px-3 py-3 font-medium">
                    CodeChef <span className="font-mono text-violet-700">({ccSyncedCount}/{data.count})</span>
                  </th>
                  <th className="px-3 py-3 font-medium">
                    Codeforces <span className="font-mono text-blue-700">({cfSyncedCount}/{data.count})</span>
                  </th>
                  <th className="px-3 py-3 font-medium">
                    AtCoder <span className="font-mono text-teal-700">({acSyncedCount}/{data.count})</span>
                  </th>
                  <th className="px-3 py-3 font-medium text-right">Verified Solved</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => onSelectStudent(s.id)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{s.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {[s.rollNo, s.department, s.year].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-1 items-start">
                        {s.codolioUrl ? (
                          <a
                            href={s.codolioUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1"
                          >
                            {s.codolioKey} <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic">
                            No Codolio link
                          </span>
                        )}
                        <SyncStatusBadge status={s.codolioStatus} title={s.codolioNote} />
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-[11px] text-slate-700">
                        {s.leetcodeUsername || (
                          <span className="font-sans text-[11px] text-amber-700">
                            No LeetCode ID in Codolio link
                          </span>
                        )}
                      </div>
                      {s.profiles.leetcode && (
                        <div className="mt-1">
                          <SyncStatusBadge status={s.profiles.leetcode.status} title={s.profiles.leetcode.lastError} />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-[11px] text-slate-700">
                        {s.codechefUsername || (
                          <span className="font-sans text-[11px] text-amber-700">
                            No CodeChef ID in Codolio link
                          </span>
                        )}
                      </div>
                      {s.profiles.codechef && (
                        <div className="mt-1 flex items-center gap-1 flex-wrap">
                          <SyncStatusBadge status={s.profiles.codechef.status} title={s.profiles.codechef.lastError} />
                          {s.profiles.codechef.division && (
                            <span className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 whitespace-nowrap">
                              {s.profiles.codechef.division} · {s.profiles.codechef.stars}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-[11px] text-slate-700">
                        {s.codeforcesHandle || (
                          <span className="font-sans text-[11px] text-amber-700">
                            No Codeforces ID in Codolio link
                          </span>
                        )}
                      </div>
                      {s.profiles.codeforces && (
                        <div className="mt-1">
                          <SyncStatusBadge status={s.profiles.codeforces.status} title={s.profiles.codeforces.lastError} />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-[11px] text-slate-700">
                        {s.atcoderHandle || (
                          <span className="font-sans text-[11px] text-amber-700">
                            No AtCoder ID in Codolio link
                          </span>
                        )}
                      </div>
                      {s.profiles.atcoder && (
                        <div className="mt-1">
                          <SyncStatusBadge status={s.profiles.atcoder.status} title={s.profiles.atcoder.lastError} />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {s.totalSolved != null ? s.totalSolved.toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          title="Sync student"
                          onClick={(e) => handleSyncOne(s, e)}
                          disabled={syncingId === s.id}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          {syncingId === s.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          title="Edit student"
                          onClick={() => {
                            setEditingStudent(s);
                            setModalOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          title="Remove student"
                          onClick={(e) => handleDelete(s, e)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <StudentModal
        open={modalOpen}
        student={editingStudent}
        onClose={() => setModalOpen(false)}
        onSaved={(msg) => {
          onNotify?.(msg);
          load();
        }}
      />

      <BulkImportModal
        open={bulkOpen}
        remainingSlots={remainingSlots}
        onClose={() => setBulkOpen(false)}
        onImported={(res) => {
          onNotify?.(`Imported ${res.addedCount} student(s).`);
          load();
        }}
      />
    </div>
  );
}
