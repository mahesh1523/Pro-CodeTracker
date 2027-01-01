import { fetchWithTimeout, formatDateInTz, sleep } from '../utils.js';

/**
 * Fetch AtCoder data using permitted public endpoints:
 * - Kenkoooo AtCoder Problems API: ac_rank (total unique solved) & user/submissions (exact timestamps)
 * - AtCoder Official History JSON: atcoder.jp/users/<handle>/history/json
 */
export async function syncAtcoderUser(handle, timeZone) {
  const base = {
    platform: 'atcoder',
    handle,
    status: 'error',
    sourceName: 'AtCoder Official + Kenkoooo API',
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
    dailyCounts: {},
    contests: [],
    catalogContests: [],
  };

  if (!handle) {
    base.status = 'not_configured';
    base.error = 'There is no AtCoder ID in Codolio link.';
    return base;
  }

  try {
    // 1. Unique solved count from Kenkoooo ac_rank
    const rankRes = await fetchWithTimeout(
      `https://kenkoooo.com/atcoder/atcoder-api/v3/user/ac_rank?user=${encodeURIComponent(handle)}`,
      {},
      12000
    );
    base.httpStatus = rankRes.status;

    if (rankRes.ok) {
      const rJson = await rankRes.json().catch(() => null);
      if (rJson && typeof rJson.count === 'number') {
        base.totalSolved = rJson.count;
        if (typeof rJson.rank === 'number') {
          base.rankLabel = `AC Rank #${rJson.rank.toLocaleString()}`;
        }
      }
    } else if (rankRes.status === 429) {
      base.status = 'rate_limited';
      base.error = 'AtCoder Problems API returned HTTP 429 (Rate Limited).';
      return base;
    }

    await sleep(200);

    // 2. Contest history from AtCoder official JSON endpoint
    const histRes = await fetchWithTimeout(
      `https://atcoder.jp/users/${encodeURIComponent(handle)}/history/json`,
      {},
      12000
    );
    const history = histRes.ok ? await histRes.json().catch(() => []) : [];

    // 3. Accepted submissions (for exact solve timestamps & in-contest solve counts)
    const contestSolveWindows = new Map(); // contestId -> { solvedKeys: Set, earliestEpoch, latestEpoch }
    const uniqueSolved = new Map();

    try {
      const subRes = await fetchWithTimeout(
        `https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(handle)}&from_second=0`,
        {},
        15000
      );
      if (subRes.ok) {
        const subs = await subRes.json().catch(() => []);
        if (Array.isArray(subs)) {
          subs.sort((a, b) => (a.epoch_second || 0) - (b.epoch_second || 0));
          for (const s of subs) {
            if (s.result !== 'AC' || !s.problem_id) continue;
            const solvedAt = typeof s.epoch_second === 'number' ? s.epoch_second : null;
            const solvedDate = solvedAt ? formatDateInTz(solvedAt, timeZone) : null;
            const contestId = s.contest_id ? String(s.contest_id).toLowerCase() : null;

            if (!uniqueSolved.has(s.problem_id)) {
              uniqueSolved.set(s.problem_id, {
                problemKey: s.problem_id,
                problemName: s.problem_id,
                problemUrl: contestId
                  ? `https://atcoder.jp/contests/${contestId}/tasks/${s.problem_id}`
                  : null,
                difficulty: null,
                rating: null,
                solvedAt,
                solvedDate,
                contestId,
                participantType: null,
                source: 'atcoder_kenkoooo',
              });
            }

            if (contestId && solvedAt != null) {
              if (!contestSolveWindows.has(contestId)) {
                contestSolveWindows.set(contestId, {
                  solvedKeys: new Set(),
                  earliestEpoch: null,
                  latestEpoch: null,
                });
              }
              const win = contestSolveWindows.get(contestId);
              if (!win.solvedKeys.has(s.problem_id)) {
                win.solvedKeys.add(s.problem_id);
                win.earliestEpoch = win.earliestEpoch == null ? solvedAt : Math.min(win.earliestEpoch, solvedAt);
                win.latestEpoch = win.latestEpoch == null ? solvedAt : Math.max(win.latestEpoch, solvedAt);
              }
            }
          }

          base.submissions = Array.from(uniqueSolved.values());
          if (base.totalSolved == null) base.totalSolved = base.submissions.length;
          base.hasSolveTimestamps = 'full';
          for (const s of base.submissions) {
            if (s.solvedDate) {
              base.dailyCounts[s.solvedDate] = (base.dailyCounts[s.solvedDate] || 0) + 1;
            }
          }
          base.qualityNotes.push('Exact submission timestamps available via Kenkoooo AtCoder Problems API.');
        }
      }
    } catch {
      // Keep ac_rank + history even if submissions endpoint times out
    }

    // Build contest results from AtCoder official history
    if (Array.isArray(history) && history.length > 0) {
      base.contestsCount = history.length;
      let maxR = null;
      let latestRating = null;
      let anyExact = false;

      for (const h of history) {
        const screen = String(h.ContestScreenName || '');
        const contestId = screen.split('.')[0].toLowerCase();
        if (!contestId) continue;

        const startMs = Date.parse(h.StartTime || '');
        const endMs = Date.parse(h.EndTime || '');
        const startSec = !Number.isNaN(startMs) ? Math.floor(startMs / 1000) : null;
        const endSec = !Number.isNaN(endMs) ? Math.floor(endMs / 1000) : null;
        const contestDate = startSec ? formatDateInTz(startSec, timeZone) : null;
        const newR = typeof h.NewRating === 'number' ? h.NewRating : null;
        const oldR = typeof h.OldRating === 'number' ? h.OldRating : null;
        const delta = newR != null && oldR != null ? newR - oldR : null;
        if (newR != null && newR > 0) {
          latestRating = newR;
          if (maxR == null || newR > maxR) maxR = newR;
        }

        const win = contestSolveWindows.get(contestId);
        let solvedCount = null;
        let finishSec = null;
        let earliestRel = null;
        let latestRel = null;
        let timingQuality = 'date_only';
        let timingNote = 'Official AtCoder history provides rank, rating, and contest window.';

        if (win && startSec && endSec) {
          // Only count solves made during the official contest window
          if (win.latestEpoch != null && win.latestEpoch >= startSec && win.latestEpoch <= endSec + 60) {
            solvedCount = win.solvedKeys.size;
            earliestRel = win.earliestEpoch != null ? Math.max(0, win.earliestEpoch - startSec) : null;
            latestRel = Math.max(0, win.latestEpoch - startSec);
            finishSec = latestRel;
            timingQuality = 'exact';
            anyExact = true;
            timingNote = 'Exact in-contest solve timestamps from Kenkoooo AtCoder API.';
          }
        }

        base.contests.push({
          contestId,
          contestName: h.ContestNameEn || h.ContestName || contestId.toUpperCase(),
          contestUrl: `https://atcoder.jp/contests/${contestId}`,
          contestDate,
          startTime: startSec,
          endTime: endSec,
          rank: typeof h.Place === 'number' && h.Place > 0 ? h.Place : null,
          oldRating: oldR,
          newRating: newR,
          ratingDelta: delta,
          problemsSolved: solvedCount,
          totalProblems: null,
          penalty: null,
          finishTimeSeconds: finishSec,
          earliestSolveSeconds: earliestRel,
          latestSolveSeconds: latestRel,
          timingQuality,
          timingNote,
          rawSource: 'atcoder_official_history',
        });

        base.catalogContests.push({
          contestId,
          name: h.ContestNameEn || h.ContestName || contestId.toUpperCase(),
          contestDate,
          startTime: startSec,
          durationSeconds: startSec && endSec ? endSec - startSec : null,
          url: `https://atcoder.jp/contests/${contestId}`,
          phase: 'FINISHED',
        });
      }

      base.rating = latestRating;
      base.maxRating = maxR;
      base.hasContestTimestamps = anyExact ? 'full' : 'partial';
    }

    if (base.totalSolved == null && base.contests.length === 0) {
      base.status = histRes.status === 404 ? 'not_found' : 'partial';
      base.error =
        histRes.status === 404
          ? `AtCoder user "${handle}" not found.`
          : 'AtCoder returned empty stats for this handle.';
      return base;
    }

    base.status = 'ok';
    return base;
  } catch (err) {
    base.status = 'error';
    base.error =
      err?.name === 'AbortError'
        ? 'AtCoder request timed out.'
        : `AtCoder sync error: ${err?.message || 'unknown error'}`;
    return base;
  }
}
