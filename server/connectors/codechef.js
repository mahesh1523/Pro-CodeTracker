import * as cheerio from 'cheerio';
import { fetchWithTimeout, formatDateInTz, sleep } from '../utils.js';

let cachedMondayMeta = { fetchedAt: 0, map: new Map() };

/**
 * Fetch CodeChef Monday Munch (DSAMONDAY*) contest metadata (cached 30 min).
 */
async function getMondayMunchMeta(timeZone) {
  if (Date.now() - cachedMondayMeta.fetchedAt < 30 * 60 * 1000 && cachedMondayMeta.map.size > 0) {
    return cachedMondayMeta.map;
  }
  const map = new Map(cachedMondayMeta.map);
  try {
    const res = await fetchWithTimeout(
      'https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all',
      { headers: { Accept: 'application/json' } },
      10000
    );
    if (res.ok) {
      const j = await res.json().catch(() => null);
      const all = [...(j?.present_contests || []), ...(j?.future_contests || []), ...(j?.past_contests || [])];
      for (const c of all) {
        const code = String(c.contest_code || '').toUpperCase();
        if (!code.includes('MONDAY') && !code.includes('DSAMONDAY')) continue;
        const startMs = Date.parse(c.contest_start_date_iso || '');
        const endMs = Date.parse(c.contest_end_date_iso || '');
        const startSec = !Number.isNaN(startMs) ? Math.floor(startMs / 1000) : null;
        const endSec = !Number.isNaN(endMs) ? Math.floor(endMs / 1000) : null;
        map.set(code, {
          contestId: code,
          name: c.contest_name || `Monday Munch - ${code}`,
          contestDate: startSec ? formatDateInTz(startSec, timeZone) : null,
          startTime: startSec,
          endTime: endSec,
          durationSeconds: startSec && endSec ? endSec - startSec : 7200,
          url: `https://www.codechef.com/${encodeURIComponent(code)}`,
        });
      }
      cachedMondayMeta = { fetchedAt: Date.now(), map };
    }
  } catch {
    // keep stale cache if available
  }
  return map;
}

/**
 * Parse CodeChef recent-submission timestamp:
 * - Absolute: "08:05 PM 23/12/26" (IST +05:30)
 * - Relative (< 24h old): "12 hours ago", "35 min ago", "just now", "2 days ago"
 * Returns { epochSec, isRelative } or { epochSec: null, isRelative: false }.
 */
