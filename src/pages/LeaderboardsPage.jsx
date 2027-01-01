import { useEffect, useState } from 'react';
import { Download, Info, ArrowUpDown, Calendar } from 'lucide-react';
import { api } from '../api';
import { DataSourceTag, SyncStatusBadge } from '../components/Badges';

export function LeaderboardsPage({ onSelectStudent }) {
  const [tab, setTab] = useState('overall'); // overall | daily | weekly
  const [sort, setSort] = useState('total');
  const [date, setDate] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [filters, setFilters] = useState({ departments: [], years: [] });
  const [data, setData] = useState(null);
  const [dataTab, setDataTab] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/students').then((res) => {
      setFilters({ departments: res.departments || [], years: res.years || [] });
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setData(null);
    setDataTab(null);
    const params = new URLSearchParams();
    if (department) params.set('department', department);
    if (year) params.set('year', year);

    const url =
      tab === 'overall'
        ? (() => {
            params.set('sort', sort);
            return `/api/leaderboards/overall?${params.toString()}`;
          })()
        : (() => {
            if (date) params.set('date', date);
            return `/api/leaderboards/${tab}?${params.toString()}`;
          })();

    api
      .get(url)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setDataTab(tab);
          if (tab !== 'overall' && res.endDate && !date) setDate(res.endDate);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, sort, date, department, year]);

  const exportUrl =
    tab === 'overall'
      ? `/api/export/overall.csv?sort=${encodeURIComponent(sort)}&department=${encodeURIComponent(department)}&year=${encodeURIComponent(year)}`
      : `/api/export/period.csv?mode=${tab}&date=${encodeURIComponent(date)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Leaderboards</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verified overall totals plus daily and weekly rankings with explicit source labeling.
          </p>
        </div>
        <a
          href={exportUrl}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 w-fit"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </a>
      </div>

      {/* Controls Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 w-fit">
          {[
            { id: 'overall', label: 'Overall' },
            { id: 'daily', label: 'Daily Ranking' },
            { id: 'weekly', label: 'Weekly Ranking (7d)' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tab === 'overall' ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer"
              >
                <option value="total">Sort: Total Solved</option>
                <option value="lc_solved">Sort: LC Solved</option>
                <option value="lc_rating">Sort: LC Rating</option>
                <option value="cc_solved">Sort: CC Solved</option>
                <option value="cc_rating">Sort: CC Rating</option>
                <option value="cf_solved">Sort: CF Solved</option>
                <option value="cf_rating">Sort: CF Rating</option>
                <option value="ac_solved">Sort: AC Solved</option>
                <option value="ac_rating">Sort: AC Rating</option>
              </select>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent text-slate-700 font-mono text-xs focus:outline-none cursor-pointer"
              />
            </div>
          )}

          {filters.departments.length > 0 && (
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">All Departments</option>
              {filters.departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          )}

          {filters.years.length > 0 && (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">All Batches</option>
              {filters.years.map((y) => (
                <option key={y} value={y}>Batch {y}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Methodology Note */}
      {data?.methodologyNote && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="leading-relaxed">{data.methodologyNote}</p>
            {tab !== 'overall' && data.startDate && (
              <p className="text-[11px] font-mono text-slate-500">
                Window: {tab === 'weekly' ? `${data.startDate} → ${data.endDate}` : data.endDate} ({data.timezone})
              </p>
            )}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading || !data || dataTab !== tab ? (
          <div className="py-16 text-center text-xs text-slate-400">Loading leaderboard...</div>
        ) : data.rows.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-500">
            No students match the current filter.
          </div>
        ) : tab === 'overall' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Rank</th>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-3 py-3 font-medium text-right">LeetCode (E/M/H)</th>
                  <th className="px-3 py-3 font-medium text-right">CodeChef</th>
                  <th className="px-3 py-3 font-medium text-right">Codeforces</th>
                  <th className="px-3 py-3 font-medium text-right">AtCoder</th>
                  <th className="px-3 py-3 font-medium text-right">Codolio Ref.</th>
                  <th className="px-3 py-3 font-medium text-center">Coverage</th>
                  <th className="px-4 py-3 font-medium text-right">Verified Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr
                    key={r.studentId}
                    onClick={() => onSelectStudent(r.studentId)}
                    className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                      #{r.rank}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{r.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {[r.rollNo, r.department, r.year ? `'${String(r.year).slice(-2)}` : null].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <div className="font-mono font-semibold text-amber-700">
                        {r.platforms.leetcode.solved ?? '—'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {!r.platforms.leetcode.handle
                          ? 'No LC ID in Codolio'
                          : r.platforms.leetcode.easy != null
                          ? `${r.platforms.leetcode.easy}/${r.platforms.leetcode.medium}/${r.platforms.leetcode.hard}`
                          : r.platforms.leetcode.status}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <div className="font-mono font-semibold text-violet-700">
                        {r.platforms.codechef?.solved ?? '—'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {!r.platforms.codechef?.handle
                          ? 'No CodeChef ID in Codolio'
                          : r.platforms.codechef.division
                          ? `${r.platforms.codechef.division} · ${r.platforms.codechef.stars} (${r.platforms.codechef.rating})`
                          : r.platforms.codechef.rating != null
                          ? `R: ${r.platforms.codechef.rating}`
                          : r.platforms.codechef.status}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <div className="font-mono font-semibold text-blue-700">
                        {r.platforms.codeforces?.solved ?? '—'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {!r.platforms.codeforces?.handle
                          ? 'No Codeforces ID in Codolio'
                          : r.platforms.codeforces.rating != null
                          ? `R: ${r.platforms.codeforces.rating}`
                          : r.platforms.codeforces.status}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <div className="font-mono font-semibold text-teal-700">
                        {r.platforms.atcoder?.solved ?? '—'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {!r.platforms.atcoder?.handle
                          ? 'No AtCoder ID in Codolio'
                          : r.platforms.atcoder.rating != null
                          ? `R: ${r.platforms.atcoder.rating}`
                          : r.platforms.atcoder.status}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-400 tabular-nums">
                      {r.codolioTotalRef ?? '—'}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {(r.blockedOrErrorPlatforms || []).length > 0 ? (
                        <SyncStatusBadge status="partial" title={`Limited/error: ${r.blockedOrErrorPlatforms.join(', ')}`} />
                      ) : (
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                          {r.syncedPlatforms}/{r.configuredPlatforms || 2}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {r.totalSolved.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Rank</th>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-3 py-3 font-medium text-right">LeetCode</th>
                  <th className="px-3 py-3 font-medium text-right">CodeChef</th>
                  <th className="px-3 py-3 font-medium text-right">Codeforces</th>
                  <th className="px-3 py-3 font-medium text-right">AtCoder</th>
                  {tab === 'weekly' && <th className="px-3 py-3 font-medium text-center">7d Activity</th>}
                  <th className="px-4 py-3 font-medium text-right">
                    {tab === 'weekly' ? 'Weekly Total' : 'Daily Total'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => {
                  const maxBar = Math.max(1, ...(r.sparkline || []).map((p) => p.count));
                  return (
                    <tr
                      key={r.studentId}
                      onClick={() => onSelectStudent(r.studentId)}
                      className="hover:bg-slate-50/90 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                        #{r.rank}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{r.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[r.rollNo, r.department].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="font-mono font-semibold text-amber-700">
                          {r.platforms.leetcode.count ?? '—'}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          {r.platforms.leetcode.missingInCodolio ? (
                            <span className="text-[10px] text-amber-700">No LeetCode ID in Codolio</span>
                          ) : (
                            <DataSourceTag source={r.platforms.leetcode.source} />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="font-mono font-semibold text-violet-700">
                          {r.platforms.codechef?.count ?? '—'}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          {r.platforms.codechef?.missingInCodolio ? (
                            <span className="text-[10px] text-amber-700">No CodeChef ID in Codolio</span>
                          ) : (
                            <DataSourceTag source={r.platforms.codechef?.source} />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="font-mono font-semibold text-blue-700">
                          {r.platforms.codeforces?.count ?? '—'}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          {r.platforms.codeforces?.missingInCodolio ? (
                            <span className="text-[10px] text-amber-700">No Codeforces ID in Codolio</span>
                          ) : (
                            <DataSourceTag source={r.platforms.codeforces?.source} />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="font-mono font-semibold text-teal-700">
                          {r.platforms.atcoder?.count ?? '—'}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          {r.platforms.atcoder?.missingInCodolio ? (
                            <span className="text-[10px] text-amber-700">No AtCoder ID in Codolio</span>
                          ) : (
                            <DataSourceTag source={r.platforms.atcoder?.source} />
                          )}
                        </div>
                      </td>
                      {tab === 'weekly' && (
                        <td className="px-3 py-3">
                          <div className="flex items-end justify-center gap-0.5 h-6">
                            {(r.sparkline || []).map((pt) => (
                              <div
                                key={pt.date}
                                title={`${pt.date}: ${pt.count}`}
                                className={`w-2 rounded-xs ${pt.count > 0 ? 'bg-slate-800' : 'bg-slate-200'}`}
                                style={{
                                  height: pt.count > 0 ? `${Math.max(22, (pt.count / maxBar) * 100)}%` : '18%',
                                }}
                              />
                            ))}
                          </div>
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {r.total}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
