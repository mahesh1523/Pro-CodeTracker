import { db, getSettings, runInTransaction, toPlain, toPlainList } from './db.js';
import { lookupCodolioProfile } from './connectors/codolio.js';
import { syncLeetcodeUser } from './connectors/leetcode.js';
import { syncCodechefUser, fetchCodechefRecentSolves } from './connectors/codechef.js';
import { syncCodeforcesUser } from './connectors/codeforces.js';
import { syncAtcoderUser } from './connectors/atcoder.js';
import { todayInTz, sleep } from './utils.js';

let activeSyncRunId = null;

export function getActiveSyncRunId() {
  return activeSyncRunId;
}

function logSync(syncRunId, studentId, platform, status, message, httpStatus = null) {
  db.prepare(
    `INSERT INTO sync_logs (sync_run_id, student_id, platform, status, message, http_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(syncRunId, studentId ?? null, platform, status, message, httpStatus ?? null, new Date().toISOString());
}

function savePlatformResult(studentId, result, todayDate) {
  const now = new Date().toISOString();

  runInTransaction(() => {
    db.prepare(
      `INSERT INTO platform_profiles (
        student_id, platform, handle, status, source_name,
        total_solved, easy_solved, medium_solved, hard_solved,
        rating, max_rating, rank_label, contests_count,
        has_solve_timestamps, has_contest_timestamps, quality_notes_json,
        last_error, last_synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(student_id, platform) DO UPDATE SET
        handle = excluded.handle,
        status = excluded.status,
        source_name = excluded.source_name,
        total_solved = COALESCE(excluded.total_solved, platform_profiles.total_solved),
        easy_solved = COALESCE(excluded.easy_solved, platform_profiles.easy_solved),
        medium_solved = COALESCE(excluded.medium_solved, platform_profiles.medium_solved),
        hard_solved = COALESCE(excluded.hard_solved, platform_profiles.hard_solved),
        rating = COALESCE(excluded.rating, platform_profiles.rating),
        max_rating = COALESCE(excluded.max_rating, platform_profiles.max_rating),
        rank_label = COALESCE(excluded.rank_label, platform_profiles.rank_label),
        contests_count = COALESCE(excluded.contests_count, platform_profiles.contests_count),
        has_solve_timestamps = excluded.has_solve_timestamps,
        has_contest_timestamps = excluded.has_contest_timestamps,
        quality_notes_json = excluded.quality_notes_json,
        last_error = excluded.last_error,
        last_synced_at = excluded.last_synced_at`
    ).run(
      studentId,
      result.platform,
      result.handle || null,
      result.status,
      result.sourceName || null,
      result.totalSolved ?? null,
      result.easySolved ?? null,
      result.mediumSolved ?? null,
      result.hardSolved ?? null,
      result.rating ?? null,
      result.maxRating ?? null,
      result.rankLabel ?? null,
      result.contestsCount ?? null,
      result.hasSolveTimestamps || 'none',
      result.hasContestTimestamps || 'none',
      JSON.stringify(result.qualityNotes || []),
      result.error || null,
      now
    );

    if (result.totalSolved != null || result.rating != null) {
      db.prepare(
        `INSERT INTO metric_snapshots (student_id, platform, snapshot_date, total_solved, rating, captured_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, platform, snapshot_date) DO UPDATE SET
           total_solved = COALESCE(excluded.total_solved, metric_snapshots.total_solved),
           rating = COALESCE(excluded.rating, metric_snapshots.rating),
           captured_at = excluded.captured_at`
      ).run(studentId, result.platform, todayDate, result.totalSolved ?? null, result.rating ?? null, now);
    }

    if (Array.isArray(result.submissions) && result.submissions.length > 0) {
      const stmtSub = db.prepare(
        `INSERT INTO solved_submissions (
          student_id, platform, problem_key, problem_name, problem_url,
          difficulty, rating, solved_at, solved_date, contest_id, participant_type, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, platform, problem_key) DO UPDATE SET
          solved_at = COALESCE(solved_submissions.solved_at, excluded.solved_at),
          solved_date = COALESCE(solved_submissions.solved_date, excluded.solved_date)`
      );
      for (const s of result.submissions) {
        stmtSub.run(
          studentId,
          result.platform,
          s.problemKey,
          s.problemName,
          s.problemUrl || null,
          s.difficulty || null,
          s.rating ?? null,
          s.solvedAt ?? null,
          s.solvedDate || null,
          s.contestId || null,
          s.participantType || null,
          s.source
        );
      }
    }

    if ((result.platform === 'codeforces' || result.platform === 'atcoder') && result.dailyCounts) {
      const stmtAct = db.prepare(
        `INSERT INTO daily_activity (student_id, platform, activity_date, count, metric_type, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, platform, activity_date) DO UPDATE SET
           count = excluded.count,
           metric_type = excluded.metric_type,
           updated_at = excluded.updated_at`
      );
      for (const [d, cnt] of Object.entries(result.dailyCounts)) {
        stmtAct.run(studentId, result.platform, d, cnt, 'unique_solved', now);
      }
    }

    if (result.platform === 'leetcode' && result.dailyCalendarCounts) {
      const stmtAct = db.prepare(
        `INSERT INTO daily_activity (student_id, platform, activity_date, count, metric_type, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, platform, activity_date) DO UPDATE SET
           count = excluded.count,
           metric_type = excluded.metric_type,
           updated_at = excluded.updated_at`
      );
      for (const [d, cnt] of Object.entries(result.dailyCalendarCounts)) {
        stmtAct.run(studentId, 'leetcode', d, cnt, 'submissions', now);
      }
    }

    if (Array.isArray(result.catalogContests) && result.catalogContests.length > 0) {
      const stmtCat = db.prepare(
        `INSERT INTO contests (platform, contest_id, name, contest_date, start_time, duration_seconds, url, phase, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(platform, contest_id) DO UPDATE SET
           name = excluded.name,
           contest_date = COALESCE(excluded.contest_date, contests.contest_date),
           start_time = COALESCE(excluded.start_time, contests.start_time),
           duration_seconds = COALESCE(excluded.duration_seconds, contests.duration_seconds),
           url = COALESCE(excluded.url, contests.url),
           updated_at = excluded.updated_at`
      );
      for (const c of result.catalogContests) {
        stmtCat.run(
          result.platform,
          c.contestId,
          c.name,
          c.contestDate || null,
          c.startTime ?? null,
          c.durationSeconds ?? null,
          c.url || null,
          c.phase || 'FINISHED',
          now
        );
      }
    }

    if (Array.isArray(result.contests) && result.contests.length > 0) {
      const stmtCr = db.prepare(
        `INSERT INTO contest_results (
          student_id, platform, contest_id, contest_name, contest_url, contest_date,
          start_time, end_time, rank, old_rating, new_rating, rating_delta,
          problems_solved, total_problems, penalty, finish_time_seconds,
          earliest_solve_seconds, latest_solve_seconds, timing_quality,
          timing_note, raw_source, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, platform, contest_id) DO UPDATE SET
          contest_name = excluded.contest_name,
          contest_date = COALESCE(excluded.contest_date, contest_results.contest_date),
          start_time = COALESCE(contest_results.start_time, excluded.start_time),
          end_time = COALESCE(contest_results.end_time, excluded.end_time),
          rank = COALESCE(excluded.rank, contest_results.rank),
          old_rating = COALESCE(excluded.old_rating, contest_results.old_rating),
          new_rating = COALESCE(excluded.new_rating, contest_results.new_rating),
          rating_delta = COALESCE(excluded.rating_delta, contest_results.rating_delta),
          problems_solved = COALESCE(excluded.problems_solved, contest_results.problems_solved),
          total_problems = COALESCE(excluded.total_problems, contest_results.total_problems),
          finish_time_seconds = COALESCE(excluded.finish_time_seconds, contest_results.finish_time_seconds),
          earliest_solve_seconds = COALESCE(excluded.earliest_solve_seconds, contest_results.earliest_solve_seconds),
          latest_solve_seconds = COALESCE(excluded.latest_solve_seconds, contest_results.latest_solve_seconds),
          timing_quality = CASE
            WHEN excluded.timing_quality IN ('exact', 'finish_only') THEN excluded.timing_quality
            ELSE contest_results.timing_quality
          END,
          timing_note = CASE
            WHEN excluded.timing_quality IN ('exact', 'finish_only') THEN excluded.timing_note
            ELSE COALESCE(contest_results.timing_note, excluded.timing_note)
          END,
          raw_source = CASE
            WHEN excluded.problems_solved IS NOT NULL THEN excluded.raw_source
            ELSE contest_results.raw_source
          END,
          synced_at = excluded.synced_at`
      );

      for (const c of result.contests) {
        stmtCr.run(
          studentId,
          result.platform,
          c.contestId,
          c.contestName,
          c.contestUrl || null,
          c.contestDate || null,
          c.startTime ?? null,
          c.endTime ?? null,
          c.rank ?? null,
          c.oldRating ?? null,
          c.newRating ?? null,
          c.ratingDelta ?? null,
          c.problemsSolved ?? null,
          c.totalProblems ?? null,
          c.penalty ?? null,
          c.finishTimeSeconds ?? null,
          c.earliestSolveSeconds ?? null,
          c.latestSolveSeconds ?? null,
          c.timingQuality || 'missing',
          c.timingNote || null,
          c.rawSource,
          now
        );
      }
    }
  });
}

/**
 * Sync one student via Codolio link -> LeetCode + CodeChef only.
 */
export async function syncSingleStudent(studentId, { resolveCodolio = true, syncRunId = null } = {}) {
  const student = toPlain(db.prepare('SELECT * FROM students WHERE id = ?').get(studentId));
  if (!student) {
    throw new Error('Student not found.');
  }

  const settings = getSettings();
  const todayDate = todayInTz(settings.timezone);

  let ownRun = false;
  if (!syncRunId) {
    ownRun = true;
    const info = db
      .prepare(
        `INSERT INTO sync_runs (trigger_type, status, students_total, started_at)
         VALUES ('manual_student', 'running', 1, ?)`
      )
      .run(new Date().toISOString());
    syncRunId = Number(info.lastInsertRowid);
  }

  let lcUser = student.leetcode_username;
  let ccUser = student.codechef_username;
  let cfUser = student.codeforces_handle;
  let acUser = student.atcoder_handle;

  if (!student.codolio_key) {
    const now = new Date().toISOString();
    const note = student.codolio_note || 'There is no Codolio link.';
    db.prepare(
      `UPDATE students SET codolio_status = 'no_link', codolio_note = ?, codolio_last_sync = ?, updated_at = ? WHERE id = ?`
    ).run(note, now, now, student.id);
    logSync(syncRunId, student.id, 'codolio', 'no_link', note);

    for (const plat of ['leetcode', 'codechef', 'codeforces', 'atcoder']) {
      savePlatformResult(
        student.id,
        {
          platform: plat,
          handle: null,
          status: 'not_configured',
          sourceName: 'Codolio Lookup',
          error: note,
          qualityNotes: [note],
        },
        todayDate
      );
    }
    if (ownRun) {
      db.prepare(
        `UPDATE sync_runs SET status = 'partial', students_processed = 1, students_partial = 1, finished_at = ? WHERE id = ?`
      ).run(now, syncRunId);
    }
    return { syncRunId, outcome: 'partial', results: [] };
  }

  // Step 1: Resolve LeetCode, CodeChef, Codeforces & AtCoder IDs from Codolio link
  if (resolveCodolio || (!lcUser && !ccUser && !cfUser && !acUser)) {
    const codolio = await lookupCodolioProfile(student.codolio_key);
    const now = new Date().toISOString();

    const nextLc = codolio.handles.leetcode || lcUser || null;
    const nextCc = codolio.handles.codechef || ccUser || null;
    const nextCf = codolio.handles.codeforces || cfUser || null;
    const nextAc = codolio.handles.atcoder || acUser || null;

    db.prepare(
      `UPDATE students SET
        codolio_status = ?,
        codolio_note = ?,
        codolio_total_ref = COALESCE(?, codolio_total_ref),
        codolio_last_sync = ?,
        leetcode_username = ?,
        codechef_username = ?,
        codeforces_handle = ?,
        atcoder_handle = ?,
        updated_at = ?
       WHERE id = ?`
    ).run(
      codolio.status,
      codolio.note,
      codolio.totalQuestionsRef ?? null,
      now,
      nextLc,
      nextCc,
      nextCf,
      nextAc,
      now,
      student.id
    );

    logSync(syncRunId, student.id, 'codolio', codolio.status, codolio.note, codolio.httpStatus);
    lcUser = nextLc;
    ccUser = nextCc;
    cfUser = nextCf;
    acUser = nextAc;
  }

  // Step 2: Sync all 4 platforms resolved from Codolio
  const results = [];

  if (lcUser) {
    const lc = await syncLeetcodeUser(lcUser, settings.timezone);
    savePlatformResult(student.id, lc, todayDate);
    logSync(
      syncRunId,
      student.id,
      'leetcode',
      lc.status,
      lc.error || `Synced ${lc.totalSolved ?? 0} solved (recent ~20 timestamps only).`,
      lc.httpStatus
    );
    results.push(lc);
    await sleep(400);
  } else {
    savePlatformResult(
      student.id,
      {
        platform: 'leetcode',
        handle: null,
        status: 'not_configured',
        sourceName: 'Codolio Lookup',
        error: 'There is no LeetCode ID in Codolio link.',
        qualityNotes: ['There is no LeetCode ID in Codolio link.'],
      },
      todayDate
    );
    logSync(syncRunId, student.id, 'leetcode', 'not_configured', 'There is no LeetCode ID in Codolio link.');
  }

  if (ccUser) {
    const cc = await syncCodechefUser(ccUser, settings.timezone);
    savePlatformResult(student.id, cc, todayDate);
    logSync(
      syncRunId,
      student.id,
      'codechef',
      cc.status,
      cc.error || `Synced ${cc.totalSolved ?? 'N/A'} solved, rating ${cc.rating ?? 'unrated'}.`,
      cc.httpStatus
    );
    results.push(cc);
    await sleep(1200);
  } else {
    savePlatformResult(
      student.id,
      {
        platform: 'codechef',
        handle: null,
        status: 'not_configured',
        sourceName: 'Codolio Lookup',
        error: 'There is no CodeChef ID in Codolio link.',
        qualityNotes: ['There is no CodeChef ID in Codolio link.'],
      },
      todayDate
    );
    logSync(syncRunId, student.id, 'codechef', 'not_configured', 'There is no CodeChef ID in Codolio link.');
  }

  if (cfUser) {
    const cf = await syncCodeforcesUser(cfUser, settings.timezone);
    savePlatformResult(student.id, cf, todayDate);
    logSync(
      syncRunId,
      student.id,
      'codeforces',
      cf.status,
      cf.error || `Synced ${cf.totalSolved ?? 0} solved, rating ${cf.rating ?? 'unrated'}.`,
      cf.httpStatus
    );
    results.push(cf);
    await sleep(300);
  } else {
    savePlatformResult(
      student.id,
      {
        platform: 'codeforces',
        handle: null,
        status: 'not_configured',
        sourceName: 'Codolio Lookup',
        error: 'There is no Codeforces ID in Codolio link.',
        qualityNotes: ['There is no Codeforces ID in Codolio link.'],
      },
      todayDate
    );
    logSync(syncRunId, student.id, 'codeforces', 'not_configured', 'There is no Codeforces ID in Codolio link.');
  }

  if (acUser) {
    const ac = await syncAtcoderUser(acUser, settings.timezone);
    savePlatformResult(student.id, ac, todayDate);
    logSync(
      syncRunId,
      student.id,
      'atcoder',
      ac.status,
      ac.error || `Synced ${ac.totalSolved ?? 0} solved, rating ${ac.rating ?? 'unrated'}.`,
      ac.httpStatus
    );
    results.push(ac);
    await sleep(300);
  } else {
    savePlatformResult(
      student.id,
      {
        platform: 'atcoder',
        handle: null,
        status: 'not_configured',
        sourceName: 'Codolio Lookup',
        error: 'There is no AtCoder ID in Codolio link.',
        qualityNotes: ['There is no AtCoder ID in Codolio link.'],
      },
      todayDate
    );
    logSync(syncRunId, student.id, 'atcoder', 'not_configured', 'There is no AtCoder ID in Codolio link.');
  }

  const okCount = results.filter((r) => r.status === 'ok').length;
  const errCount = results.filter((r) => ['error', 'blocked', 'rate_limited', 'not_found'].includes(r.status)).length;
  const partialCount = results.filter((r) => r.status === 'partial').length;

  let outcome = 'succeeded';
  if (results.length === 0) outcome = 'partial';
  else if (errCount === results.length) outcome = 'failed';
  else if (errCount > 0 || partialCount > 0 || results.length < 2) outcome = 'partial';

  if (ownRun) {
    db.prepare(
      `UPDATE sync_runs SET
        status = ?,
        students_processed = 1,
        students_succeeded = ?,
        students_partial = ?,
        students_failed = ?,
        summary_json = ?,
        finished_at = ?
       WHERE id = ?`
    ).run(
      outcome === 'succeeded' ? 'completed' : outcome,
      outcome === 'succeeded' ? 1 : 0,
      outcome === 'partial' ? 1 : 0,
      outcome === 'failed' ? 1 : 0,
      JSON.stringify({ okCount, partialCount, errCount, configured: results.length }),
      new Date().toISOString(),
      syncRunId
    );
  }

  return { syncRunId, outcome, results };
}

export function startBulkSync({ triggerType = 'manual_all', resolveCodolio = true } = {}) {
  if (activeSyncRunId != null) {
    const existing = toPlain(db.prepare('SELECT * FROM sync_runs WHERE id = ?').get(activeSyncRunId));
    return { alreadyRunning: true, run: existing };
  }

  const students = toPlainList(db.prepare('SELECT id, name FROM students WHERE is_active = 1 ORDER BY id ASC').all());
  const startedAt = new Date().toISOString();

  const info = db
    .prepare(
      `INSERT INTO sync_runs (trigger_type, status, students_total, started_at)
       VALUES (?, 'running', ?, ?)`
    )
    .run(triggerType, students.length, startedAt);

  const runId = Number(info.lastInsertRowid);
  activeSyncRunId = runId;

  (async () => {
    let processed = 0;
    let succeeded = 0;
    let partial = 0;
    let failed = 0;

    try {
      for (const s of students) {
        try {
          const res = await syncSingleStudent(s.id, { resolveCodolio, syncRunId: runId });
          if (res.outcome === 'succeeded') succeeded++;
          else if (res.outcome === 'partial') partial++;
          else failed++;
        } catch (err) {
          failed++;
          logSync(runId, s.id, 'system', 'error', err?.message || 'Unexpected student sync failure');
        }
        processed++;
        db.prepare(
          `UPDATE sync_runs SET
            students_processed = ?,
            students_succeeded = ?,
            students_partial = ?,
            students_failed = ?
           WHERE id = ?`
        ).run(processed, succeeded, partial, failed, runId);
      }

      const finalStatus =
        students.length === 0
          ? 'completed'
          : failed === students.length
          ? 'failed'
          : failed > 0 || partial > 0
          ? 'partial'
          : 'completed';

      db.prepare(
        `UPDATE sync_runs SET status = ?, summary_json = ?, finished_at = ? WHERE id = ?`
      ).run(
        finalStatus,
        JSON.stringify({ total: students.length, succeeded, partial, failed }),
        new Date().toISOString(),
        runId
      );
    } catch (err) {
      logSync(runId, null, 'system', 'error', err?.message || 'Bulk sync aborted unexpectedly');
      db.prepare(
        `UPDATE sync_runs SET status = 'failed', finished_at = ? WHERE id = ?`
      ).run(new Date().toISOString(), runId);
    } finally {
      activeSyncRunId = null;
    }
  })();

  const run = toPlain(db.prepare('SELECT * FROM sync_runs WHERE id = ?').get(runId));
  return { alreadyRunning: false, run };
}

/**
 * Retry ONLY students/platforms that were rate_limited or errored, with polite 1.5s spacing
 * and without re-fetching already-synced platforms.
 */
export function startRetryLimitedSync() {
  if (activeSyncRunId != null) {
    const existing = toPlain(db.prepare('SELECT * FROM sync_runs WHERE id = ?').get(activeSyncRunId));
    return { alreadyRunning: true, run: existing };
  }

  const targets = toPlainList(
    db
      .prepare(
        `SELECT s.id, s.name, s.leetcode_username, s.codechef_username,
                s.codeforces_handle, s.atcoder_handle,
                GROUP_CONCAT(pp.platform) AS failed_platforms
         FROM students s
         JOIN platform_profiles pp ON pp.student_id = s.id
         WHERE s.is_active = 1
           AND pp.platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder')
           AND pp.status IN ('rate_limited', 'error', 'blocked')
         GROUP BY s.id
         ORDER BY s.id ASC`
      )
      .all()
  );

  const startedAt = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO sync_runs (trigger_type, status, students_total, started_at)
       VALUES ('retry_rate_limited', 'running', ?, ?)`
    )
    .run(targets.length, startedAt);

  const runId = Number(info.lastInsertRowid);
  activeSyncRunId = runId;

  (async () => {
    const settings = getSettings();
    const todayDate = todayInTz(settings.timezone);
    let processed = 0;
    let succeeded = 0;
    let partial = 0;
    let failed = 0;

    try {
      for (const t of targets) {
        const plats = String(t.failed_platforms || '').split(',').filter(Boolean);
        let okCnt = 0;
        let errCnt = 0;

        for (const plat of plats) {
          if (plat === 'leetcode' && t.leetcode_username) {
            const lc = await syncLeetcodeUser(t.leetcode_username, settings.timezone);
            savePlatformResult(t.id, lc, todayDate);
            logSync(
              runId,
              t.id,
              'leetcode',
              lc.status,
              lc.error || `Retry succeeded: ${lc.totalSolved ?? 0} solved.`,
              lc.httpStatus
            );
            if (lc.status === 'ok') okCnt++;
            else errCnt++;
            await sleep(800);
          } else if (plat === 'codechef' && t.codechef_username) {
            const cc = await syncCodechefUser(t.codechef_username, settings.timezone);
            savePlatformResult(t.id, cc, todayDate);
            logSync(
              runId,
              t.id,
              'codechef',
              cc.status,
              cc.error || `Retry succeeded: ${cc.totalSolved ?? 'N/A'} solved, rating ${cc.rating ?? 'unrated'}.`,
              cc.httpStatus
            );
            if (cc.status === 'ok') okCnt++;
            else errCnt++;
            // Polite 1.5s gap for CodeChef to avoid triggering 429 again
            await sleep(1500);
          } else if (plat === 'codeforces' && t.codeforces_handle) {
            const cf = await syncCodeforcesUser(t.codeforces_handle, settings.timezone);
            savePlatformResult(t.id, cf, todayDate);
            logSync(
              runId,
              t.id,
              'codeforces',
              cf.status,
              cf.error || `Retry succeeded: ${cf.totalSolved ?? 0} solved.`,
              cf.httpStatus
            );
            if (cf.status === 'ok') okCnt++;
            else errCnt++;
            await sleep(400);
          } else if (plat === 'atcoder' && t.atcoder_handle) {
            const ac = await syncAtcoderUser(t.atcoder_handle, settings.timezone);
            savePlatformResult(t.id, ac, todayDate);
            logSync(
              runId,
              t.id,
              'atcoder',
              ac.status,
              ac.error || `Retry succeeded: ${ac.totalSolved ?? 0} solved.`,
              ac.httpStatus
            );
            if (ac.status === 'ok') okCnt++;
            else errCnt++;
            await sleep(400);
          }
        }

        if (errCnt === 0 && okCnt > 0) succeeded++;
        else if (okCnt > 0) partial++;
        else failed++;

        processed++;
        db.prepare(
          `UPDATE sync_runs SET
            students_processed = ?,
            students_succeeded = ?,
            students_partial = ?,
            students_failed = ?
           WHERE id = ?`
        ).run(processed, succeeded, partial, failed, runId);
      }

      const finalStatus =
        targets.length === 0
          ? 'completed'
          : failed === targets.length
          ? 'failed'
          : failed > 0 || partial > 0
          ? 'partial'
          : 'completed';

      db.prepare(
        `UPDATE sync_runs SET status = ?, summary_json = ?, finished_at = ? WHERE id = ?`
      ).run(
        finalStatus,
        JSON.stringify({ total: targets.length, succeeded, partial, failed }),
        new Date().toISOString(),
        runId
      );
    } catch (err) {
      logSync(runId, null, 'system', 'error', err?.message || 'Retry limited sync aborted unexpectedly');
      db.prepare(`UPDATE sync_runs SET status = 'failed', finished_at = ? WHERE id = ?`).run(
        new Date().toISOString(),
        runId
      );
    } finally {
      activeSyncRunId = null;
    }
  })();

  const run = toPlain(db.prepare('SELECT * FROM sync_runs WHERE id = ?').get(runId));
  return { alreadyRunning: false, run, targetCount: targets.length };
}

/**
 * Count how many students currently need an automatic retry (rate-limited/errored/blocked).
 */
export function getRateLimitedStudentCount() {
  const row = db
    .prepare(
      `SELECT COUNT(DISTINCT s.id) AS c
       FROM students s
       JOIN platform_profiles pp ON pp.student_id = s.id
       WHERE s.is_active = 1
         AND pp.platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder')
         AND pp.status IN ('rate_limited', 'error', 'blocked')`
    )
    .get();
  return row ? Number(row.c) : 0;
}

/**
 * Lightweight retry for CodeChef attended contest rows missing problems_solved.
 * Uses only 1 request per student (/recent/user?page=0) with polite 2s spacing.
 */
export async function backfillMissingCodechefContestSolves(contestDate = null) {
  const settings = getSettings();
  const targetDate =
    contestDate ||
    db
      .prepare(
        `SELECT contest_date FROM contest_results
         WHERE platform = 'codechef' AND problems_solved IS NULL AND contest_date IS NOT NULL
         ORDER BY contest_date DESC LIMIT 1`
      )
      .get()?.contest_date;
  if (!targetDate) return { updated: 0, total: 0 };

  const missing = toPlainList(
    db
      .prepare(
        `SELECT cr.id AS cr_id, cr.student_id, cr.contest_id, cr.start_time, cr.end_time,
                s.name, s.codechef_username
         FROM contest_results cr
         JOIN students s ON s.id = cr.student_id
         WHERE s.is_active = 1
           AND cr.platform = 'codechef'
           AND cr.contest_date = ?
           AND cr.problems_solved IS NULL
           AND s.codechef_username IS NOT NULL
         ORDER BY s.name ASC`
      )
      .all(targetDate)
  );

  let updated = 0;
  const now = new Date().toISOString();

  for (const row of missing) {
    try {
      const recent = await fetchCodechefRecentSolves(row.codechef_username, settings.timezone, 1);
      const code = String(row.contest_id || '').toUpperCase();
      const solve = recent.contestSolvesMap.get(code);
      if (solve && solve.problems.size > 0) {
        const approxStart = row.start_time || (row.end_time ? row.end_time - 7200 : null);
        let finishSec = null;
        let earliestSec = null;
        let timingQuality = 'date_only';
        let timingNote = 'Solved count recovered from CodeChef recent submissions.';
        if (approxStart && solve.latestSec && solve.latestSec >= approxStart - 300) {
          finishSec = Math.min(Math.max(0, solve.latestSec - approxStart), 7200);
          earliestSec = solve.earliestSec
            ? Math.min(Math.max(0, solve.earliestSec - approxStart), finishSec)
            : null;
          timingQuality = solve.hasRelative ? 'finish_only' : 'exact';
          timingNote = solve.hasRelative
            ? 'Approximate duration from CodeChef relative timestamp ("X hours ago").'
            : 'Exact solve timestamps from CodeChef recent submissions.';
        }

        db.prepare(
          `UPDATE contest_results SET
            problems_solved = ?,
            finish_time_seconds = COALESCE(?, finish_time_seconds),
            earliest_solve_seconds = COALESCE(?, earliest_solve_seconds),
            latest_solve_seconds = COALESCE(?, latest_solve_seconds),
            timing_quality = ?,
            timing_note = ?,
            raw_source = 'codechef_recent_and_profile',
            synced_at = ?
           WHERE id = ?`
        ).run(solve.problems.size, finishSec, earliestSec, finishSec, timingQuality, timingNote, now, row.cr_id);
        updated++;
      }
    } catch {
      // skip on transient error; will retry later
    }
    await sleep(1800);
  }

  return { updated, total: missing.length, date: targetDate };
}