function parseCodechefRecentTime(str) {
  const s = String(str || '').trim();
  const abs = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)\s+(\d{2})\/(\d{2})\/(\d{2,4})$/i);
  if (abs) {
    let hour = Number(abs[1]);
    const min = Number(abs[2]);
    const ampm = abs[3].toUpperCase();
    const day = Number(abs[4]);
    const month = Number(abs[5]);
    let year = Number(abs[6]);
    if (year < 100) year += 2000;
    if (ampm === 'PM' && hour !== 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;

    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(
      hour
    ).padStart(2, '0')}:${String(min).padStart(2, '0')}:00+05:30`;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? { epochSec: null, isRelative: false } : { epochSec: Math.floor(ms / 1000), isRelative: false };
  }

  // Relative timestamps for submissions < 24h old
  const nowSec = Math.floor(Date.now() / 1000);
  if (/^just now$/i.test(s)) {
    return { epochSec: nowSec, isRelative: true };
  }
  const rel = s.match(/^(\d+)\s*(sec|second|min|minute|hr|hour|day)s?\s*ago$/i);
  if (rel) {
    const val = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const mult =
      unit.startsWith('sec') ? 1 :
      unit.startsWith('min') ? 60 :
      unit.startsWith('h') ? 3600 :
      86400;
    return { epochSec: nowSec - val * mult, isRelative: true };
  }

  return { epochSec: null, isRelative: false };
}

/**
 * Fetch up to `maxPages` pages of CodeChef's public recent submissions widget.
 * Returns { submissions, contestSolvesMap, oldestTimestamp }.
 */
export async function fetchCodechefRecentSolves(username, timeZone, maxPages = 2) {
  const contestSolvesMap = new Map(); // contestCode -> { problems: Set, earliestSec, latestSec }
  const submissions = [];
  const seenProblems = new Set();
  let oldestSec = null;

  for (let page = 0; page < maxPages; page++) {
    const url = `https://www.codechef.com/recent/user?page=${page}&user_handle=${encodeURIComponent(username)}`;
    const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 12000);
    if (!res.ok) break;
    const json = await res.json().catch(() => null);
    if (!json?.content) break;

    const $ = cheerio.load(json.content);
    const rows = $('tbody tr');
    if (rows.length === 0) break;

    rows.each((_, tr) => {
      const tds = $(tr).find('td');
      const timeTitle = $(tds[0]).attr('title') || $(tds[0]).find('.tooltiptext').text().trim();
      const { epochSec: solvedAt, isRelative } = parseCodechefRecentTime(timeTitle);
      if (solvedAt != null) {
        oldestSec = oldestSec == null ? solvedAt : Math.min(oldestSec, solvedAt);
      }

      const probAnchor = $(tds[1]).find('a');
      const probHref = probAnchor.attr('href') || '';
      const probName = probAnchor.text().trim() || $(tds[1]).text().trim();
      const resultText = $(tds[2]).text().trim();
      const spanTitle = ($(tds[2]).find('span').attr('title') || '').toLowerCase();

      const isAccepted = spanTitle.includes('accepted') || resultText.includes('(100)');
      if (!isAccepted || !probName) return;

      // Extract contest code from /CONTEST_CODE/problems/PROB_CODE
      const hrefMatch = probHref.match(/^\/([^/]+)\/problems\/([^/?#]+)/i);
      const contestCode = hrefMatch ? hrefMatch[1].toUpperCase() : null;
      const probCode = hrefMatch ? hrefMatch[2].toUpperCase() : probName;

      if (!seenProblems.has(probCode)) {
        seenProblems.add(probCode);
        submissions.push({
          problemKey: probCode,
          problemName: probName,
          problemUrl: probHref ? `https://www.codechef.com${probHref}` : null,
          difficulty: null,
          rating: null,
          solvedAt,
          solvedDate: solvedAt ? formatDateInTz(solvedAt, timeZone) : null,
          contestId: contestCode,
          participantType: null,
          source: 'codechef_recent',
        });
      }

      if (contestCode) {
        if (!contestSolvesMap.has(contestCode)) {
          contestSolvesMap.set(contestCode, {
            problems: new Set(),
            earliestSec: null,
            latestSec: null,
            hasRelative: false,
          });
        }
        const entry = contestSolvesMap.get(contestCode);
        entry.problems.add(probCode);
        if (isRelative) entry.hasRelative = true;
        if (solvedAt != null) {
          entry.earliestSec = entry.earliestSec == null ? solvedAt : Math.min(entry.earliestSec, solvedAt);
          entry.latestSec = entry.latestSec == null ? solvedAt : Math.max(entry.latestSec, solvedAt);
        }
      }
    });

    if (json.max_page != null && page + 1 >= Number(json.max_page)) break;
    await sleep(150);
  }

  return { submissions, contestSolvesMap, oldestSec };
}

/**
 * Best-effort public CodeChef profile parser.
 * Fetches profile stats + contest history + recent submissions to resolve
 * solved problem counts & timestamps for recent contests when publicly available.
 */
export async function syncCodechefUser(username, timeZone) {
  const base = {
    platform: 'codechef',
    handle: username,
    status: 'error',
    sourceName: 'CodeChef Public Profile',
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
    qualityNotes: [
      'CodeChef profile stats + recent submissions widget used. Older contests beyond recent pages have date & rank only.',
    ],
    error: null,
    submissions: [],
    contests: [],
    catalogContests: [],
  };

  if (!username) {
    base.status = 'not_configured';
    base.error = 'No CodeChef username configured.';
    return base;
  }

  const url = `https://www.codechef.com/users/${encodeURIComponent(username)}`;

  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
        },
      },
      15000
    );

    base.httpStatus = res.status;

    if (res.status === 404) {
      base.status = 'not_found';
      base.error = `CodeChef user "${username}" not found (HTTP 404).`;
      return base;
    }

    if (res.status === 403 || res.status === 429 || res.status === 503) {
      base.status = res.status === 429 ? 'rate_limited' : 'blocked';
      base.error = `CodeChef returned HTTP ${res.status} (restricted/rate-limited). Only permitted public data can be synced.`;
      return base;
    }

    if (!res.ok) {
      base.status = 'error';
      base.error = `CodeChef returned HTTP ${res.status}.`;
      return base;
    }

    const html = await res.text();

    if (/cf-challenge|verify you are human|captcha/i.test(html) && !html.includes('rating-number')) {
      base.status = 'blocked';
      base.error = 'CodeChef presented a verification/anti-bot gate. Sync stopped cleanly without bypassing.';
      return base;
    }

    const $ = cheerio.load(html);

    const ratingText = $('.rating-number').first().text().trim();
    const ratingMatch = ratingText.match(/(\d+)/);
    if (ratingMatch) {
      base.rating = Number(ratingMatch[1]);
    }

    const ratingHeaderText = $('.rating-header small').first().text();
    const maxMatch = ratingHeaderText.match(/Highest Rating\s*(\d+)/i);
    if (maxMatch) {
      base.maxRating = Number(maxMatch[1]);
    } else if (base.rating != null) {
      base.maxRating = base.rating;
    }

    const stars = $('.rating-star span').length;
    const globalRank = $('.rating-ranks ul li').first().find('strong').text().trim();
    const labelParts = [];
    if (stars > 0) labelParts.push(`${stars}★`);
    if (globalRank && globalRank !== 'Inactive') labelParts.push(`Global #${globalRank}`);
    base.rankLabel = labelParts.length > 0 ? labelParts.join(' · ') : base.rating ? 'Rated' : 'Unrated';

    let totalSolved = null;
    $('section.rating-data-section.problems-solved h3, .problems-solved h3').each((_, el) => {
      const txt = $(el).text();
      const m = txt.match(/Total Problems Solved\s*:\s*(\d+)/i) || txt.match(/Fully Solved\s*\((\d+)\)/i);
      if (m && totalSolved == null) {
        totalSolved = Number(m[1]);
      }
    });
    if (totalSolved == null) {
      const bodyMatch = $('body').text().match(/Total Problems Solved\s*:\s*(\d+)/i);
      if (bodyMatch) totalSolved = Number(bodyMatch[1]);
    }
    base.totalSolved = totalSolved;

    // Fetch recent submissions to enrich recent contests with solved count & timing
    let recentData = { submissions: [], contestSolvesMap: new Map(), oldestSec: null };
    try {
      recentData = await fetchCodechefRecentSolves(username, timeZone, 2);
      if (recentData.submissions.length > 0) {
        base.submissions = recentData.submissions;
        base.hasSolveTimestamps = 'recent_only';
      }
    } catch {
      // keep going with profile HTML even if recent widget fails
    }

    // Embedded contest history JSON (`var all_rating = [...]`)
    const ratingArrayMatch = html.match(/var\s+all_rating\s*=\s*(\[[\s\S]*?\]);/);
    if (ratingArrayMatch) {
      try {
        const allRating = JSON.parse(ratingArrayMatch[1]);
        if (Array.isArray(allRating)) {
          base.contestsCount = allRating.length;
          let prevRating = null;
          let anyExactTiming = false;

          for (const c of allRating) {
            const code = String(c.code || '').trim().toUpperCase();
            if (!code) continue;
            const name = c.name || code;
            const rawEnd = c.end_date || '';
            // CodeChef end_date is in IST (+05:30)
            const parsedDate = rawEnd ? new Date(rawEnd.replace(' ', 'T') + '+05:30') : null;
            const endSec =
              parsedDate && !Number.isNaN(parsedDate.getTime())
                ? Math.floor(parsedDate.getTime() / 1000)
                : null;
            const contestDate = endSec ? formatDateInTz(endSec, timeZone) : rawEnd.slice(0, 10) || null;
            const newR = c.rating != null ? Number(c.rating) : null;
            const delta = newR != null && prevRating != null ? newR - prevRating : null;
            const rank = c.rank != null ? Number(c.rank) : null;

            const recentSolve = recentData.contestSolvesMap.get(code);
            let solvedCount = null;
            let finishSec = null;
            let earliestSec = null;
            let latestSec = null;
            let timingQuality = 'date_only';
            let timingNote =
              'CodeChef public profile provides contest date, rank, and rating only — recent submissions did not cover this contest.';

            if (recentSolve && recentSolve.problems.size > 0) {
              solvedCount = recentSolve.problems.size;
              // Standard Starters contest is 2 hours (7200s) ending at endSec
              const approxStart = endSec ? endSec - 7200 : null;
              if (approxStart && recentSolve.latestSec && recentSolve.latestSec >= approxStart - 300) {
                const rawFinish = Math.max(0, recentSolve.latestSec - approxStart);
                finishSec = Math.min(rawFinish, 7200);
                earliestSec = recentSolve.earliestSec
                  ? Math.min(Math.max(0, recentSolve.earliestSec - approxStart), finishSec)
                  : null;
                latestSec = finishSec;
                timingQuality = recentSolve.hasRelative ? 'finish_only' : 'exact';
                anyExactTiming = true;
                timingNote = recentSolve.hasRelative
                  ? 'Approximate start/end derived from CodeChef relative timestamp ("X hours ago"). Exact minute timestamps appear after 24h.'
                  : 'Solved count & exact solve timestamps extracted from CodeChef recent submissions.';
              } else {
                timingQuality = 'date_only';
                timingNote = 'Solved count extracted from CodeChef recent submissions; solve time outside contest window.';
              }
            }

            base.contests.push({
              contestId: code,
              contestName: name,
              contestUrl: `https://www.codechef.com/${encodeURIComponent(code)}`,
              contestDate,
              startTime: endSec ? endSec - 7200 : null,
              endTime: endSec,
              rank: Number.isFinite(rank) ? rank : null,
              oldRating: prevRating,
              newRating: Number.isFinite(newR) ? newR : null,
              ratingDelta: delta,
              problemsSolved: solvedCount,
              totalProblems: null,
              penalty: null,
              finishTimeSeconds: finishSec,
              earliestSolveSeconds: earliestSec,
              latestSolveSeconds: latestSec,
              timingQuality,
              timingNote,
              rawSource: solvedCount != null ? 'codechef_recent_and_profile' : 'codechef_profile_html',
            });

            base.catalogContests.push({
              contestId: code,
              name,
              contestDate,
              startTime: endSec ? endSec - 7200 : null,
              durationSeconds: 7200,
              url: `https://www.codechef.com/${encodeURIComponent(code)}`,
              phase: 'FINISHED',
            });

            if (Number.isFinite(newR)) prevRating = newR;
          }

          if (anyExactTiming) {
            base.hasContestTimestamps = 'partial';
          }
        }
      } catch {
        base.qualityNotes.push('Could not parse CodeChef embedded contest history JSON.');
      }
    }

    // Also capture Monday Munch (DSAMONDAY*) contests from recent submissions
    // because CodeChef does not include them inside `var all_rating`.
    const seenContestCodes = new Set(base.contests.map((c) => c.contestId));
    const mondayMetaMap = await getMondayMunchMeta(timeZone);
    for (const [code, solve] of recentData.contestSolvesMap.entries()) {
      if (seenContestCodes.has(code)) continue;
      if (!code.startsWith('DSAMONDAY')) continue;
      if (!solve || solve.problems.size === 0) continue;

      const meta = mondayMetaMap.get(code);
      const startSec = meta?.startTime ?? null;
      const endSec = meta?.endTime ?? null;
      const contestDate =
        meta?.contestDate ||
        (solve.earliestSec ? formatDateInTz(solve.earliestSec, timeZone) : null);

      let finishSec = null;
      let earliestRel = null;
      let timingQuality = 'date_only';
      let timingNote = 'Monday Munch solved count extracted from CodeChef recent submissions.';

      if (startSec && solve.latestSec != null && solve.latestSec >= startSec - 300) {
        const dur = meta?.durationSeconds || 7200;
        finishSec = Math.min(Math.max(0, solve.latestSec - startSec), dur);
        earliestRel = solve.earliestSec != null
          ? Math.min(Math.max(0, solve.earliestSec - startSec), finishSec)
          : null;
        timingQuality = solve.hasRelative ? 'finish_only' : 'exact';
        timingNote = solve.hasRelative
          ? 'Monday Munch timing derived from relative timestamp ("X hours ago").'
          : 'Monday Munch solved count & exact timestamps from CodeChef recent submissions.';
      } else if (solve.earliestSec != null && solve.latestSec != null) {
        finishSec = Math.max(0, solve.latestSec - solve.earliestSec);
        earliestRel = 0;
      }

      const numMatch = code.match(/(\d+)/);
      const displayName =
        meta?.name || (numMatch ? `Monday Munch - DSA Challenge ${numMatch[1]} (Rated)` : code);

      base.contests.push({
        contestId: code,
        contestName: displayName,
        contestUrl: meta?.url || `https://www.codechef.com/${encodeURIComponent(code)}`,
        contestDate,
        startTime: startSec,
        endTime: endSec,
        rank: null,
        oldRating: null,
        newRating: null,
        ratingDelta: null,
        problemsSolved: solve.problems.size,
        totalProblems: null,
        penalty: null,
        finishTimeSeconds: finishSec,
        earliestSolveSeconds: earliestRel,
        latestSolveSeconds: finishSec,
        timingQuality,
        timingNote,
        rawSource: 'codechef_monday_munch',
      });

      base.catalogContests.push({
        contestId: code,
        name: displayName,
        contestDate,
        startTime: startSec,
        durationSeconds: meta?.durationSeconds || 7200,
        url: meta?.url || `https://www.codechef.com/${encodeURIComponent(code)}`,
        phase: 'FINISHED',
      });
    }

    if (base.totalSolved == null && base.rating == null && base.contests.length === 0) {
      base.status = 'partial';
      base.error = 'CodeChef profile page loaded, but stats selectors returned empty data (layout may have changed).';
      return base;
    }

    base.status = base.totalSolved != null ? 'ok' : 'partial';
    return base;
  } catch (err) {
    base.status = 'error';
    base.error =
      err?.name === 'AbortError'
        ? 'CodeChef request timed out.'
        : `CodeChef sync error: ${err?.message || 'unknown error'}`;
    return base;
  }
}
