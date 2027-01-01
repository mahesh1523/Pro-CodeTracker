import { db, getSettings, toPlainList } from './db.js';
import { getDateRange, todayInTz, formatDurationSeconds, formatDateInTz, fetchWithTimeout, getCodechefDivAndStars } from './utils.js';
import * as cheerio from 'cheerio';

const PLATFORMS = ['leetcode', 'codechef', 'codeforces', 'atcoder'];

function loadStudentsWithProfiles() {
  const students = toPlainList(
    db.prepare('SELECT * FROM students WHERE is_active = 1 ORDER BY name COLLATE NOCASE ASC').all()
  );
  const profiles = toPlainList(
    db.prepare("SELECT * FROM platform_profiles WHERE platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder')").all()
  );

  const profileMap = new Map();
  for (const p of profiles) {
    if (!profileMap.has(p.student_id)) profileMap.set(p.student_id, {});
    let notes = [];
    try {
      notes = JSON.parse(p.quality_notes_json || '[]');
    } catch {
      notes = [];
    }
    profileMap.get(p.student_id)[p.platform] = {
      platform: p.platform,
      handle: p.handle,
      status: p.status,
      sourceName: p.source_name,
      totalSolved: p.total_solved,
      easySolved: p.easy_solved,
      mediumSolved: p.medium_solved,
      hardSolved: p.hard_solved,
      rating: p.rating,
      maxRating: p.max_rating,
      rankLabel: p.rank_label,
      contestsCount: p.contests_count,
      hasSolveTimestamps: p.has_solve_timestamps,
      hasContestTimestamps: p.has_contest_timestamps,
      qualityNotes: notes,
      lastError: p.last_error,
      lastSyncedAt: p.last_synced_at,
    };
  }

  return students.map((s) => ({
    ...s,
    profiles: profileMap.get(s.id) || {},
  }));
}

