import { useEffect, useState } from 'react';
import { RefreshCw, Loader2, Activity, Info } from 'lucide-react';
import { api } from '../api';
import { PlatformBadge, SyncStatusBadge, formatRelativeTime } from '../components/Badges';

export function SyncCenterPage({ onTriggerSyncAll, isSyncing, onNotify }) {
  const [data, setData] = useState(null);
  const [resolveCodolio, setResolveCodolio] = useState(false);

  const load = async () => {
    try {
      const res = await api.get('/api/sync/status');
      setData(res);
    } catch {
      // ignore transient poll errors
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 2500);
    return () => clearInterval(timer);
  }, [isSyncing]);

  const activeRun = data?.activeRun;
  const pct =
    activeRun && activeRun.students_total > 0
      ? Math.round((activeRun.students_processed / activeRun.students_total) * 100)
      : 0;

  // Build platform matrix summary
  const matrix = { leetcode: {}, codechef: {}, codeforces: {}, atcoder: {} };
  for (const row of data?.matrixRows || []) {
    if (matrix[row.platform]) {
      matrix[row.platform][row.status] = row.count;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Sync Center</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Polite, rate-limited synchronization across Codolio links, LeetCode &amp; CodeChef.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={resolveCodolio}
              onChange={(e) => setResolveCodolio(e.target.checked)}
              className="rounded border-slate-300"
            />
            Re-query Codolio links
          </label>
          <button
            onClick={async () => {
              try {
                const res = await api.post('/api/sync/retry-limited', {});
                onNotify?.(
                  res.alreadyRunning
                    ? 'A sync run is already in progress.'
                    : `Retrying ${res.targetCount} rate-limited/errored student(s)...`
                );
                load();
              } catch (err) {
                onNotify?.(err.message, 'error');
              }
            }}
            disabled={isSyncing || data?.isRunning}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Rate Limited
          </button>
          <button
            onClick={() => onTriggerSyncAll(resolveCodolio)}
            disabled={isSyncing || data?.isRunning || (data?.enrolledCount || 0) === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {data?.isRunning || isSyncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {data?.isRunning ? 'Sync In Progress...' : 'Sync All Students'}
          </button>
        </div>
      </div>

      {/* Live progress card */}
      {activeRun && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-900">
              <Loader2 className="h-4 w-4 animate-spin" />
              Syncing cohort ({activeRun.students_processed} / {activeRun.students_total})
            </div>
            <span className="font-mono text-xs font-bold text-blue-800 tabular-nums">{pct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-blue-100 overflow-hidden">
            <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center gap-4 text-xs text-blue-800 font-mono">
            <span>OK: {activeRun.students_succeeded}</span>
            <span>Partial: {activeRun.students_partial}</span>
            <span>Failed: {activeRun.students_failed}</span>
          </div>
        </div>
      )}

      {/* Platform Health Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {['leetcode', 'codechef', 'codeforces', 'atcoder'].map((plat) => {
          const stats = matrix[plat];
          const entries = Object.entries(stats);
          return (
            <div key={plat} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <PlatformBadge platform={plat} />
                <Activity className="h-4 w-4 text-slate-300" />
              </div>
              {entries.length === 0 ? (
                <p className="text-xs text-slate-400">No sync records yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {entries.map(([status, count]) => (
                    <div key={status} className="inline-flex items-center gap-1.5 text-xs">
                      <SyncStatusBadge status={status} />
                      <span className="font-mono font-semibold text-slate-700 tabular-nums">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Transparency note */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-start gap-2.5">
        <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Auto-retry enabled:</strong> Any rate-limited or errored student is automatically retried in the background every 2 minutes with polite spacing — no manual button click required.
          {data?.rateLimitedCount > 0 && (
            <span className="ml-1 font-medium text-amber-800">
              ({data.rateLimitedCount} currently queued for automatic retry.)
            </span>
          )}
        </p>
      </div>

      {/* Recent Runs + Logs */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Recent Sync Runs</h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {(data?.recentRuns || []).length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">No runs yet.</p>
            ) : (
              data.recentRuns.map((run) => (
                <div key={run.id} className="px-4 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 capitalize">
                      {run.trigger_type.replace('_', ' ')}
                    </span>
                    <SyncStatusBadge status={run.status} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>
                      {run.students_processed}/{run.students_total} processed
                    </span>
                    <span>{formatRelativeTime(run.started_at)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Detailed Sync Logs</h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {(data?.recentLogs || []).length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">No sync log entries yet.</p>
            ) : (
              data.recentLogs.map((l) => (
                <div key={l.id} className="px-4 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <PlatformBadge platform={l.platform} size="xs" />
                      <SyncStatusBadge status={l.status} />
                      {l.student_name && (
                        <span className="font-medium text-slate-800">{l.student_name}</span>
                      )}
                      {l.http_status && (
                        <span className="text-[10px] font-mono text-slate-400">HTTP {l.http_status}</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600">{l.message}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(l.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
