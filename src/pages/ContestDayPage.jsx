import { useEffect, useState } from 'react';
import {
  Trophy,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Download,
  Calendar,
  ExternalLink,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { api } from '../api';
import { PlatformBadge, TimingQualityBadge } from '../components/Badges';
import { ContestCalendar } from '../components/ContestCalendar';

const PODIUM_CONFIG = [
  {
    rankLabel: '#1',
    ring: 'border-amber-300 bg-gradient-to-b from-amber-50/90 to-white',
    badge: 'bg-amber-400 text-amber-950',
    order: 'order-1 sm:order-2 sm:-mt-3',
  },
  {
    rankLabel: '#2',
    ring: 'border-slate-300 bg-gradient-to-b from-slate-50 to-white',
    badge: 'bg-slate-300 text-slate-900',
    order: 'order-2 sm:order-1',
  },
  {
    rankLabel: '#3',
    ring: 'border-orange-200 bg-gradient-to-b from-orange-50/80 to-white',
    badge: 'bg-orange-300 text-orange-950',
    order: 'order-3',
  },
];

export function ContestDayPage({ onSelectStudent, onNotify }) {
  const [mode, setMode] = useState('date'); // date | contest
  const [catalog, setCatalog] = useState({ contests: [], dates: [] });
  const [calendarData, setCalendarData] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedContestKey, setSelectedContestKey] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncingContests, setSyncingContests] = useState(false);

  const loadCatalog = async () => {
    const [res, cal] = await Promise.all([
      api.get('/api/contests'),
      api.get('/api/contests/calendar').catch(() => null),
    ]);
    setCatalog(res);
    if (cal) setCalendarData(cal);
    if (!selectedDate && res.dates?.[0]?.date) {
      setSelectedDate(res.dates[0].date);
    }
    if (!selectedContestKey && res.contests?.[0]) {
      setSelectedContestKey(`${res.contests[0].platform}::${res.contests[0].contest_id}`);
    }
  };

  useEffect(() => {
    loadCatalog().catch(() => {});
  }, []);

  const loadLeaderboard = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (mode === 'contest' && selectedContestKey) {
        const [plat, cid] = selectedContestKey.split('::');
        params.set('platform', plat);
        params.set('contestId', cid);
      } else if (selectedDate) {
        params.set('date', selectedDate);
      }
      const res = await api.get(`/api/leaderboards/contest-day?${params.toString()}`);
      setData(res);
      if (mode === 'date' && !selectedDate && res.selectedDate) {
        setSelectedDate(res.selectedDate);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeaderboard();
  }, [mode, selectedDate, selectedContestKey]);

  const handleSyncRecentContests = async () => {
    setSyncingContests(true);
    try {
      const res = await api.post('/api/contests/sync-recent', {});
      onNotify?.(
        res.alreadyRunning
          ? 'Sync is already running — refreshing contest solves...'
          : 'Syncing solved problems & timestamps for recent contests...'
      );
      // Poll until bulk sync finishes, then reload leaderboard
      const poll = setInterval(async () => {
        try {
          const st = await api.get('/api/sync/status');
          if (!st.isRunning) {
            clearInterval(poll);
            setSyncingContests(false);
            await loadCatalog();
            await loadLeaderboard();
            onNotify?.('Contest solved problems synced!');
          }
        } catch {
          clearInterval(poll);
          setSyncingContests(false);
        }
      }, 2500);
    } catch (err) {
      setSyncingContests(false);
      onNotify?.(err.message, 'error');
    }
  };

  const exportParams = new URLSearchParams();
  if (mode === 'contest' && selectedContestKey) {
    const [plat, cid] = selectedContestKey.split('::');
    exportParams.set('platform', plat);
    exportParams.set('contestId', cid);
  } else if (selectedDate) {
    exportParams.set('date', selectedDate);
  }

  const banner = data?.timingStatusBanner;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Contest-Day Leaderboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Top 3 podium and full rankings using real available timestamps — missing timing data is flagged explicitly.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSyncRecentContests}
            disabled={syncingContests}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {syncingContests ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {syncingContests ? 'Syncing Solved Problems...' : 'Sync Last Contest Solves'}
          </button>
          <a
            href={`/api/export/contest-day.csv?${exportParams.toString()}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 w-fit"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {/* Selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 w-fit shrink-0">
          <button
            onClick={() => setMode('date')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              mode === 'date' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            By Contest Date
          </button>
          <button
            onClick={() => setMode('contest')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              mode === 'contest' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Specific Contest
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:justify-end min-w-0">
          {mode === 'date' ? (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent font-mono text-xs text-slate-700 focus:outline-none"
                />
              </div>
              {catalog.dates.length > 0 && (
                <select
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 max-w-[200px]"
                >
                  <option value="">Jump to contest date...</option>
                  {catalog.dates.map((d) => (
                    <option key={d.date} value={d.date}>
                      {d.date} ({d.students} student{d.students === 1 ? '' : 's'})
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : (
            <select
              value={selectedContestKey}
              onChange={(e) => setSelectedContestKey(e.target.value)}
              className="w-full max-w-md rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">Select a synced contest...</option>
              {catalog.contests.map((c) => {
                const key = `${c.platform}::${c.contest_id}`;
                return (
                  <option key={key} value={key}>
                    [{c.platform.toUpperCase()}] {c.contest_name} ({c.contest_date || 'N/A'}) — {c.participants}
                  </option>
                );
              })}
            </select>
          )}
        </div>
      </div>

      {/* Contest Calendar (Sample Layout + Live Synced & Upcoming Contests) */}
      <ContestCalendar
        calendarData={calendarData}
        selectedDate={selectedDate}
        selectedContestKey={mode === 'contest' ? selectedContestKey : ''}
        onSelectDate={(ymd) => {
          setMode('date');
          setSelectedDate(ymd);
        }}
        onSelectContest={(key) => {
          setMode('contest');
          setSelectedContestKey(key);
        }}
      />

      {/* Explicit Timing Data Completeness Banner */}
      {banner && (
        <div
          className={`rounded-2xl border px-4 py-3.5 flex items-start gap-3 text-xs ${
            banner.level === 'exact'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : banner.level === 'limited' || banner.level === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {banner.level === 'exact' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : banner.level === 'limited' || banner.level === 'warning' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          ) : (
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" />
          )}
          <div className="space-y-1 flex-1">
            <p className="font-semibold">{banner.title}</p>
            <p className="leading-relaxed opacity-90">{banner.detail}</p>
            {data?.totalParticipants > 0 && (
              <div className="flex items-center gap-3 pt-1 font-mono text-[11px] flex-wrap">
                <span>Exact: <strong>{data.timingBreakdown.exact}</strong></span>
                <span>Finish only: <strong>{data.timingBreakdown.finish_only}</strong></span>
                <span>Date/Rank only: <strong>{data.timingBreakdown.date_only}</strong></span>
                <span>Missing: <strong>{data.timingBreakdown.missing}</strong></span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top 3 Podium */}
      {data?.top3?.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          {data.top3.map((row, idx) => {
            const cfg = PODIUM_CONFIG[idx];
            return (
              <div
                key={`${row.studentId}-${row.platform}-${row.contestId}`}
                onClick={() => onSelectStudent(row.studentId)}
                className={`rounded-2xl border p-5 shadow-xs hover:shadow-md transition-shadow cursor-pointer ${cfg.ring} ${cfg.order}`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${cfg.badge}`}>
                    <Trophy className="h-3.5 w-3.5" />
                    Rank #{row.rank}
                  </span>
                  <PlatformBadge platform={row.platform} size="xs" />
                </div>

                <h3 className="text-base font-bold text-slate-900 truncate">{row.name}</h3>
                <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                  @{row.handle || '—'} {row.department ? `· ${row.department}` : ''}
                </p>

                <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-slate-200/70 text-xs">
                  <div>
                    <p className="text-[10px] text-slate-500">Problems Solved</p>
                    <p className="font-mono font-bold text-slate-900 tabular-nums text-sm">
                      {row.problemsSolved != null
                        ? `${row.problemsSolved}${row.totalProblems ? `/${row.totalProblems}` : ''}`
                        : 'N/A'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Time / Finish</p>
                    <p className="font-mono font-semibold text-slate-800 tabular-nums text-xs inline-flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3 text-slate-400" />
                      {row.finishTimeFormatted || 'Missing'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
                  <TimingQualityBadge quality={row.timingQuality} title={row.timingNote} />
                  {row.rankOfficial && (
                    <span className="text-[11px] font-mono text-slate-500">
                      Global #{row.rankOfficial.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Standings Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {mode === 'contest' && data?.contest ? data.contest.name : `All Contest Entries (${data?.selectedDate || '—'})`}
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {data?.totalParticipants || 0} participant(s)
          </span>
        </div>

        {loading && !data ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading contest standings...</div>
        ) : !data || data.rows.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500 px-4">
            No contest participations found for this selection.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Rank</th>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-3 py-3 font-medium">Platform &amp; Contest</th>
                  <th className="px-3 py-3 font-medium text-right">Solved</th>
                  <th className="px-3 py-3 font-medium text-right">Finish / Penalty</th>
                  <th className="px-3 py-3 font-medium text-right">Official Rank</th>
                  <th className="px-3 py-3 font-medium text-right">Rating Δ</th>
                  <th className="px-4 py-3 font-medium">Timing Quality</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr
                    key={`${r.studentId}-${r.platform}-${r.contestId}`}
                    onClick={() => onSelectStudent(r.studentId)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                      #{r.rank}
                      {r.tiedWithoutTiming && (
                        <span className="block text-[10px] font-sans font-normal text-amber-700">
                          Tie (no timing)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{r.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">@{r.handle || '—'}</p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <PlatformBadge platform={r.platform} size="xs" />
                        <a
                          href={r.contestUrl || '#'}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-slate-700 hover:text-blue-600 inline-flex items-center gap-1 max-w-[200px] truncate"
                        >
                          <span className="truncate">{r.contestName}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {r.problemsSolved != null
                        ? `${r.problemsSolved}${r.totalProblems ? `/${r.totalProblems}` : ''}`
                        : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                      <div>{r.finishTimeFormatted || 'Missing'}</div>
                      {r.penalty != null && (
                        <div className="text-[10px] text-slate-500">Pen: {r.penalty}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums">
                      {r.rankOfficial != null ? `#${r.rankOfficial.toLocaleString()}` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {r.ratingDelta != null ? (
                        <span className={r.ratingDelta >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                          {r.ratingDelta >= 0 ? `+${r.ratingDelta}` : r.ratingDelta}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <TimingQualityBadge quality={r.timingQuality} title={r.timingNote} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