export function getOverallLeaderboard({ sort = 'total', department = '', year = '' } = {}) {
  const students = loadStudentsWithProfiles();

  let rows = students
    .filter((s) => {
      if (department && (s.department || '').toLowerCase() !== department.toLowerCase()) return false;
      if (year && String(s.year || '') !== String(year)) return false;
      return true;
    })
    .map((s) => {
      const lc = s.profiles.leetcode || null;
      const cc = s.profiles.codechef || null;
      const cf = s.profiles.codeforces || null;
      const ac = s.profiles.atcoder || null;

      const lcSolved = lc?.totalSolved ?? null;
      const ccSolved = cc?.totalSolved ?? null;
      const cfSolved = cf?.totalSolved ?? null;
      const acSolved = ac?.totalSolved ?? null;

      const hasAnySolved = lcSolved != null || ccSolved != null || cfSolved != null || acSolved != null;
      const totalVerifiedSolved = hasAnySolved
        ? (lcSolved || 0) + (ccSolved || 0) + (cfSolved || 0) + (acSolved || 0)
        : 0;

      const configuredPlatforms = [
        s.leetcode_username,
        s.codechef_username,
        s.codeforces_handle,
        s.atcoder_handle,
      ].filter(Boolean).length;
      const syncedPlatforms = [lc, cc, cf, ac].filter((p) => p && ['ok', 'partial'].includes(p.status)).length;
      const blockedOrErrorPlatforms = [lc, cc, cf, ac]
        .filter((p) => p && ['error', 'blocked', 'rate_limited', 'not_found'].includes(p.status))
        .map((p) => p.platform);

      const latestSync =
        [lc?.lastSyncedAt, cc?.lastSyncedAt, cf?.lastSyncedAt, ac?.lastSyncedAt]
          .filter(Boolean)
          .sort()
          .pop() || null;

      const totalContests =
        (lc?.contestsCount || 0) + (cc?.contestsCount || 0) + (cf?.contestsCount || 0) + (ac?.contestsCount || 0);

      const ratingsAvailable = [lc?.rating, cc?.rating, cf?.rating, ac?.rating].filter((r) => typeof r === 'number');
      const avgRating =
        ratingsAvailable.length > 0
          ? Math.round(ratingsAvailable.reduce((a, b) => a + b, 0) / ratingsAvailable.length)
          : null;

      return {
        studentId: s.id,
        name: s.name,
        rollNo: s.roll_no,
        department: s.department,
        year: s.year,
        codolioUrl: s.codolio_url,
        codolioStatus: s.codolio_status,
        codolioNote: s.codolio_note,
        codolioTotalRef: s.codolio_total_ref,
        totalSolved: totalVerifiedSolved,
        hasAnySolved,
        totalContests,
        avgRating,
        configuredPlatforms,
        syncedPlatforms,
        blockedOrErrorPlatforms,
        latestSync,
        platforms: {
          leetcode: {
            handle: s.leetcode_username,
            solved: lcSolved,
            easy: lc?.easySolved ?? null,
            medium: lc?.mediumSolved ?? null,
            hard: lc?.hardSolved ?? null,
            rating: lc?.rating ?? null,
            status: lc?.status || (s.leetcode_username ? 'pending' : 'not_configured'),
            lastSyncedAt: lc?.lastSyncedAt || null,
            lastError: lc?.lastError || null,
          },
          codechef: (() => {
            const { division, stars } = getCodechefDivAndStars(cc?.rating ?? null, cc?.rankLabel || null);
            return {
              handle: s.codechef_username,
              solved: ccSolved,
              rating: cc?.rating ?? null,
              rankLabel: cc?.rankLabel || null,
              division,
              stars,
              status: cc?.status || (s.codechef_username ? 'pending' : 'not_configured'),
              lastSyncedAt: cc?.lastSyncedAt || null,
              lastError: cc?.lastError || null,
            };
          })(),
          codeforces: {
            handle: s.codeforces_handle,
            solved: cfSolved,
            rating: cf?.rating ?? null,
            maxRating: cf?.maxRating ?? null,
            status: cf?.status || (s.codeforces_handle ? 'pending' : 'not_configured'),
            lastSyncedAt: cf?.lastSyncedAt || null,
            lastError: cf?.lastError || null,
          },
          atcoder: {
            handle: s.atcoder_handle,
            solved: acSolved,
            rating: ac?.rating ?? null,
            maxRating: ac?.maxRating ?? null,
            status: ac?.status || (s.atcoder_handle ? 'pending' : 'not_configured'),
            lastSyncedAt: ac?.lastSyncedAt || null,
            lastError: ac?.lastError || null,
          },
        },
      };
    });

  rows.sort((a, b) => {
    switch (sort) {
      case 'lc_solved':
        return (b.platforms.leetcode.solved ?? -1) - (a.platforms.leetcode.solved ?? -1) || b.totalSolved - a.totalSolved;
      case 'lc_rating':
        return (b.platforms.leetcode.rating ?? -1) - (a.platforms.leetcode.rating ?? -1) || b.totalSolved - a.totalSolved;
      case 'cc_solved':
        return (b.platforms.codechef.solved ?? -1) - (a.platforms.codechef.solved ?? -1) || b.totalSolved - a.totalSolved;
      case 'cc_rating':
        return (b.platforms.codechef.rating ?? -1) - (a.platforms.codechef.rating ?? -1) || b.totalSolved - a.totalSolved;
      case 'cf_solved':
        return (b.platforms.codeforces.solved ?? -1) - (a.platforms.codeforces.solved ?? -1) || b.totalSolved - a.totalSolved;
      case 'cf_rating':
        return (b.platforms.codeforces.rating ?? -1) - (a.platforms.codeforces.rating ?? -1) || b.totalSolved - a.totalSolved;
      case 'ac_solved':
        return (b.platforms.atcoder.solved ?? -1) - (a.platforms.atcoder.solved ?? -1) || b.totalSolved - a.totalSolved;
      case 'ac_rating':
        return (b.platforms.atcoder.rating ?? -1) - (a.platforms.atcoder.rating ?? -1) || b.totalSolved - a.totalSolved;
      case 'total':
      default:
        return b.totalSolved - a.totalSolved || (b.avgRating ?? -1) - (a.avgRating ?? -1) || a.name.localeCompare(b.name);
    }
  });

  let prevMetric = null;
  let rank = 0;
  rows = rows.map((row, idx) => {
    const metricVal =
      sort === 'lc_solved' ? row.platforms.leetcode.solved :
      sort === 'lc_rating' ? row.platforms.leetcode.rating :
      sort === 'cc_solved' ? row.platforms.codechef.solved :
      sort === 'cc_rating' ? row.platforms.codechef.rating :
      sort === 'cf_solved' ? row.platforms.codeforces.solved :
      sort === 'cf_rating' ? row.platforms.codeforces.rating :
      sort === 'ac_solved' ? row.platforms.atcoder.solved :
      sort === 'ac_rating' ? row.platforms.atcoder.rating :
      row.totalSolved;
    if (idx === 0 || metricVal !== prevMetric) {
      rank = idx + 1;
      prevMetric = metricVal;
    }
    return { ...row, rank };
  });

  return {
    sort,
    totalStudents: rows.length,
    methodologyNote:
      'Total Solved sums verified problems from LeetCode, CodeChef, Codeforces, and AtCoder IDs resolved from each student’s Codolio link.',
    rows,
  };
}

