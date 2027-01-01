import { useEffect, useState } from 'react';
import {
  Users,
  Trophy,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  Info,
  Clock,
} from 'lucide-react';
import { api } from '../api';
import {
  PlatformBadge,
  SyncStatusBadge,
} from '../components/Badges';

const MEDAL_STYLES = [
  'bg-amber-50 border-amber-200 text-amber-800',
  'bg-slate-100 border-slate-300 text-slate-700',
  'bg-orange-50 border-orange-200 text-orange-800',
];

export function OverviewPage({ onNavigate, onSelectStudent, onTriggerSyncAll, isSyncing }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/dashboard/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isSyncing]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
        <div className="h-80 rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  if (!data) return null;

  const { contestDay, platformHealth } = data;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Dashboard Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {data.institutionName} · {data.today} ({data.timezone})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('students')}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Manage Students
          </button>
          <button
            onClick={onTriggerSyncAll}
            disabled={isSyncing || data.enrolledCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Sync All Platforms'}
          </button>
        </div>
      </div>

      {/* Onboarding hint if empty */}
      {data.enrolledCount === 0 && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-blue-600 p-2 text-white">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">No students enrolled yet</h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-xl">
                Add up to 67 students using their Codolio profile links. LeetCode and CodeChef IDs are resolved from Codolio, and missing IDs are flagged automatically.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('students')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 shrink-0 cursor-pointer"
          >
            Add First Student <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Enrolled Students + Contest-Day Top 3 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-3xl font-bold text-slate-900">{data.enrolledCount}</span>
              <span className="text-base font-medium text-slate-400">/ {data.maxStudents}</span>
            </div>
            <div className="mt-4 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-slate-900 transition-all"
                style={{ width: `${Math.min(100, (data.enrolledCount / data.maxStudents) * 100)}%` }}
              />
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Total cohort size: {data.maxStudents} students
          </p>
        </div>

        {/* Contest-Day Top 3 Spotlight */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-900">Contest-Day Top 3</h2>
            </div>
            <button
              onClick={() => onNavigate('contest-result')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>

          {contestDay?.selectedDate && (
            <p className="text-[11px] text-slate-500 mb-3">
              Latest contest date: <span className="font-mono font-medium text-slate-700">{contestDay.selectedDate}</span>
            </p>
          )}

          {contestDay?.top3?.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 flex-1">
              {contestDay.top3.map((row, idx) => (
                <button
                  key={`${row.studentId}-${row.platform}-${row.contestId}`}
                  onClick={() => onSelectStudent(row.studentId)}
                  className="w-full text-left rounded-xl border border-slate-200 p-3 hover:bg-slate-50 transition-colors cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`h-7 px-2 rounded-lg border text-xs font-bold inline-flex items-center justify-center shrink-0 tabular-nums ${
                        MEDAL_STYLES[idx] || MEDAL_STYLES[2]
                      }`}
                    >
                      #{row.rank}
                    </span>
                    <PlatformBadge platform={row.platform} size="xs" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{row.name}</p>
                    <p className="text-[10px] text-slate-500 truncate mt-0.5">
                      {row.problemsSolved != null ? `${row.problemsSolved} solved` : 'Count N/A'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-mono text-slate-700 inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-slate-400" />
                      {row.finishTimeFormatted || '—'}
                    </span>
                    {row.rankOfficial && (
                      <span className="text-[10px] font-mono text-slate-500">
                        Global #{row.rankOfficial.toLocaleString()}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-3">
              <Info className="h-5 w-5 text-slate-300 mb-2" />
              <p className="text-xs text-slate-500">
                No contest participations synced yet. Sync students via their Codolio links to load LeetCode &amp; CodeChef contests.
              </p>
            </div>
          )}

          {contestDay?.hasMissingOrLimitedTiming && (
            <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>Some contest entries have limited or missing timing data.</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom row: Top 5 Overall & Platform Sync Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Overall Leaderboard — Top 5</h2>
            <button
              onClick={() => onNavigate('leaderboards')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              Full leaderboard
            </button>
          </div>
          {data.top5Overall.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-10">Add students to populate rankings.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Rank</th>
                    <th className="px-4 py-2.5 font-medium">Student</th>
                    <th className="px-3 py-2.5 font-medium text-right">LC</th>
                    <th className="px-3 py-2.5 font-medium text-right">CC</th>
                    <th className="px-3 py-2.5 font-medium text-right">CF</th>
                    <th className="px-3 py-2.5 font-medium text-right">AC</th>
                    <th className="px-5 py-2.5 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.top5Overall.map((r) => (
                    <tr
                      key={r.studentId}
                      onClick={() => onSelectStudent(r.studentId)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-5 py-3 font-mono font-semibold text-slate-600 tabular-nums">
                        #{r.rank}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{r.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[r.rollNo, r.department].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-700">
                        {r.platforms.leetcode?.solved ?? '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-violet-700">
                        {r.platforms.codechef?.solved ?? '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-blue-700">
                        {r.platforms.codeforces?.solved ?? '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-teal-700">
                        {r.platforms.atcoder?.solved ?? '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {r.totalSolved.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Platform Coverage */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Platform Data Coverage</h2>
            <button
              onClick={() => onNavigate('sync')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              Sync logs
            </button>
          </div>
          <div className="space-y-3">
            {[
              { key: 'leetcode', desc: 'Public GraphQL · Recent ~20 timestamps & finish time' },
              { key: 'codechef', desc: 'Starters + Monday Munch · Snapshot deltas' },
              { key: 'codeforces', desc: 'Official API · Full solve & contest timestamps' },
              { key: 'atcoder', desc: 'AtCoder Official + Kenkoooo · Exact timestamps' },
            ].map(({ key, desc }) => {
              const h = platformHealth[key];
              if (!h) return null;
              const configured = data.enrolledCount - h.not_configured;
              return (
                <div key={key} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <PlatformBadge platform={key} />
                    <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                      {h.ok + h.partial}/{configured} synced
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">{desc}</p>
                  {h.error > 0 && (
                    <p className="text-[11px] text-rose-600 font-medium">
                      {h.error} profile(s) blocked / errored
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {data.lastSyncRun && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500">Latest sync run</span>
              <SyncStatusBadge status={data.lastSyncRun.status} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
