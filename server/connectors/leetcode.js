import { fetchWithTimeout, formatDateInTz, sleep } from '../utils.js';

const LC_GRAPHQL = 'https://leetcode.com/graphql';

const PROFILE_QUERY = `
query getUserProfileData($username: String!, $limit: Int!) {
  matchedUser(username: $username) {
    username
    submitStatsGlobal {
      acSubmissionNum {
        difficulty
        count
      }
    }
    userCalendar {
      submissionCalendar
    }
  }
  userContestRanking(username: $username) {
    attendedContestsCount
    rating
    globalRanking
  }
  userContestRankingHistory(username: $username) {
    attended
    ranking
    rating
    problemsSolved
    totalProblems
    finishTimeInSeconds
    contest {
      title
      startTime
    }
  }
  recentAcSubmissionList(username: $username, limit: $limit) {
    id
    title
    titleSlug
    timestamp
  }
}
`;

function slugifyContest(title) {
  return String(title || 'contest')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Fetch public LeetCode stats using LeetCode's public GraphQL endpoint.
 * Explicitly documents limitations:
 * - recentAcSubmissionList only exposes the latest ~20 accepted submissions.
 * - submissionCalendar gives daily submission counts (not unique problems).
 * - contest ranking history gives finishTimeInSeconds (no per-problem timestamps).
 */
export async function syncLeetcodeUser(username, timeZone) {
  const base = {
    platform: 'leetcode',
    handle: username,
    status: 'error',
    sourceName: 'LeetCode Public GraphQL',
    httpStatus: null,
    totalSolved: null,
    easySolved: null,
    mediumSolved: null,
    hardSolved: null,
    rating: null,
    maxRating: null,
    rankLabel: null,
    contestsCount: null,
    hasSolveTimestamps: 'none',
    hasContestTimestamps: 'none',
    qualityNotes: [],
    error: null,
    submissions: [],
    dailyCalendarCounts: {}, // YYYY-MM-DD -> submission count (NOT unique solved)
    contests: [],
    catalogContests: [],
  };

  if (!username) {
    base.status = 'not_configured';
    base.error = 'No LeetCode username configured.';
    return base;
  }

  try {
    const res = await fetchWithTimeout(
      LC_GRAPHQL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Referer: `https://leetcode.com/u/${encodeURIComponent(username)}/`,
        },
        body: JSON.stringify({
          query: PROFILE_QUERY,
          variables: { username, limit: 20 },
        }),
      },
      15000
    );

    base.httpStatus = res.status;

    if (res.status === 403 || res.status === 429) {
      base.status = res.status === 429 ? 'rate_limited' : 'blocked';
      base.error = `LeetCode returned HTTP ${res.status}. Only permitted public data can be synced.`;
      return base;
    }

    if (!res.ok) {
      base.status = 'error';
      base.error = `LeetCode GraphQL returned HTTP ${res.status}.`;
      return base;
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      base.status = 'blocked';
      base.error = 'LeetCode returned non-JSON response (possible challenge/block). Not bypassed.';
      return base;
    }

    const json = await res.json();
    const matchedUser = json?.data?.matchedUser;

    if (!matchedUser) {
      const errMsg = json?.errors?.[0]?.message || `LeetCode user "${username}" not found.`;
      base.status = /not exist|not found/i.test(errMsg) ? 'not_found' : 'error';
      base.error = errMsg;
      return base;
    }

    // 1. Difficulty breakdown & total solved
    const acStats = matchedUser.submitStatsGlobal?.acSubmissionNum || [];
    for (const item of acStats) {
      if (item.difficulty === 'All') base.totalSolved = item.count;
      else if (item.difficulty === 'Easy') base.easySolved = item.count;
      else if (item.difficulty === 'Medium') base.mediumSolved = item.count;
      else if (item.difficulty === 'Hard') base.hardSolved = item.count;
    }

    // 2. Submission calendar (daily counts, NOT unique solved problems)
    const calRaw = matchedUser.userCalendar?.submissionCalendar;
    if (calRaw) {
      try {
        const parsedCal = typeof calRaw === 'string' ? JSON.parse(calRaw) : calRaw;
        for (const [epochStr, count] of Object.entries(parsedCal || {})) {
          const epochSec = Number(epochStr);
          const cnt = Number(count);
          if (Number.isFinite(epochSec) && Number.isFinite(cnt) && cnt > 0) {
            const dStr = formatDateInTz(epochSec, timeZone);
            if (dStr) {
              base.dailyCalendarCounts[dStr] = (base.dailyCalendarCounts[dStr] || 0) + cnt;
            }
          }
        }
        base.qualityNotes.push(
          'Daily activity calendar reflects total accepted/submitted actions per UTC day, not necessarily unique problems.'
        );
      } catch {
        // ignore malformed calendar JSON
      }
    }

    // 3. Recent ~20 accepted submissions with exact timestamps
    const recentList = json?.data?.recentAcSubmissionList || [];
    if (Array.isArray(recentList) && recentList.length > 0) {
      const seen = new Set();
      for (const s of recentList) {
        const key = s.titleSlug || s.id;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const solvedAt = s.timestamp ? Number(s.timestamp) : null;
        base.submissions.push({
          problemKey: key,
          problemName: s.title || key,
          problemUrl: s.titleSlug ? `https://leetcode.com/problems/${s.titleSlug}/` : null,
          difficulty: null,
          rating: null,
          solvedAt,
          solvedDate: solvedAt ? formatDateInTz(solvedAt, timeZone) : null,
          contestId: null,
          participantType: null,
          source: 'leetcode_recent_ac',
        });
      }
      base.hasSolveTimestamps = 'recent_only';
      base.qualityNotes.push(
        'LeetCode only exposes the latest ~20 accepted submissions with exact timestamps; older daily/weekly solves rely on calendar counts or snapshot deltas.'
      );
    } else {
      base.hasSolveTimestamps = 'none';
      base.qualityNotes.push('No recent accepted submissions with timestamps returned by LeetCode.');
    }

    // 4. Contest ranking summary & history
    const contestSummary = json?.data?.userContestRanking;
    if (contestSummary) {
      base.contestsCount = contestSummary.attendedContestsCount ?? null;
      base.rating =
        typeof contestSummary.rating === 'number' ? Math.round(contestSummary.rating) : null;
      base.rankLabel = contestSummary.globalRanking
        ? `Global #${contestSummary.globalRanking.toLocaleString()}`
        : null;
    }

    const history = (json?.data?.userContestRankingHistory || []).filter((h) => h && h.attended);
    if (history.length > 0) {
      let maxR = null;
      let prevRating = null;
      let anyFinishTime = false;

      // Sort chronologically so rating delta can be computed accurately
      const sorted = [...history].sort(
        (a, b) => (a.contest?.startTime || 0) - (b.contest?.startTime || 0)
      );

      for (const h of sorted) {
        const title = h.contest?.title || 'LeetCode Contest';
        const slug = slugifyContest(title);
        const startSec = typeof h.contest?.startTime === 'number' ? h.contest.startTime : null;
        const contestDate = startSec ? formatDateInTz(startSec, timeZone) : null;
        const rating = typeof h.rating === 'number' ? Math.round(h.rating) : null;
        const delta = rating != null && prevRating != null ? rating - prevRating : null;
        const finishSec =
          typeof h.finishTimeInSeconds === 'number' && h.finishTimeInSeconds > 0
            ? h.finishTimeInSeconds
            : null;
        if (finishSec != null) anyFinishTime = true;
        if (rating != null && (maxR == null || rating > maxR)) maxR = rating;

        base.contests.push({
          contestId: slug,
          contestName: title,
          contestUrl: `https://leetcode.com/contest/${slug}/`,
          contestDate,
          startTime: startSec,
          endTime: startSec ? startSec + 5400 : null, // Standard 90 min contest
          rank: typeof h.ranking === 'number' && h.ranking > 0 ? h.ranking : null,
          oldRating: prevRating,
          newRating: rating,
          ratingDelta: delta,
          problemsSolved: typeof h.problemsSolved === 'number' ? h.problemsSolved : null,
          totalProblems: typeof h.totalProblems === 'number' ? h.totalProblems : null,
          penalty: null,
          finishTimeSeconds: finishSec,
          earliestSolveSeconds: null,
          latestSolveSeconds: finishSec,
          timingQuality: finishSec != null ? 'finish_only' : 'date_only',
          timingNote:
            finishSec != null
              ? 'LeetCode exposes total contest finishTimeInSeconds (penalty included), not individual per-problem timestamps.'
              : 'Finish time missing from LeetCode response; only rank & problems solved available.',
          rawSource: 'leetcode_graphql',
        });

        base.catalogContests.push({
          contestId: slug,
          name: title,
          contestDate,
          startTime: startSec,
          durationSeconds: 5400,
          url: `https://leetcode.com/contest/${slug}/`,
          phase: 'FINISHED',
        });

        if (rating != null) prevRating = rating;
      }

      base.maxRating = maxR ?? base.rating;
      if (base.contestsCount == null) base.contestsCount = history.length;
      base.hasContestTimestamps = anyFinishTime ? 'partial' : 'none';
      if (anyFinishTime) {
        base.qualityNotes.push(
          'Contest finish times are available from LeetCode, but per-problem solve timestamps are not exposed.'
        );
      } else {
        base.qualityNotes.push('LeetCode contest history did not include finish times for this user.');
      }
    }

    await sleep(200);
    base.status = 'ok';
    return base;
  } catch (err) {
    base.status = 'error';
    base.error =
      err?.name === 'AbortError'
        ? 'LeetCode GraphQL request timed out.'
        : `LeetCode sync error: ${err?.message || 'unknown error'}`;
    return base;
  }
}