function buildActivityIndexes(dateList) {
  const start = dateList[0];
  const end = dateList[dateList.length - 1];

  const exactRows = toPlainList(
    db
      .prepare(
        `SELECT student_id, platform, solved_date, COUNT(*) AS cnt
         FROM solved_submissions
         WHERE platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder') AND solved_date BETWEEN ? AND ?
         GROUP BY student_id, platform, solved_date`
      )
      .all(start, end)
  );
  const exactMap = new Map();
  for (const r of exactRows) {
    exactMap.set(`${r.student_id}:${r.platform}:${r.solved_date}`, Number(r.cnt));
  }

  const actRows = toPlainList(
    db
      .prepare(
        `SELECT student_id, platform, activity_date, count, metric_type
         FROM daily_activity
         WHERE platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder') AND activity_date BETWEEN ? AND ?`
      )
      .all(start, end)
  );
  const actMap = new Map();
  for (const r of actRows) {
    actMap.set(`${r.student_id}:${r.platform}:${r.activity_date}`, {
      count: Number(r.count),
      metricType: r.metric_type,
    });
  }

  const snapRows = toPlainList(
    db
      .prepare(
        `SELECT student_id, platform, snapshot_date, total_solved
         FROM metric_snapshots
         WHERE platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder') AND snapshot_date <= ? AND total_solved IS NOT NULL
         ORDER BY student_id, platform, snapshot_date ASC`
      )
      .all(end)
  );
  const snapByKey = new Map();
  for (const r of snapRows) {
    const k = `${r.student_id}:${r.platform}`;
    if (!snapByKey.has(k)) snapByKey.set(k, []);
    snapByKey.get(k).push({ date: r.snapshot_date, total: Number(r.total_solved) });
  }

  return { exactMap, actMap, snapByKey };
}

function getSnapshotDeltaForDate(snaps, date) {
  if (!snaps || snaps.length < 2) return null;
  const currentIdx = snaps.findIndex((s) => s.date === date);
  if (currentIdx <= 0) return null;
  const diff = snaps[currentIdx].total - snaps[currentIdx - 1].total;
  return diff >= 0 ? diff : null;
}

function getSnapshotDeltaForWindow(snaps, startDate, endDate) {
  if (!snaps || snaps.length === 0) return null;
  const inWindow = snaps.filter((s) => s.date >= startDate && s.date <= endDate);
  if (inWindow.length === 0) return null;
  const latest = inWindow[inWindow.length - 1];
  const before = snaps.filter((s) => s.date < startDate);
  const baseline = before.length > 0 ? before[before.length - 1] : inWindow[0];
  if (!baseline || baseline.date === latest.date) return null;
  const diff = latest.total - baseline.total;
  return diff >= 0 ? diff : null;
}

