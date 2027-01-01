import { fetchWithTimeout, formatDateInTz, sleep } from '../utils.js';

const CF_BASE = 'https://codeforces.com/api';

/**
 * Fetch Codeforces data using the OFFICIAL public Codeforces API.
 * Rate limit: max 5 req/sec. We space calls by >= 300ms to stay well under limits.
 */
export async function syncCodeforcesUser(handle, timeZone) {
  const base = {
    platform: 'codeforces',
    handle,
    status: 'error',
    sourceName: 'Codeforces Official API',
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
    submissions: [], // unique accepted solves with exact Unix timestamps
    dailyCounts: {}, // YYYY-MM-DD -> unique accepted solve count
    contests: [], // contest_results entries
    catalogContests: [], // contests catalog entries
  };

  if (!handle) {
    base.status = 'not_configured';
    base.error = 'No Codeforces handle configured.';
    return base;
  }

  try {
    // 1. User info (rating, maxRating, rank)
    const infoRes = await fetchWithTimeout(`${CF_BASE}/user.info?handles=${encodeURIComponent(handle)}`);
    base.httpStatus = infoRes.status;
    if (infoRes.status === 429 || infoRes.status === 503) {
      base.status = 'rate_limited';
      base.error = `Codeforces API returned HTTP ${infoRes.status}. Retry shortly.`;
      return base;
    }
    const infoJson = await infoRes.json().catch(() => null);
    if (!infoRes.ok || infoJson?.status !== 'OK' || !Array.isArray(infoJson?.result) || !infoJson.result[0]) {
      const comment = infoJson?.comment || `HTTP ${infoRes.status}`;
      base.status = /not found/i.test(comment) ? 'not_found' : 'error';
      base.error = `Codeforces user.info failed: ${comment}`;
      return base;
    }

    const user = infoJson.result[0];
    base.rating = typeof user.rating === 'number' ? user.rating : null;
    base.maxRating = typeof user.maxRating === 'number' ? user.maxRating : null;
    base.rankLabel = user.rank || (base.rating == null ? 'Unrated' : null);

    await sleep(300);

    // 2. All submissions (contains exact creationTimeSeconds!)
    const statusRes = await fetchWithTimeout(
      `${CF_BASE}/user.status?handle=${encodeURIComponent(handle)}`,
      {},
      20000
    );
    const statusJson = await statusRes.json().catch(() => null);

    const uniqueSolved = new Map(); // problemKey -> earliest accepted submission
    const contestSolveWindows = new Map(); // contestId -> { solvedKeys: Set, earliest: sec, latest: sec, count: num }

    if (statusRes.ok && statusJson?.status === 'OK' && Array.isArray(statusJson.result)) {
      const rawSubs = statusJson.result;
      // Sort ascending by creationTimeSeconds so first seen = earliest solve time
      rawSubs.sort((a, b) => (a.creationTimeSeconds || 0) - (b.creationTimeSeconds || 0));

      for (const sub of rawSubs) {
        if (sub.verdict !== 'OK' || !sub.problem) continue;
        const p = sub.problem;
        const contestIdStr = p.contestId ? String(p.contestId) : null;
        const problemKey = contestIdStr
          ? `${contestIdStr}-${p.index}`
          : `${p.problemsetName || 'ps'}-${p.index}-${p.name}`;

        const solvedAt = typeof sub.creationTimeSeconds === 'number' ? sub.creationTimeSeconds : null;
        const solvedDate = solvedAt ? formatDateInTz(solvedAt, timeZone) : null;
        const pType = sub.author?.participantType || null;

        if (!uniqueSolved.has(problemKey)) {
          const problemUrl =
            contestIdStr && p.index
              ? `https://codeforces.com/problemset/problem/${contestIdStr}/${p.index}`
              : null;
          // Bucket problem rating into Easy/Med/Hard equivalents ONLY as an optional breakdown note
          let difficulty = null;
          if (typeof p.rating === 'number') {
            difficulty = p.rating < 1200 ? 'Easy' : p.rating < 1800 ? 'Medium' : 'Hard';
          }
          uniqueSolved.set(problemKey, {
            problemKey,
            problemName: p.name || problemKey,
            problemUrl,
            difficulty,
            rating: typeof p.rating === 'number' ? p.rating : null,
            solvedAt,
            solvedDate,
            contestId: contestIdStr,
            participantType: pType,
            source: 'codeforces_api',
          });
        }

        // Track official in-contest solves & relative timestamps
        if (contestIdStr && pType === 'CONTESTANT') {
          if (!contestSolveWindows.has(contestIdStr)) {
            contestSolveWindows.set(contestIdStr, {
              solvedKeys: new Set(),
              earliestRel: null,
              latestRel: null,
            });
          }
          const win = contestSolveWindows.get(contestIdStr);
          if (!win.solvedKeys.has(problemKey)) {
            win.solvedKeys.add(problemKey);
            const rel = typeof sub.relativeTimeSeconds === 'number' && sub.relativeTimeSeconds >= 0
              ? sub.relativeTimeSeconds
              : null;
            if (rel != null && rel < 2000000000) {
              win.earliestRel = win.earliestRel == null ? rel : Math.min(win.earliestRel, rel);
              win.latestRel = win.latestRel == null ? rel : Math.max(win.latestRel, rel);
            }
          }
        }
      }

      base.submissions = Array.from(uniqueSolved.values());
      base.totalSolved = base.submissions.length;
      base.hasSolveTimestamps = 'full';

      // Build exact unique-solved daily counts
      let easy = 0;
      let med = 0;
      let hard = 0;
      let hasRated = false;
      for (const s of base.submissions) {
        if (s.solvedDate) {
          base.dailyCounts[s.solvedDate] = (base.dailyCounts[s.solvedDate] || 0) + 1;
        }
        if (s.difficulty === 'Easy') {
          easy++;
          hasRated = true;
        } else if (s.difficulty === 'Medium') {
          med++;
          hasRated = true;
        } else if (s.difficulty === 'Hard') {
          hard++;
          hasRated = true;
        }
      }
      if (hasRated) {
        base.easySolved = easy;
        base.mediumSolved = med;
        base.hardSolved = hard;
      }
      base.qualityNotes.push('Full exact submission timestamps available via Codeforces user.status.');
    } else {
      base.status = 'partial';
      base.qualityNotes.push(
        `Could not load Codeforces submissions (${statusJson?.comment || `HTTP ${statusRes.status}`}).`
      );
    }

    await sleep(300);

    // 3. Rating / contest history
    const ratingRes = await fetchWithTimeout(`${CF_BASE}/user.rating?handle=${encodeURIComponent(handle)}`);
    const ratingJson = await ratingRes.json().catch(() => null);

    if (ratingRes.ok && ratingJson?.status === 'OK' && Array.isArray(ratingJson.result)) {
      const history = ratingJson.result;
      base.contestsCount = history.length;

      for (const c of history) {
        const contestIdStr = String(c.contestId);
        const endSec = typeof c.ratingUpdateTimeSeconds === 'number' ? c.ratingUpdateTimeSeconds : null;
        const contestDate = endSec ? formatDateInTz(endSec, timeZone) : null;
        const win = contestSolveWindows.get(contestIdStr);
        const solvedCount = win ? win.solvedKeys.size : null;
        const hasExactTimes = win && win.latestRel != null;

        base.contests.push({
          contestId: contestIdStr,
          contestName: c.contestName,
          contestUrl: `https://codeforces.com/contest/${contestIdStr}`,
          contestDate,
          startTime: null,
          endTime: endSec,
          rank: typeof c.rank === 'number' ? c.rank : null,
          oldRating: typeof c.oldRating === 'number' ? c.oldRating : null,
          newRating: typeof c.newRating === 'number' ? c.newRating : null,
          ratingDelta:
            typeof c.newRating === 'number' && typeof c.oldRating === 'number'
              ? c.newRating - c.oldRating
              : null,
          problemsSolved: solvedCount,
          totalProblems: null,
          penalty: null,
          finishTimeSeconds: hasExactTimes ? win.latestRel : null,
          earliestSolveSeconds: win?.earliestRel ?? null,
          latestSolveSeconds: win?.latestRel ?? null,
          timingQuality: hasExactTimes ? 'exact' : 'date_only',
          timingNote: hasExactTimes
            ? 'In-contest solve timestamps from Codeforces user.status. Fetch official standings for penalty/points.'
            : 'Rating history available; fetch official contest standings for exact solve timing & penalty.',
          rawSource: 'codeforces_user_rating',
        });

        base.catalogContests.push({
          contestId: contestIdStr,
          name: c.contestName,
          contestDate,
          startTime: null,
          durationSeconds: null,
          url: `https://codeforces.com/contest/${contestIdStr}`,
          phase: 'FINISHED',
        });
      }

      const anyExact = base.contests.some((c) => c.timingQuality === 'exact');
      base.hasContestTimestamps = anyExact ? 'full' : history.length > 0 ? 'partial' : 'none';
      if (anyExact) {
        base.qualityNotes.push('In-contest solve timing derived from Codeforces relativeTimeSeconds.');
      }
    }

    if (base.status !== 'partial') {
      base.status = 'ok';
    }
    return base;
  } catch (err) {
    base.status = 'error';
    base.error =
      err?.name === 'AbortError'
        ? 'Codeforces API request timed out.'
        : `Codeforces sync error: ${err?.message || 'unknown error'}`;
    return base;
  }
}

