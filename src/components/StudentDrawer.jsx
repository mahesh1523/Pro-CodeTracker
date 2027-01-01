import { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  RefreshCw,
  Edit3,
  Loader2,
  Info,
  Trophy,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { api } from '../api';
import {
  PlatformBadge,
  SyncStatusBadge,
  TimingQualityBadge,
  formatRelativeTime,
  formatDurationSec,
} from './Badges';

export function StudentDrawer({ studentId, onClose, onEdit, onSynced }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [tab, setTab] = useState('platforms');
  const [error, setError] = useState('');

  const load = async () => {
    if (!studentId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/students/${studentId}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTab('platforms');
    load();
  }, [studentId]);

  if (!studentId) return null;

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.post(`/api/students/${studentId}/sync`, { resolveCodolio: true });
      await load();
      onSynced?.('Student synced with latest available data.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const s = data?.student;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900 truncate">{s?.name || 'Loading...'}</h2>
              {s?.rollNo && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600">
                  {s.rollNo}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1 text-xs text-slate-500 flex-wrap">
              {s?.department && <span>{s.department}</span>}
              {s?.year && <span>· Batch {s.year}</span>}
              {s?.codolioUrl && (
                <a
                  href={s.codolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  Codolio <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {s && (
              <>
                <button
                  onClick={handleSync}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Sync
                </button>
                <button
                  onClick={() => onEdit(s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {loading && !data ? (
          <div className="flex-1 flex items-center justify-center text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : error ? (
          <div className="p-6 text-sm text-rose-600">{error}</div>
        ) : s ? (
          <>
            {/* Summary row */}
            <div className="grid grid-cols-3 gap-3 px-6 py-4 bg-slate-50 border-b border-slate-200">
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <p className="text-[11px] font-medium text-slate-500">Verified Total Solved</p>
                <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {s.totalSolved != null ? s.totalSolved.toLocaleString() : '—'}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <p className="text-[11px] font-medium text-slate-500">Codolio Ref. Total</p>
                <p className="text-xl font-bold text-slate-600 tabular-nums mt-0.5">
                  {s.codolioTotalRef != null ? s.codolioTotalRef.toLocaleString() : '—'}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <p className="text-[11px] font-medium text-slate-500">Codolio Lookup</p>
                <div className="mt-1.5">
                  <SyncStatusBadge status={s.codolioStatus} title={s.codolioNote} />
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 px-6 pt-3 border-b border-slate-200">
              {[
                { id: 'platforms', label: 'Platform Data & Coverage' },
                { id: 'contests', label: `Contests (${data.contestResults.length})` },
                { id: 'submissions', label: `Recent Solves (${data.recentSubmissions.length})` },
                { id: 'logs', label: 'Sync Logs' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                    tab === t.id
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {tab === 'platforms' && (
                <>
                  {s.codolioNote && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 flex items-start gap-2.5">
                      <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-slate-700">Codolio lookup diagnostic</p>
                        <p className="mt-0.5 leading-relaxed">{s.codolioNote}</p>
                      </div>
                    </div>
                  )}

                  {['leetcode', 'codechef', 'codeforces', 'atcoder'].map((plat) => {
                    const p = s.profiles?.[plat];
                    const handle =
                      plat === 'leetcode'
                        ? s.leetcodeUsername
                        : plat === 'codechef'
                        ? s.codechefUsername
                        : plat === 'codeforces'
                        ? s.codeforcesHandle
                        : s.atcoderHandle;
                    const profileUrl =
                      handle && plat === 'leetcode'
                        ? `https://leetcode.com/u/${encodeURIComponent(handle)}/`
                        : handle && plat === 'codechef'
                        ? `https://www.codechef.com/users/${encodeURIComponent(handle)}`
                        : handle && plat === 'codeforces'
                        ? `https://codeforces.com/profile/${encodeURIComponent(handle)}`
                        : handle && plat === 'atcoder'
                        ? `https://atcoder.jp/users/${encodeURIComponent(handle)}`
                        : null;
                    const missingLabel =
                      plat === 'leetcode'
                        ? 'There is no LeetCode ID in Codolio link'
                        : plat === 'codechef'
                        ? 'There is no CodeChef ID in Codolio link'
                        : plat === 'codeforces'
                        ? 'There is no Codeforces ID in Codolio link'
                        : 'There is no AtCoder ID in Codolio link';

                    return (
                      <div key={plat} className="rounded-xl border border-slate-200 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <PlatformBadge platform={plat} />
                            {profileUrl ? (
                              <a
                                href={profileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs font-mono text-slate-700 hover:text-blue-600 inline-flex items-center gap-1"
                              >
                                {handle} <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-xs text-amber-700 font-medium">{missingLabel}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <SyncStatusBadge status={p?.status || (handle ? 'pending' : 'not_configured')} />
                            <span className="text-[11px] text-slate-400">
                              {formatRelativeTime(p?.lastSyncedAt)}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                            <span className="text-slate-500 block text-[10px]">Problems Solved</span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {p?.totalSolved != null ? p.totalSolved.toLocaleString() : '—'}
                            </span>
                          </div>
                          <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                            <span className="text-slate-500 block text-[10px]">
                              {plat === 'codechef' ? 'Rating / Div' : 'Rating'}
                            </span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {p?.rating != null
                                ? plat === 'codechef' && p?.division
                                  ? `${p.rating} (${p.division} · ${p.stars})`
                                  : p.rating
                                : '—'}
                            </span>
                          </div>
                          <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                            <span className="text-slate-500 block text-[10px]">Solve Timestamps</span>
                            <span className="font-medium text-slate-700 capitalize">
                              {(p?.hasSolveTimestamps || 'none').replace('_', ' ')}
                            </span>
                          </div>
                          <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                            <span className="text-slate-500 block text-[10px]">Contest Timing</span>
                            <span className="font-medium text-slate-700 capitalize">
                              {(p?.hasContestTimestamps || 'none').replace('_', ' ')}
                            </span>
                          </div>
                        </div>

                        {plat === 'leetcode' && p?.easySolved != null && (
                          <div className="flex items-center gap-3 text-[11px] tabular-nums">
                            <span className="text-emerald-700 font-medium">Easy: {p.easySolved}</span>
                            <span className="text-amber-700 font-medium">Medium: {p.mediumSolved}</span>
                            <span className="text-rose-700 font-medium">Hard: {p.hardSolved}</span>
                          </div>
                        )}

                        {p?.lastError && (
                          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                            {p.lastError}
                          </p>
                        )}

                        {p?.qualityNotes?.length > 0 && (
                          <ul className="space-y-1 text-[11px] text-slate-500">
                            {p.qualityNotes.map((note, idx) => (
                              <li key={idx} className="flex items-start gap-1.5">
                                <span className="text-slate-300 mt-0.5">•</span>
                                <span>{note}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </>
              )}

              {tab === 'contests' && (
                <div className="space-y-2">
                  {data.contestResults.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">No contest results synced yet.</p>
                  ) : (
                    data.contestResults.map((c) => (
                      <div key={`${c.platform}-${c.contest_id}`} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlatformBadge platform={c.platform} size="xs" />
                            <a
                              href={c.contest_url || '#'}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-slate-900 hover:text-blue-600 truncate"
                            >
                              {c.contest_name}
                            </a>
                          </div>
                          <TimingQualityBadge quality={c.timing_quality} title={c.timing_note} />
                        </div>
                        <div className="flex items-center gap-4 text-[11px] text-slate-600 tabular-nums flex-wrap">
                          <span>Date: {c.contest_date || '—'}</span>
                          <span>Solved: {c.problems_solved ?? '—'}{c.total_problems ? `/${c.total_problems}` : ''}</span>
                          <span className="inline-flex items-center gap-1">
                            <Trophy className="h-3 w-3 text-slate-400" />
                            Rank #{c.rank ?? '—'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" />
                            {formatDurationSec(c.finish_time_seconds)}
                          </span>
                          {c.rating_delta != null && (
                            <span className={c.rating_delta >= 0 ? 'text-emerald-700 font-medium' : 'text-rose-600 font-medium'}>
                              {c.rating_delta >= 0 ? `+${c.rating_delta}` : c.rating_delta} rating
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'submissions' && (
                <div className="space-y-2">
                  {data.recentSubmissions.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">
                      No timestamped accepted submissions stored yet.
                    </p>
                  ) : (
                    data.recentSubmissions.map((sub) => (
                      <div key={sub.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlatformBadge platform={sub.platform} size="xs" />
                          <a
                            href={sub.problem_url || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-slate-800 hover:text-blue-600 truncate"
                          >
                            {sub.problem_name}
                          </a>
                          {sub.rating && (
                            <span className="text-[10px] font-mono rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                              {sub.rating}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                          {sub.solved_date || '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'logs' && (
                <div className="space-y-2">
                  {data.recentLogs.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">No sync logs yet.</p>
                  ) : (
                    data.recentLogs.map((l) => (
                      <div key={l.id} className="rounded-lg border border-slate-200 px-3 py-2 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <PlatformBadge platform={l.platform} size="xs" />
                            <SyncStatusBadge status={l.status} />
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(l.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 text-[11px]">{l.message}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