export function getPeriodLeaderboard({ mode = 'daily', date = null, department = '', year = '' } = {}) {
  const settings = getSettings();
  const targetDate = date || todayInTz(settings.timezone);
  const days = mode === 'weekly' ? 7 : 1;
  const dates = getDateRange(targetDate, days);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const students = loadStudentsWithProfiles();
  const { exactMap, actMap, snapByKey } = buildActivityIndexes(dates);

  let rows = students
    .filter((s) => {
      if (department && (s.department || '').toLowerCase() !== department.toLowerCase()) return false;
      if (year && String(s.year || '') !== String(year)) return false;
      return true;
    })
    .map((s) => {
      const perDate = dates.map((d) => {
        let dayTotal = 0;

        const lcExact = exactMap.get(`${s.id}:leetcode:${d}`);
        const lcCal = actMap.get(`${s.id}:leetcode:${d}`);
        const lcDelta = getSnapshotDeltaForDate(snapByKey.get(`${s.id}:leetcode`), d);
        const lcVal = lcExact ?? lcDelta ?? (lcCal ? lcCal.count : null);
        if (lcVal != null) dayTotal += lcVal;

        const ccDelta = getSnapshotDeltaForDate(snapByKey.get(`${s.id}:codechef`), d);
        if (ccDelta != null) dayTotal += ccDelta;

        const cfExact = exactMap.get(`${s.id}:codeforces:${d}`);
        if (cfExact != null) dayTotal += cfExact;

        const acExact = exactMap.get(`${s.id}:atcoder:${d}`);
        if (acExact != null) dayTotal += acExact;

        return { date: d, count: dayTotal };
      });

      let lcSum = null;
      let lcSource = 'missing';
      if (s.leetcode_username) {
        const lcSnaps = snapByKey.get(`${s.id}:leetcode`);
        const lcWinDelta =
          mode === 'weekly'
            ? getSnapshotDeltaForWindow(lcSnaps, startDate, endDate)
            : getSnapshotDeltaForDate(lcSnaps, targetDate);

        const exactLcSum = dates.reduce((acc, d) => acc + (exactMap.get(`${s.id}:leetcode:${d}`) || 0), 0);
        const calLcSum = dates.reduce((acc, d) => acc + (actMap.get(`${s.id}:leetcode:${d}`)?.count || 0), 0);

        if (lcWinDelta != null) {
          lcSum = lcWinDelta;
          lcSource = 'snapshot_delta';
        } else if (exactLcSum > 0) {
          lcSum = exactLcSum;
          lcSource = 'recent_20';
        } else if (calLcSum > 0) {
          lcSum = calLcSum;
          lcSource = 'calendar';
        } else if (s.profiles.leetcode?.status === 'ok') {
          lcSum = 0;
          lcSource = s.profiles.leetcode.hasSolveTimestamps === 'recent_only' ? 'recent_20' : 'calendar';
        }
      }

      let ccSum = null;
      let ccSource = 'missing';
      if (s.codechef_username) {
        const ccSnaps = snapByKey.get(`${s.id}:codechef`);
        const ccDelta =
          mode === 'weekly'
            ? getSnapshotDeltaForWindow(ccSnaps, startDate, endDate)
            : getSnapshotDeltaForDate(ccSnaps, targetDate);
        if (ccDelta != null) {
          ccSum = ccDelta;
          ccSource = 'snapshot_delta';
        }
      }

      let cfSum = null;
      let cfSource = 'missing';
      if (s.codeforces_handle) {
        const cfExactSum = dates.reduce((acc, d) => acc + (exactMap.get(`${s.id}:codeforces:${d}`) || 0), 0);
        cfSum = cfExactSum;
        cfSource = s.profiles.codeforces?.hasSolveTimestamps === 'full' ? 'exact' : 'missing';
      }

      let acSum = null;
      let acSource = 'missing';
      if (s.atcoder_handle) {
        const acExactSum = dates.reduce((acc, d) => acc + (exactMap.get(`${s.id}:atcoder:${d}`) || 0), 0);
        acSum = acExactSum;
        acSource = s.profiles.atcoder?.hasSolveTimestamps === 'full' ? 'exact' : 'missing';
      }

      const totalCount = (lcSum || 0) + (ccSum || 0) + (cfSum || 0) + (acSum || 0);
      const activeDays = perDate.filter((d) => d.count > 0).length;

      return {
        studentId: s.id,
        name: s.name,
        rollNo: s.roll_no,
        department: s.department,
        year: s.year,
        total: totalCount,
        activeDays,
        platforms: {
          leetcode: { count: lcSum, source: lcSource, handle: s.leetcode_username, missingInCodolio: !s.leetcode_username },
          codechef: { count: ccSum, source: ccSource, handle: s.codechef_username, missingInCodolio: !s.codechef_username },
          codeforces: { count: cfSum, source: cfSource, handle: s.codeforces_handle, missingInCodolio: !s.codeforces_handle },
          atcoder: { count: acSum, source: acSource, handle: s.atcoder_handle, missingInCodolio: !s.atcoder_handle },
        },
        sparkline: perDate,
      };
    });

  rows.sort((a, b) => b.total - a.total || b.activeDays - a.activeDays || a.name.localeCompare(b.name));

  let prev = null;
  let rank = 0;
  rows = rows.map((r, idx) => {
    if (idx === 0 || r.total !== prev) {
      rank = idx + 1;
      prev = r.total;
    }
    return { ...r, rank };
  });

  return {
    mode,
    startDate,
    endDate,
    timezone: settings.timezone,
    methodologyNote:
      'Codeforces & AtCoder use exact unique timestamps. LeetCode uses snapshot deltas, recent ~20 timestamps, or calendar counts. CodeChef uses daily snapshots.',
    rows,
  };
}

