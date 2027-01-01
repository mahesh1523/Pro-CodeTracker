import { useEffect, useState } from 'react';
import { RefreshCw, Loader2, MessageCircle } from 'lucide-react';
import { api } from '../api';
import { ContestCalendar, buildAllUpcomingReminderText } from '../components/ContestCalendar';

export function ContestCalendarPage({ onOpenContestResult, onNotify }) {
  const [calendarData, setCalendarData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncingContests, setSyncingContests] = useState(false);

  const loadCalendar = async () => {
    setLoading(true);
    try {
      const cal = await api.get('/api/contests/calendar');
      setCalendarData(cal);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCalendar().catch(() => {});
  }, []);

  const handleSyncRecentContests = async () => {
    setSyncingContests(true);
    try {
      const res = await api.post('/api/contests/sync-recent', {});
      onNotify?.(
        res.alreadyRunning
          ? 'Sync is already running — refreshing contests...'
          : 'Syncing recent contests & solved problems...'
      );
      const poll = setInterval(async () => {
        try {
          const st = await api.get('/api/sync/status');
          if (!st.isRunning) {
            clearInterval(poll);
            setSyncingContests(false);
            await loadCalendar();
            onNotify?.('Contest calendar refreshed!');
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

  const allUpcomingMsg = calendarData
    ? buildAllUpcomingReminderText(calendarData.contests, calendarData.today)
    : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Contest Calendar</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Schedule of upcoming and synced contests across LeetCode, CodeChef, Codeforces &amp; AtCoder.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {allUpcomingMsg && (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(allUpcomingMsg)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Share Upcoming on WhatsApp
            </a>
          )}
          <button
            onClick={handleSyncRecentContests}
            disabled={syncingContests}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer w-fit"
          >
            {syncingContests ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {syncingContests ? 'Syncing Contests...' : 'Sync Last Contest Solves'}
          </button>
        </div>
      </div>

      {loading && !calendarData ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-20 text-center text-xs text-slate-400">
          Loading contest calendar...
        </div>
      ) : (
        <ContestCalendar
          calendarData={calendarData}
          selectedDate=""
          selectedContestKey=""
          onSelectDate={(ymd) => onOpenContestResult?.({ mode: 'date', date: ymd })}
          onSelectContest={(key) => onOpenContestResult?.({ mode: 'contest', contestKey: key })}
        />
      )}
    </div>
  );
}