/**
 * Fetch exact official Codeforces contest standings for a list of enrolled handles in ONE API call.
 * Returns contest metadata + per-handle rank, points, penalty, problems solved, earliest/latest solve time.
 */
export async function fetchCodeforcesContestStandings(contestId, handles, timeZone) {
  const cleanId = String(contestId).trim();
  if (!/^\d+$/.test(cleanId)) {
    throw new Error('Codeforces Contest ID must be a number (e.g. 2050).');
  }

  const validHandles = [...new Set(handles.filter(Boolean))];
  if (validHandles.length === 0) {
    throw new Error('No enrolled students have Codeforces handles configured.');
  }

  const url = `${CF_BASE}/contest.standings?contestId=${cleanId}`;
  const targetSet = new Set(validHandles.map((h) => h.toLowerCase()));

  const res = await fetchWithTimeout(url, {}, 35000);
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.status !== 'OK' || !json?.result) {
    throw new Error(json?.comment || `Codeforces contest.standings returned HTTP ${res.status}`);
  }

  const { contest, problems = [], rows = [] } = json.result;
  const startTime = typeof contest?.startTimeSeconds === 'number' ? contest.startTimeSeconds : null;
  const durationSeconds = typeof contest?.durationSeconds === 'number' ? contest.durationSeconds : null;
  const endTime = startTime && durationSeconds ? startTime + durationSeconds : null;
  const contestDate = startTime ? formatDateInTz(startTime, timeZone) : null;

  // Codeforces only permits anonymous contest.standings?contestId=<id> for non-gym contests,
  // so we filter rows locally for our enrolled student handles.
  const matchedRows = rows.filter((row) =>
    (row.party?.members || []).some((m) => targetSet.has(String(m.handle || '').toLowerCase()))
  );

  const standings = matchedRows.map((row) => {
    const matchedMember = (row.party?.members || []).find((m) =>
      targetSet.has(String(m.handle || '').toLowerCase())
    );
    const memberHandle = matchedMember?.handle || row.party?.members?.[0]?.handle;
    let solved = 0;
    let earliest = null;
    let latest = null;
    for (const pr of row.problemResults || []) {
      if ((pr.points || 0) > 0) {
        solved += 1;
        if (typeof pr.bestSubmissionTimeSeconds === 'number') {
          earliest = earliest == null ? pr.bestSubmissionTimeSeconds : Math.min(earliest, pr.bestSubmissionTimeSeconds);
          latest = latest == null ? pr.bestSubmissionTimeSeconds : Math.max(latest, pr.bestSubmissionTimeSeconds);
        }
      }
    }
    return {
      handle: memberHandle,
      rank: typeof row.rank === 'number' ? row.rank : null,
      points: typeof row.points === 'number' ? row.points : null,
      penalty: typeof row.penalty === 'number' ? row.penalty : null,
      problemsSolved: solved,
      totalProblems: problems.length,
      earliestSolveSeconds: earliest,
      latestSolveSeconds: latest,
      finishTimeSeconds: latest,
      timingQuality: latest != null ? 'exact' : 'missing',
      timingNote:
        latest != null
          ? 'Exact bestSubmissionTimeSeconds and penalty from Codeforces official contest.standings.'
          : 'No accepted in-contest solves recorded with timing.',
    };
  });

  return {
    contest: {
      platform: 'codeforces',
      contestId: cleanId,
      name: contest?.name || `Codeforces Contest #${cleanId}`,
      contestDate,
      startTime,
      endTime,
      durationSeconds,
      url: `https://codeforces.com/contest/${cleanId}`,
      phase: contest?.phase || 'FINISHED',
      totalProblems: problems.length,
    },
    standings,
  };
}

/**
 * Fetch recent finished Codeforces contests from official contest.list (for quick admin picker).
 */
export async function fetchRecentCodeforcesContests(timeZone, limit = 20) {
  const res = await fetchWithTimeout(`${CF_BASE}/contest.list?gym=false`, {}, 15000);
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.status !== 'OK' || !Array.isArray(json.result)) {
    throw new Error(json?.comment || `Codeforces contest.list returned HTTP ${res.status}`);
  }
  return json.result
    .filter((c) => c.phase === 'FINISHED')
    .slice(0, limit)
    .map((c) => ({
      platform: 'codeforces',
      contestId: String(c.id),
      name: c.name,
      contestDate: c.startTimeSeconds ? formatDateInTz(c.startTimeSeconds, timeZone) : null,
      startTime: c.startTimeSeconds || null,
      durationSeconds: c.durationSeconds || null,
      url: `https://codeforces.com/contest/${c.id}`,
      phase: c.phase,
    }));
}