export function getContestDayLeaderboard({ platform = '', contestId = '', date = '' } = {}) {
  const settings = getSettings();
  let mode = 'date';
  let selectedDate = date || null;
  let contestMeta = null;
  let rawResults = [];

  if (platform && contestId) {
    mode = 'contest';
    rawResults = toPlainList(
      db
        .prepare(
          `SELECT cr.*, s.name AS student_name, s.roll_no, s.department, s.year,
                  s.leetcode_username, s.codechef_username, s.codeforces_handle, s.atcoder_handle
           FROM contest_results cr
           JOIN students s ON s.id = cr.student_id
           WHERE s.is_active = 1 AND cr.platform = ? AND cr.contest_id = ?`
        )
        .all(platform, contestId)
    );
    const metaRow = db
      .prepare('SELECT * FROM contests WHERE platform = ? AND contest_id = ?')
      .get(platform, contestId);
    contestMeta = metaRow ? { ...metaRow } : null;
  } else {
    if (!selectedDate) {
      const latest = db
        .prepare(
          `SELECT contest_date FROM contest_results cr
           JOIN students s ON s.id = cr.student_id
           WHERE s.is_active = 1 AND cr.contest_date IS NOT NULL
           ORDER BY cr.contest_date DESC LIMIT 1`
        )
        .get();
      selectedDate = latest?.contest_date || todayInTz(settings.timezone);
    }
    rawResults = toPlainList(
      db
        .prepare(
          `SELECT cr.*, s.name AS student_name, s.roll_no, s.department, s.year,
                  s.leetcode_username, s.codechef_username, s.codeforces_handle, s.atcoder_handle
           FROM contest_results cr
           JOIN students s ON s.id = cr.student_id
           WHERE s.is_active = 1 AND cr.contest_date = ?`
        )
        .all(selectedDate)
    );
  }

  const formatClockInTz = (epochSec) => {
    if (epochSec == null || !Number.isFinite(epochSec)) return null;
    try {
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: settings.timezone,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(epochSec * 1000));
    } catch {
      return null;
    }
  };

  const subCountRows = toPlainList(
    db
      .prepare(
        `SELECT student_id, platform, UPPER(contest_id) AS cid, COUNT(*) AS cnt,
                MIN(solved_at) AS min_at, MAX(solved_at) AS max_at
         FROM solved_submissions
         WHERE contest_id IS NOT NULL
         GROUP BY student_id, platform, UPPER(contest_id)`
      )
      .all()
  );
  const subCountMap = new Map();
  for (const sc of subCountRows) {
    subCountMap.set(`${sc.student_id}:${sc.platform}:${sc.cid}`, sc);
  }

  const timingBreakdown = { exact: 0, finish_only: 0, date_only: 0, missing: 0 };

  let rows = rawResults.map((r) => {
    const q = r.timing_quality || 'missing';
    if (q in timingBreakdown) timingBreakdown[q]++;
    else timingBreakdown.missing++;

    const handle =
      r.platform === 'leetcode'
        ? r.leetcode_username
        : r.platform === 'codechef'
        ? r.codechef_username
        : r.platform === 'codeforces'
        ? r.codeforces_handle
        : r.atcoder_handle;
    const subInfo = subCountMap.get(`${r.student_id}:${r.platform}:${String(r.contest_id || '').toUpperCase()}`);

    const problemsSolved = r.problems_solved != null ? r.problems_solved : subInfo ? Number(subInfo.cnt) : null;

    let startedEpoch = null;
    let endedEpoch = null;
    let totalTimeCostSeconds = r.finish_time_seconds ?? null;

    if (r.start_time != null && r.earliest_solve_seconds != null) {
      startedEpoch = r.start_time + r.earliest_solve_seconds;
    } else if (subInfo?.min_at != null) {
      startedEpoch = Number(subInfo.min_at);
    } else if (r.platform === 'leetcode' && r.start_time != null && r.finish_time_seconds != null) {
      startedEpoch = r.start_time;
    }

    if (r.start_time != null && r.latest_solve_seconds != null) {
      endedEpoch = r.start_time + r.latest_solve_seconds;
    } else if (r.start_time != null && r.finish_time_seconds != null) {
      endedEpoch = r.start_time + r.finish_time_seconds;
    } else if (subInfo?.max_at != null) {
      endedEpoch = Number(subInfo.max_at);
    }

    if (totalTimeCostSeconds == null && startedEpoch != null && endedEpoch != null && endedEpoch >= startedEpoch) {
      totalTimeCostSeconds = endedEpoch - startedEpoch;
    }

    return {
      studentId: r.student_id,
      name: r.student_name,
      rollNo: r.roll_no,
      department: r.department,
      year: r.year,
      platform: r.platform,
      handle,
      contestId: r.contest_id,
      contestName: r.contest_name,
      contestUrl: r.contest_url,
      contestDate: r.contest_date,
      problemsSolved,
      totalProblems: r.total_problems,
      rankOfficial: r.rank,
      penalty: r.penalty,
      oldRating: r.old_rating,
      newRating: r.new_rating,
      ratingDelta: r.rating_delta,
      startTime: r.start_time,
      endTime: r.end_time,
      startedAtFormatted: formatClockInTz(startedEpoch),
      endedAtFormatted: formatClockInTz(endedEpoch),
      finishTimeSeconds: totalTimeCostSeconds,
      finishTimeFormatted: formatDurationSeconds(totalTimeCostSeconds),
      totalTimeCostFormatted: formatDurationSeconds(totalTimeCostSeconds),
      timingQuality: q,
      timingNote: r.timing_note,
      rawSource: r.raw_source,
    };
  });

  rows.sort((a, b) => {
    const aSolved = a.problemsSolved ?? -1;
    const bSolved = b.problemsSolved ?? -1;
    if (bSolved !== aSolved) return bSolved - aSolved;

    if (a.finishTimeSeconds != null && b.finishTimeSeconds != null && a.finishTimeSeconds !== b.finishTimeSeconds) {
      return a.finishTimeSeconds - b.finishTimeSeconds;
    }

    const aRank = a.rankOfficial ?? Number.MAX_SAFE_INTEGER;
    const bRank = b.rankOfficial ?? Number.MAX_SAFE_INTEGER;
    if (aRank !== bRank) return aRank - bRank;

    return a.name.localeCompare(b.name);
  });

  rows = rows.map((r, idx) => {
    let rank = idx + 1;
    let tiedWithoutTiming = false;
    if (idx > 0) {
      const prev = rows[idx - 1];
      const sameSolved = prev.problemsSolved === r.problemsSolved;
      const missingTiming =
        prev.finishTimeSeconds == null || r.finishTimeSeconds == null ||
        prev.timingQuality === 'date_only' || r.timingQuality === 'date_only';
      const sameRankOrNoRank =
        (prev.rankOfficial == null && r.rankOfficial == null) || prev.rankOfficial === r.rankOfficial;
      if (sameSolved && missingTiming && sameRankOrNoRank) {
        rank = prev.rank;
        tiedWithoutTiming = true;
      }
    }
    return { ...r, rank, tiedWithoutTiming };
  });

  const total = rows.length;
  const limitedCount = timingBreakdown.finish_only + timingBreakdown.date_only + timingBreakdown.missing;
  const hasMissingOrLimitedTiming = total > 0 && limitedCount > 0;

  let timingStatusBanner = null;
  if (total === 0) {
    timingStatusBanner = {
      level: 'info',
      title: 'No contest results found for this selection.',
      detail: 'Sync student Codolio profiles to populate LeetCode, CodeChef (Starters & Monday Munch), Codeforces, and AtCoder contests.',
    };
  } else if (timingBreakdown.exact === total) {
    timingStatusBanner = {
      level: 'exact',
      title: 'Full timing data available',
      detail: `All ${total} participant(s) have exact contest solve timestamps.`,
    };
  } else if (timingBreakdown.exact === 0 && timingBreakdown.finish_only > 0) {
    timingStatusBanner = {
      level: 'limited',
      title: 'Limited timing data (finish time only)',
      detail: `${timingBreakdown.finish_only} participant(s) have total finish time. ${
        timingBreakdown.date_only + timingBreakdown.missing > 0
          ? `${timingBreakdown.date_only + timingBreakdown.missing} participant(s) are missing timing data.`
          : ''
      }`,
    };
  } else {
    timingStatusBanner = {
      level: 'warning',
      title: 'Timing data is missing or limited for some participants',
      detail: `${timingBreakdown.exact} exact · ${timingBreakdown.finish_only} finish-time only · ${timingBreakdown.date_only} date/rank only · ${timingBreakdown.missing} missing timing.`,
    };
  }

  return {
    mode,
    selectedDate,
    contest: contestMeta,
    totalParticipants: total,
    timingBreakdown,
    hasMissingOrLimitedTiming,
    timingStatusBanner,
    top3: rows.slice(0, 3),
    rows,
  };
}

