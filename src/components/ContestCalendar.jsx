import { useMemo, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Users,
  ExternalLink,
  Calendar as CalendarIcon,
  MessageCircle,
  Copy,
  Check,
} from 'lucide-react';
import { PlatformBadge } from './Badges';

const PLATFORM_NAMES = {
  leetcode: 'LeetCode',
  codechef: 'CodeChef',
  codeforces: 'Codeforces',
  atcoder: 'AtCoder',
};

export function buildContestReminderText(c, institutionName = 'AI&DS') {
  const plat = PLATFORM_NAMES[c.platform] || c.platform;
  return [
    `🔔 *Upcoming Contest Reminder*`,
    ``,
    `📌 *${c.contestName}*`,
    `💻 Platform: ${plat}`,
    `📅 Date: ${c.contestDate || 'Check link'}`,
    c.timeRange ? `⏰ Time: ${c.timeRange} (IST)` : null,
    c.url ? `🔗 Link: ${c.url}` : null,
    ``,
    `All *${institutionName}* students, please participate on time and submit your solutions! All the best 🚀`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function buildAllUpcomingReminderText(contests, todayStr, institutionName = 'AI&DS') {
  const upcoming = (contests || []).filter((c) => (c.contestDate || '') >= todayStr).slice(0, 8);
  if (upcoming.length === 0) return '';
  const lines = [
    `🔔 *Upcoming Coding Contests — ${institutionName}*`,
    ``,
  ];
  upcoming.forEach((c, idx) => {
    const plat = PLATFORM_NAMES[c.platform] || c.platform;
    lines.push(`${idx + 1}. *${c.contestName}* (${plat})`);
    lines.push(`   📅 ${c.contestDate}${c.timeRange ? ` · ⏰ ${c.timeRange} IST` : ''}`);
    if (c.url) lines.push(`   🔗 ${c.url}`);
  });
  lines.push(``);
  lines.push(`Please register and participate on time! All the best 🚀`);
  return lines.join('\n');
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function parseYMD(str) {
  if (!str) return null;
  const [y, m, d] = str.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

function toYMD(dateObj) {
  return dateObj.toISOString().slice(0, 10);
}

function addDaysUTC(dateObj, days) {
  return new Date(dateObj.getTime() + days * 86400000);
}

function formatReadableDate(ymd, todayStr) {
  if (ymd === todayStr) return 'Today';
  const dt = parseYMD(ymd);
  if (!dt) return ymd;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function ContestCalendar({
  calendarData,
  selectedDate,
  selectedContestKey,
  onSelectDate,
  onSelectContest,
}) {
  const todayStr = calendarData?.today || new Date().toISOString().slice(0, 10);
  const [viewMode, setViewMode] = useState('month'); // month | week | day
  const [cursorDate, setCursorDate] = useState(() => parseYMD(selectedDate || todayStr) || new Date());
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('all'); // all | leetcode | codechef
  const [copiedId, setCopiedId] = useState(null);

  const handleCopyReminder = (c, e) => {
    e.stopPropagation();
    const msg = buildContestReminderText(c);
    navigator.clipboard?.writeText(msg).catch(() => {});
    const key = `${c.platform}::${c.contestId}`;
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
  };

  const contests = calendarData?.contests || [];

  const filteredContests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contests.filter((c) => {
      if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
      if (q && !c.contestName.toLowerCase().includes(q) && !c.contestId.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [contests, search, platformFilter]);

  // Index by YYYY-MM-DD for calendar grid
  const byDate = useMemo(() => {
    const map = new Map();
    for (const c of filteredContests) {
      if (!c.contestDate) continue;
      if (!map.has(c.contestDate)) map.set(c.contestDate, []);
      map.get(c.contestDate).push(c);
    }
    return map;
  }, [filteredContests]);

  // Left sidebar: upcoming/today first, then most recent synced contests
  const sidebarGroups = useMemo(() => {
    const upcomingOrToday = filteredContests.filter((c) => (c.contestDate || '') >= todayStr);
    const pastSynced = filteredContests
      .filter((c) => (c.contestDate || '') < todayStr && c.isSynced)
      .sort((a, b) => (b.contestDate || '').localeCompare(a.contestDate || ''));

    const combined = [...upcomingOrToday, ...pastSynced.slice(0, 15)];
    const groups = [];
    const seen = new Map();
    for (const item of combined) {
      const d = item.contestDate || 'Unknown';
      if (!seen.has(d)) {
        const g = { date: d, items: [] };
        seen.set(d, g);
        groups.push(g);
      }
      seen.get(d).items.push(item);
    }
    return groups;
  }, [filteredContests, todayStr]);

  // Build calendar cells for Month / Week / Day
  const gridDays = useMemo(() => {
    const year = cursorDate.getUTCFullYear();
    const month = cursorDate.getUTCMonth();

    if (viewMode === 'day') {
      return [cursorDate];
    }

    if (viewMode === 'week') {
      const dow = cursorDate.getUTCDay();
      const start = addDaysUTC(cursorDate, -dow);
      return Array.from({ length: 7 }, (_, i) => addDaysUTC(start, i));
    }

    // Month grid (6 weeks or 5 weeks)
    const firstOfMonth = new Date(Date.UTC(year, month, 1));
    const startOffset = firstOfMonth.getUTCDay();
    const gridStart = addDaysUTC(firstOfMonth, -startOffset);

    const lastOfMonth = new Date(Date.UTC(year, month + 1, 0));
    const totalNeeded = startOffset + lastOfMonth.getUTCDate();
    const cellCount = totalNeeded > 35 ? 42 : 35;

    return Array.from({ length: cellCount }, (_, i) => addDaysUTC(gridStart, i));
  }, [cursorDate, viewMode]);

  const monthLabel = useMemo(() => {
    if (viewMode === 'day') {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(cursorDate);
    }
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(cursorDate);
  }, [cursorDate, viewMode]);

  const navigate = (dir) => {
    if (viewMode === 'day') {
      setCursorDate((d) => addDaysUTC(d, dir));
    } else if (viewMode === 'week') {
      setCursorDate((d) => addDaysUTC(d, dir * 7));
    } else {
      setCursorDate((d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1)));
    }
  };

  const handleContestClick = (c) => {
    if (c.isSynced) {
      onSelectContest(`${c.platform}::${c.contestId}`);
    } else if (c.contestDate) {
      onSelectDate(c.contestDate);
    }
  };

  const currentMonth = cursorDate.getUTCMonth();

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="grid grid-cols-1 xl:grid-cols-12">
        {/* Left Sidebar — Contest List */}
        <div className="xl:col-span-4 border-b xl:border-b-0 xl:border-r border-slate-200 p-4 flex flex-col max-h-[600px]">
          <div className="mb-3">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-slate-700" />
              <h2 className="text-base font-bold text-slate-900">Contest Calendar</h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Explore LeetCode &amp; CodeChef contests — click any to inspect standings
            </p>
          </div>

          <div className="flex items-center gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search contest..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              {[
                { id: 'all', label: 'All' },
                { id: 'leetcode', label: 'LC' },
                { id: 'codechef', label: 'CC' },
                { id: 'codeforces', label: 'CF' },
                { id: 'atcoder', label: 'AC' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setPlatformFilter(f.id)}
                  className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                    platformFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {sidebarGroups.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-10">No matching contests.</p>
            ) : (
              sidebarGroups.map((group) => (
                <div key={group.date} className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 sticky top-0 bg-white py-0.5">
                    {formatReadableDate(group.date, todayStr)}
                  </p>
                  {group.items.map((c) => {
                    const cKey = `${c.platform}::${c.contestId}`;
                    const isSelected = selectedContestKey === cKey || selectedDate === c.contestDate;
                    return (
                      <div
                        key={cKey}
                        onClick={() => handleContestClick(c)}
                        className={`rounded-xl border p-3 transition-colors cursor-pointer space-y-1.5 ${
                          isSelected
                            ? 'border-slate-900 bg-slate-50'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-slate-500">
                            {c.timeRange || c.contestDate || 'Scheduled'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {c.status === 'upcoming' && (
                              <span className="rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 text-[10px] font-medium">
                                Upcoming
                              </span>
                            )}
                            {c.url && (
                              <a
                                href={c.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-slate-400 hover:text-blue-600"
                                title="Open contest page"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <PlatformBadge platform={c.platform} size="xs" />
                          <p className="text-xs font-semibold text-slate-900 truncate">{c.contestName}</p>
                        </div>

                        <p className="text-[11px] text-slate-500 flex items-center gap-1">
                          <Users className="h-3 w-3 text-slate-400" />
                          {c.isSynced
                            ? `${c.participants} enrolled student${c.participants === 1 ? '' : 's'} participated`
                            : 'Not yet started / no synced entries'}
                        </p>

                        {(c.status === 'upcoming' || c.status === 'live' || (c.contestDate || '') >= todayStr) && (
                          <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-100">
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(buildContestReminderText(c))}`}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-emerald-700 transition-colors"
                              title="Send reminder on WhatsApp"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp Reminder
                            </a>
                            <button
                              type="button"
                              onClick={(e) => handleCopyReminder(c, e)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="Copy reminder message"
                            >
                              {copiedId === cKey ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Calendar Grid */}
        <div className="xl:col-span-8 p-4 flex flex-col">
          {/* Calendar Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h3 className="text-base font-bold text-slate-900">{monthLabel}</h3>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  const t = parseYMD(todayStr) || new Date();
                  setCursorDate(t);
                  onSelectDate(todayStr);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Today
              </button>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden">
                <button
                  onClick={() => navigate(-1)}
                  className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  title="Previous"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => navigate(1)}
                  className="p-1.5 text-slate-600 hover:bg-slate-50 border-l border-slate-200 cursor-pointer"
                  title="Next"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
                {['month', 'week', 'day'].map((m) => (
                  <button
                    key={m}
                    onClick={() => setViewMode(m)}
                    className={`px-2.5 py-1 rounded-md font-medium capitalize cursor-pointer ${
                      viewMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Weekday Headers */}
          {viewMode !== 'day' && (
            <div className="grid grid-cols-7 border-t border-l border-slate-200 rounded-t-xl overflow-hidden bg-slate-50">
              {WEEKDAYS.map((w) => (
                <div
                  key={w}
                  className="border-r border-b border-slate-200 py-2 text-center text-[11px] font-semibold text-slate-500"
                >
                  {w}
                </div>
              ))}
            </div>
          )}

          {/* Calendar Cells */}
          <div
            className={`grid ${
              viewMode === 'day'
                ? 'grid-cols-1 border-t border-l border-slate-200 rounded-xl overflow-hidden'
                : 'grid-cols-7 border-l border-slate-200 rounded-b-xl overflow-hidden'
            }`}
          >
            {gridDays.map((dObj) => {
              const ymd = toYMD(dObj);
              const dayItems = byDate.get(ymd) || [];
              const isToday = ymd === todayStr;
              const isSelected = ymd === selectedDate;
              const inMonth = viewMode !== 'month' || dObj.getUTCMonth() === currentMonth;

              return (
                <div
                  key={ymd}
                  onClick={() => onSelectDate(ymd)}
                  className={`border-r border-b border-slate-200 p-1.5 cursor-pointer transition-colors ${
                    viewMode === 'day' ? 'min-h-[260px] p-4' : viewMode === 'week' ? 'min-h-[180px]' : 'min-h-[86px]'
                  } ${
                    isSelected
                      ? 'bg-blue-50/60'
                      : inMonth
                      ? 'bg-white hover:bg-slate-50/80'
                      : 'bg-slate-50/50 text-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`inline-flex items-center justify-center text-[11px] font-mono font-semibold ${
                        isToday
                          ? 'h-5 w-5 rounded-full bg-slate-900 text-white'
                          : isSelected
                          ? 'text-blue-700'
                          : inMonth
                          ? 'text-slate-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {dObj.getUTCDate()}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-400">
                        {dayItems.reduce((sum, x) => sum + (x.participants || 0), 0) > 0
                          ? `${dayItems.reduce((sum, x) => sum + (x.participants || 0), 0)}p`
                          : ''}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    {dayItems.slice(0, viewMode === 'month' ? 3 : 10).map((c) => {
                      const pillCls =
                        c.platform === 'leetcode'
                          ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          : c.platform === 'codeforces'
                          ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                          : c.platform === 'atcoder'
                          ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                          : 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100';
                      const shortLbl =
                        c.platform === 'leetcode'
                          ? 'LC'
                          : c.platform === 'codeforces'
                          ? 'CF'
                          : c.platform === 'atcoder'
                          ? 'AC'
                          : 'CC';
                      return (
                        <button
                          key={`${c.platform}::${c.contestId}`}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleContestClick(c);
                          }}
                          title={`${c.contestName}${c.timeRange ? ` (${c.timeRange})` : ''}${
                            c.isSynced ? ` · ${c.participants} participated` : ' · Upcoming'
                          }`}
                          className={`w-full text-left rounded-md border px-1.5 py-0.5 text-[10px] font-medium truncate block cursor-pointer ${pillCls}`}
                        >
                          <span className="font-bold mr-1">{shortLbl}</span>
                          {c.contestName}
                        </button>
                      );
                    })}
                    {viewMode === 'month' && dayItems.length > 3 && (
                      <span className="block text-[10px] text-slate-500 font-medium pl-1">
                        +{dayItems.length - 3} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