export function getAvailableContestsAndDates() {
  const contests = toPlainList(
    db
      .prepare(
        `SELECT cr.platform, cr.contest_id, cr.contest_name, cr.contest_date, cr.contest_url,
                COUNT(*) AS participants,
                SUM(CASE WHEN cr.timing_quality = 'exact' THEN 1 ELSE 0 END) AS exact_count,
                SUM(CASE WHEN cr.timing_quality = 'finish_only' THEN 1 ELSE 0 END) AS finish_only_count,
                SUM(CASE WHEN cr.timing_quality IN ('date_only', 'missing') THEN 1 ELSE 0 END) AS missing_count
         FROM contest_results cr
         JOIN students s ON s.id = cr.student_id
         WHERE s.is_active = 1
         GROUP BY cr.platform, cr.contest_id
         ORDER BY COALESCE(cr.contest_date, '') DESC, cr.start_time DESC
         LIMIT 150`
      )
      .all()
  );

  const dates = toPlainList(
    db
      .prepare(
        `SELECT cr.contest_date AS date,
                COUNT(*) AS entries,
                COUNT(DISTINCT cr.student_id) AS students,
                GROUP_CONCAT(DISTINCT UPPER(cr.platform)) AS platforms_label,
                GROUP_CONCAT(DISTINCT cr.contest_name) AS contest_names
         FROM contest_results cr
         JOIN students s ON s.id = cr.student_id
         WHERE s.is_active = 1 AND cr.contest_date IS NOT NULL
         GROUP BY cr.contest_date
         ORDER BY cr.contest_date DESC
         LIMIT 60`
      )
      .all()
  );

  return { contests, dates };
}

let cachedUpcomingContests = { fetchedAt: 0, items: [] };

function formatTimeRange(startSec, durationSec, timeZone) {
  if (!startSec) return null;
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const startStr = fmt.format(new Date(startSec * 1000));
  if (!durationSec) return startStr;
  const endStr = fmt.format(new Date((startSec + durationSec) * 1000));
  return `${startStr} - ${endStr}`;
}

async function fetchUpcomingContestsCached(timeZone) {
  if (Date.now() - cachedUpcomingContests.fetchedAt < 15 * 60 * 1000) {
    return cachedUpcomingContests.items;
  }

  const items = [];
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. LeetCode upcoming contests
  try {
    const res = await fetchWithTimeout(
      'https://leetcode.com/graphql',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          query: '{ topTwoContests { title titleSlug startTime duration } }',
        }),
      },
      8000
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      for (const c of json?.data?.topTwoContests || []) {
        const startSec = Number(c.startTime);
        const durSec = Number(c.duration || 5400);
        if (!Number.isFinite(startSec)) continue;
        items.push({
          platform: 'leetcode',
          contestId: c.titleSlug,
          contestName: c.title,
          contestDate: formatDateInTz(startSec, timeZone),
          startTime: startSec,
          durationSeconds: durSec,
          timeRange: formatTimeRange(startSec, durSec, timeZone),
          url: `https://leetcode.com/contest/${c.titleSlug}/`,
          status: nowSec >= startSec && nowSec <= startSec + durSec ? 'live' : nowSec < startSec ? 'upcoming' : 'finished',
          participants: 0,
          isSynced: false,
        });
      }
    }
  } catch {
    // ignore transient failure
  }

  // 2. CodeChef upcoming/present contests (Starters + Monday Munch)
  try {
    const res = await fetchWithTimeout(
      'https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all',
      { headers: { Accept: 'application/json' } },
      8000
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const list = [...(json?.present_contests || []), ...(json?.future_contests || [])].slice(0, 15);
      for (const c of list) {
        const startMs = Date.parse(c.contest_start_date_iso || '');
        if (Number.isNaN(startMs)) continue;
        const startSec = Math.floor(startMs / 1000);
        const durSec = Number(c.contest_duration || 120) * 60;
        const code = String(c.contest_code || '').toUpperCase();
        items.push({
          platform: 'codechef',
          contestId: code,
          contestName: c.contest_name || code,
          contestDate: formatDateInTz(startSec, timeZone),
          startTime: startSec,
          durationSeconds: durSec,
          timeRange: formatTimeRange(startSec, durSec, timeZone),
          url: `https://www.codechef.com/${encodeURIComponent(code)}`,
          status: nowSec >= startSec && nowSec <= startSec + durSec ? 'live' : nowSec < startSec ? 'upcoming' : 'finished',
          participants: 0,
          isSynced: false,
        });
      }
    }
  } catch {
    // ignore transient failure
  }

  // 3. Codeforces upcoming contests (Official API)
  try {
    const res = await fetchWithTimeout('https://codeforces.com/api/contest.list?gym=false', {}, 8000);
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const upcoming = (json?.result || [])
        .filter((c) => c.phase === 'BEFORE' || c.phase === 'CODING')
        .sort((a, b) => (a.startTimeSeconds || 0) - (b.startTimeSeconds || 0))
        .slice(0, 10);
      for (const c of upcoming) {
        const startSec = Number(c.startTimeSeconds);
        const durSec = Number(c.durationSeconds || 7200);
        if (!Number.isFinite(startSec)) continue;
        items.push({
          platform: 'codeforces',
          contestId: String(c.id),
          contestName: c.name,
          contestDate: formatDateInTz(startSec, timeZone),
          startTime: startSec,
          durationSeconds: durSec,
          timeRange: formatTimeRange(startSec, durSec, timeZone),
          url: `https://codeforces.com/contest/${c.id}`,
          status: c.phase === 'CODING' ? 'live' : 'upcoming',
          participants: 0,
          isSynced: false,
        });
      }
    }
  } catch {
    // ignore transient failure
  }

  // 4. AtCoder upcoming contests (Official contest listing HTML)
  try {
    const res = await fetchWithTimeout('https://atcoder.jp/contests/', { headers: { Accept: 'text/html' } }, 8000);
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      $('#contest-table-upcoming tbody tr').slice(0, 8).each((_, tr) => {
        const tds = $(tr).find('td');
        const timeHref = $(tds[0]).find('a').attr('href') || '';
        const isoMatch = timeHref.match(/iso=(\d{8}T\d{4})/);
        const nameAnchor = $(tds[1]).find('a');
        const name = nameAnchor.text().trim();
        const href = nameAnchor.attr('href') || '';
        const durText = $(tds[2]).text().trim();
        const cid = href.split('/').filter(Boolean).pop();
        if (!cid || !name) return;

        let startSec = null;
        if (isoMatch) {
          const s = isoMatch[1];
          const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:00+09:00`;
          const ms = Date.parse(iso);
          if (!Number.isNaN(ms)) startSec = Math.floor(ms / 1000);
        }
        let durSec = 6000;
        const dm = durText.match(/^(\d+):(\d+)$/);
        if (dm) durSec = Number(dm[1]) * 3600 + Number(dm[2]) * 60;
        if (!startSec) return;

        items.push({
          platform: 'atcoder',
          contestId: cid,
          contestName: name,
          contestDate: formatDateInTz(startSec, timeZone),
          startTime: startSec,
          durationSeconds: durSec,
          timeRange: formatTimeRange(startSec, durSec, timeZone),
          url: `https://atcoder.jp/contests/${cid}`,
          status: nowSec >= startSec && nowSec <= startSec + durSec ? 'live' : 'upcoming',
          participants: 0,
          isSynced: false,
        });
      });
    }
  } catch {
    // ignore transient failure
  }

  cachedUpcomingContests = { fetchedAt: Date.now(), items };
  return items;
}

export async function getContestCalendarData() {
  const settings = getSettings();
  const today = todayInTz(settings.timezone);

  const syncedRows = toPlainList(
    db
      .prepare(
        `SELECT cr.platform, cr.contest_id, cr.contest_name, cr.contest_date, cr.contest_url,
                MAX(cr.start_time) AS start_time,
                MAX(cr.end_time) AS end_time,
                COUNT(*) AS participants
         FROM contest_results cr
         JOIN students s ON s.id = cr.student_id
         WHERE s.is_active = 1
         GROUP BY cr.platform, cr.contest_id
         ORDER BY COALESCE(cr.contest_date, '') DESC, MAX(cr.start_time) DESC
         LIMIT 200`
      )
      .all()
  );

  const byKey = new Map();
  for (const r of syncedRows) {
    const key = `${r.platform}::${r.contest_id}`;
    const durSec =
      r.start_time && r.end_time && r.end_time > r.start_time
        ? r.end_time - r.start_time
        : r.platform === 'leetcode'
        ? 5400
        : r.platform === 'atcoder'
        ? 6000
        : 7200;
    byKey.set(key, {
      platform: r.platform,
      contestId: r.contest_id,
      contestName: r.contest_name,
      contestDate: r.contest_date,
      startTime: r.start_time || null,
      durationSeconds: durSec,
      timeRange: r.start_time ? formatTimeRange(r.start_time, durSec, settings.timezone) : null,
      url: r.contest_url,
      status: 'finished',
      participants: Number(r.participants),
      isSynced: true,
    });
  }

  const upcoming = await fetchUpcomingContestsCached(settings.timezone);
  for (const u of upcoming) {
    const key = `${u.platform}::${u.contestId}`;
    if (!byKey.has(key)) {
      byKey.set(key, u);
    }
  }

  const contests = Array.from(byKey.values()).sort((a, b) => {
    const da = a.contestDate || '';
    const dbDate = b.contestDate || '';
    if (da !== dbDate) return da.localeCompare(dbDate);
    return (a.startTime || 0) - (b.startTime || 0);
  });

  return {
    today,
    timezone: settings.timezone,
    contests,
  };
}

export function getOverviewMetrics() {
  const settings = getSettings();
  const today = todayInTz(settings.timezone);

  const overall = getOverallLeaderboard({ sort: 'total' });
  const contestDay = getContestDayLeaderboard({});

  const platformHealth = {};
  for (const plat of PLATFORMS) {
    platformHealth[plat] = { ok: 0, partial: 0, error: 0, not_configured: 0, pending: 0 };
  }
  for (const r of overall.rows) {
    for (const plat of PLATFORMS) {
      const st = r.platforms[plat].status;
      if (st === 'ok') platformHealth[plat].ok++;
      else if (st === 'partial') platformHealth[plat].partial++;
      else if (st === 'not_configured') platformHealth[plat].not_configured++;
      else if (st === 'pending') platformHealth[plat].pending++;
      else platformHealth[plat].error++;
    }
  }

  const lastRun = db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 1').get();

  return {
    today,
    timezone: settings.timezone,
    institutionName: settings.institutionName,
    enrolledCount: overall.totalStudents,
    maxStudents: 67,
    top5Overall: overall.rows.slice(0, 5),
    contestDay,
    platformHealth,
    lastSyncRun: lastRun ? { ...lastRun } : null,
  };
}
