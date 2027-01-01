import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { z } from 'zod';

import {
  db,
  initSchema,
  getSettings,
  setSetting,
  getActiveStudentCount,
  runInTransaction,
  toPlain,
  toPlainList,
} from './db.js';
import {
  getPublicAdmin,
  getAdmin,
  createInitialAdmin,
  ensureEnvAdmin,
  verifyPassword,
  updateAdminPassword,
  updateAdminProfile,
  createSession,
  destroySession,
  getSessionAdmin,
  requireAdmin,
  checkLoginThrottle,
  recordLoginFailure,
  clearLoginFailures,
} from './auth.js';
import {
  MAX_STUDENTS,
  parseCodolioInput,
  isValidDateStr,
  csvEscape,
  todayInTz,
  getCodechefDivAndStars,
} from './utils.js';
import { lookupCodolioProfile } from './connectors/codolio.js';
import {
  syncSingleStudent,
  startBulkSync,
  startRetryLimitedSync,
  getRateLimitedStudentCount,
  getActiveSyncRunId,
} from './syncEngine.js';
import {
  getOverallLeaderboard,
  getPeriodLeaderboard,
  getContestDayLeaderboard,
  getAvailableContestsAndDates,
  getContestCalendarData,
  getOverviewMetrics,
} from './rankings.js';

initSchema();
ensureEnvAdmin();

const app = express();
// Trust Render / reverse proxy headers (HTTPS & client IP for login rate limiting)
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// ----------------- Health -----------------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// ----------------- Single-Admin Auth Routes -----------------
app.get('/api/auth/status', (req, res) => {
  const configured = Boolean(getAdmin());
  const admin = configured ? getSessionAdmin(req) : null;
  const settings = getSettings();
  res.json({
    configured,
    authenticated: Boolean(admin),
    admin,
    institutionName: settings.institutionName,
  });
});

const setupSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._@-]+$/),
  displayName: z.string().trim().min(2).max(60).optional(),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/setup', (req, res) => {
  if (getAdmin()) {
    return res.status(403).json({
      error: 'Single admin account is already configured. No additional accounts are allowed.',
    });
  }
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
  }
  const admin = createInitialAdmin(parsed.data);
  createSession(res);
  res.status(201).json({ admin });
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const throttle = checkLoginThrottle(ip);
  if (!throttle.allowed) {
    return res.status(429).json({
      error: `Too many failed login attempts. Try again in ${throttle.retryAfterSec}s.`,
    });
  }

  const admin = getAdmin();
  if (!admin) {
    return res.status(400).json({ error: 'Admin account is not initialized yet.' });
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const usernameMatches = parsed.data.username.toLowerCase() === admin.username.toLowerCase();
  const passwordMatches = usernameMatches && verifyPassword(parsed.data.password, admin.password_hash);

  if (!passwordMatches) {
    recordLoginFailure(ip);
    return res.status(401).json({ error: 'Invalid admin credentials.' });
  }

  clearLoginFailures(ip);
  createSession(res);
  res.json({ admin: getPublicAdmin() });
});

app.post('/api/auth/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

// ----------------- Protected Admin Routes -----------------
app.use('/api', requireAdmin);

// Overview dashboard
app.get('/api/dashboard/overview', (_req, res) => {
  res.json(getOverviewMetrics());
});

// ----------------- Codolio Preview Lookup -----------------
app.post('/api/codolio/lookup', async (req, res) => {
  try {
    const { codolioUrl, codolioKey } = parseCodolioInput(req.body?.url || req.body?.codolioUrl || '');
    const lookup = await lookupCodolioProfile(codolioKey);
    res.json({ codolioUrl, codolioKey, ...lookup });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ----------------- Students CRUD (Max 60 Enforced) -----------------
function formatStudentRecord(s, profilesByStudent) {
  const profiles = profilesByStudent.get(s.id) || {};
  const lc = profiles.leetcode || null;
  const cc = profiles.codechef || null;
  const cf = profiles.codeforces || null;
  const ac = profiles.atcoder || null;

  const hasAny =
    lc?.total_solved != null ||
    cc?.total_solved != null ||
    cf?.total_solved != null ||
    ac?.total_solved != null;
  const totalSolved = hasAny
    ? (lc?.total_solved || 0) + (cc?.total_solved || 0) + (cf?.total_solved || 0) + (ac?.total_solved || 0)
    : null;

  return {
    id: s.id,
    name: s.name,
    rollNo: s.roll_no,
    department: s.department,
    year: s.year,
    codolioUrl: s.codolio_url,
    codolioKey: s.codolio_key,
    codolioStatus: s.codolio_status,
    codolioNote: s.codolio_note,
    codolioTotalRef: s.codolio_total_ref,
    codolioLastSync: s.codolio_last_sync,
    leetcodeUsername: s.leetcode_username,
    codechefUsername: s.codechef_username,
    codeforcesHandle: s.codeforces_handle,
    atcoderHandle: s.atcoder_handle,
    notes: s.notes,
    isActive: Boolean(s.is_active),
    totalSolved,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
    profiles: {
      leetcode: lc ? formatProfileSummary(lc) : null,
      codechef: cc ? formatProfileSummary(cc) : null,
      codeforces: cf ? formatProfileSummary(cf) : null,
      atcoder: ac ? formatProfileSummary(ac) : null,
    },
  };
}

function formatProfileSummary(p) {
  let qualityNotes = [];
  try {
    qualityNotes = JSON.parse(p.quality_notes_json || '[]');
  } catch {
    qualityNotes = [];
  }
  const ccDiv = p.platform === 'codechef' ? getCodechefDivAndStars(p.rating, p.rank_label) : { division: null, stars: null };
  return {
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
    division: ccDiv.division,
    stars: ccDiv.stars,
    contestsCount: p.contests_count,
    hasSolveTimestamps: p.has_solve_timestamps,
    hasContestTimestamps: p.has_contest_timestamps,
    qualityNotes,
    lastError: p.last_error,
    lastSyncedAt: p.last_synced_at,
  };
}

app.get('/api/students', (_req, res) => {
  const students = toPlainList(
    db.prepare('SELECT * FROM students WHERE is_active = 1 ORDER BY name COLLATE NOCASE ASC').all()
  );
  const profiles = toPlainList(db.prepare('SELECT * FROM platform_profiles').all());
  const profilesByStudent = new Map();
  for (const p of profiles) {
    if (!profilesByStudent.has(p.student_id)) profilesByStudent.set(p.student_id, {});
    profilesByStudent.get(p.student_id)[p.platform] = p;
  }

  const departments = [...new Set(students.map((s) => s.department).filter(Boolean))].sort();
  const years = [...new Set(students.map((s) => s.year).filter(Boolean))].sort();

  res.json({
    count: students.length,
    maxStudents: MAX_STUDENTS,
    departments,
    years,
    students: students.map((s) => formatStudentRecord(s, profilesByStudent)),
  });
});

app.get('/api/students/:id', (req, res) => {
  const id = Number(req.params.id);
  const student = toPlain(db.prepare('SELECT * FROM students WHERE id = ? AND is_active = 1').get(id));
  if (!student) return res.status(404).json({ error: 'Student not found.' });

  const profiles = toPlainList(db.prepare('SELECT * FROM platform_profiles WHERE student_id = ?').all(id));
  const profileMap = new Map();
  profileMap.set(id, {});
  for (const p of profiles) profileMap.get(id)[p.platform] = p;

  const recentSubmissions = toPlainList(
    db
      .prepare(
        `SELECT * FROM solved_submissions WHERE student_id = ?
         ORDER BY COALESCE(solved_at, 0) DESC, id DESC LIMIT 40`
      )
      .all(id)
  );

  const contestResults = toPlainList(
    db
      .prepare(
        `SELECT * FROM contest_results WHERE student_id = ?
         ORDER BY COALESCE(contest_date, '') DESC, COALESCE(start_time, 0) DESC LIMIT 40`
      )
      .all(id)
  );

  const snapshots = toPlainList(
    db
      .prepare(
        `SELECT platform, snapshot_date, total_solved, rating, captured_at
         FROM metric_snapshots WHERE student_id = ?
         ORDER BY snapshot_date DESC LIMIT 60`
      )
      .all(id)
  );

  const recentLogs = toPlainList(
    db
      .prepare(
        `SELECT * FROM sync_logs WHERE student_id = ?
         ORDER BY id DESC LIMIT 30`
      )
      .all(id)
  );

  res.json({
    student: formatStudentRecord(student, profileMap),
    recentSubmissions,
    contestResults,
    snapshots,
    recentLogs,
  });
});

const studentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  rollNo: z.string().trim().max(40).optional().nullable(),
  department: z.string().trim().max(60).optional().nullable(),
  year: z.string().trim().max(20).optional().nullable(),
  codolioUrl: z.string().trim().max(250).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  autoSync: z.boolean().optional(),
});

app.post('/api/students', async (req, res) => {
  const parsed = studentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student data.' });
  }

  const codolio = parseCodolioInput(parsed.data.codolioUrl || '', { allowMissing: true });

  let studentId;
  try {
    studentId = runInTransaction(() => {
      const count = getActiveStudentCount();
      if (count >= MAX_STUDENTS) {
        const capErr = new Error(`Student limit reached (${MAX_STUDENTS}/${MAX_STUDENTS}). Remove a student before adding another.`);
        capErr.statusCode = 409;
        throw capErr;
      }

      const existing = codolio.codolioKey
        ? toPlain(db.prepare('SELECT id, is_active FROM students WHERE codolio_key = ?').get(codolio.codolioKey))
        : null;
      const now = new Date().toISOString();

      if (existing && existing.is_active === 1) {
        const dupErr = new Error(`A student with Codolio link "${codolio.codolioKey}" is already enrolled.`);
        dupErr.statusCode = 409;
        throw dupErr;
      }

      if (existing && existing.is_active === 0) {
        db.prepare(
          `UPDATE students SET
            name = ?, roll_no = ?, department = ?, year = ?,
            codolio_url = ?, codolio_status = ?, codolio_note = ?,
            codeforces_handle = NULL, leetcode_username = NULL, codechef_username = NULL,
            notes = ?, is_active = 1, updated_at = ?
           WHERE id = ?`
        ).run(
          parsed.data.name,
          parsed.data.rollNo || null,
          parsed.data.department || null,
          parsed.data.year || null,
          codolio.codolioUrl,
          codolio.status,
          codolio.note,
          parsed.data.notes || null,
          now,
          existing.id
        );
        return existing.id;
      }

      const info = db
        .prepare(
          `INSERT INTO students (
            name, roll_no, department, year, codolio_url, codolio_key,
            codolio_status, codolio_note, notes, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(
          parsed.data.name,
          parsed.data.rollNo || null,
          parsed.data.department || null,
          parsed.data.year || null,
          codolio.codolioUrl,
          codolio.codolioKey,
          codolio.status,
          codolio.note,
          parsed.data.notes || null,
          now,
          now
        );
      return Number(info.lastInsertRowid);
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }

  let syncResult = null;
  if (parsed.data.autoSync !== false && codolio.codolioKey) {
    try {
      syncResult = await syncSingleStudent(studentId, { resolveCodolio: true });
    } catch {
      // Student was still saved; report sync result null
    }
  }

  const created = toPlain(db.prepare('SELECT * FROM students WHERE id = ?').get(studentId));
  res.status(201).json({ student: created, syncResult });
});

// Bulk import up to remaining slots out of 70
const bulkImportSchema = z.object({
  entries: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100).optional(),
        rollNo: z.string().trim().max(40).optional().nullable(),
        department: z.string().trim().max(60).optional().nullable(),
        year: z.string().trim().max(20).optional().nullable(),
        codolioUrl: z.string().trim().max(250).optional().nullable(),
      })
    )
    .min(1)
    .max(67),
});

app.post('/api/students/bulk', (req, res) => {
  const parsed = bulkImportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk import payload.' });
  }

  const added = [];
  const skipped = [];
  const now = new Date().toISOString();

  runInTransaction(() => {
    let activeCount = getActiveStudentCount();

    for (const item of parsed.data.entries) {
      const codolio = parseCodolioInput(item.codolioUrl || '', { allowMissing: true });

      const existing = codolio.codolioKey
        ? toPlain(db.prepare('SELECT id, is_active FROM students WHERE codolio_key = ?').get(codolio.codolioKey))
        : null;
      if (existing && existing.is_active === 1) {
        skipped.push({ input: codolio.codolioUrl, reason: 'Already enrolled' });
        continue;
      }

      if (activeCount >= MAX_STUDENTS) {
        skipped.push({
          input: codolio.codolioUrl || item.name || item.rollNo,
          reason: `Cohort capacity limit (${MAX_STUDENTS}) reached`,
        });
        continue;
      }

      const displayName = item.name || codolio.codolioKey || item.rollNo || 'Unnamed Student';

      if (existing && existing.is_active === 0) {
        db.prepare(
          `UPDATE students SET
            name = ?, roll_no = ?, department = ?, year = ?, codolio_url = ?,
            codolio_status = ?, codolio_note = ?,
            codeforces_handle = NULL, leetcode_username = NULL, codechef_username = NULL,
            is_active = 1, updated_at = ?
           WHERE id = ?`
        ).run(
          displayName,
          item.rollNo || null,
          item.department || null,
          item.year || null,
          codolio.codolioUrl,
          codolio.status,
          codolio.note,
          now,
          existing.id
        );
        added.push({ id: existing.id, name: displayName, codolioKey: codolio.codolioKey });
      } else {
        const info = db
          .prepare(
            `INSERT INTO students (
              name, roll_no, department, year, codolio_url, codolio_key,
              codolio_status, codolio_note, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
          )
          .run(
            displayName,
            item.rollNo || null,
            item.department || null,
            item.year || null,
            codolio.codolioUrl,
            codolio.codolioKey,
            codolio.status,
            codolio.note,
            now,
            now
          );
        added.push({ id: Number(info.lastInsertRowid), name: displayName, codolioKey: codolio.codolioKey });
      }
      activeCount++;
    }
  });

  res.status(201).json({
    addedCount: added.length,
    skippedCount: skipped.length,
    added,
    skipped,
    enrolledCount: getActiveStudentCount(),
    maxStudents: MAX_STUDENTS,
  });
});

app.put('/api/students/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = toPlain(db.prepare('SELECT * FROM students WHERE id = ? AND is_active = 1').get(id));
  if (!existing) return res.status(404).json({ error: 'Student not found.' });

  const parsed = studentSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update data.' });
  }

  let codolioUrl = existing.codolio_url;
  let codolioKey = existing.codolio_key;
  let codolioStatus = existing.codolio_status;
  let codolioNote = existing.codolio_note;
  let resetHandles = false;
  if (parsed.data.codolioUrl !== undefined) {
    const c = parseCodolioInput(parsed.data.codolioUrl || '', { allowMissing: true });
    codolioUrl = c.codolioUrl;
    codolioKey = c.codolioKey;
    codolioStatus = c.status;
    codolioNote = c.note;
    resetHandles = codolioKey !== existing.codolio_key;
    if (codolioKey) {
      const conflict = toPlain(
        db.prepare('SELECT id FROM students WHERE codolio_key = ? AND id != ?').get(codolioKey, id)
      );
      if (conflict) {
        return res.status(409).json({ error: `Codolio profile "${codolioKey}" belongs to another student.` });
      }
    }
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE students SET
      name = ?, roll_no = ?, department = ?, year = ?,
      codolio_url = ?, codolio_key = ?,
      codolio_status = CASE WHEN ? = 1 THEN ? ELSE codolio_status END,
      codolio_note = CASE WHEN ? = 1 THEN ? ELSE codolio_note END,
      leetcode_username = CASE WHEN ? = 1 THEN NULL ELSE leetcode_username END,
      codechef_username = CASE WHEN ? = 1 THEN NULL ELSE codechef_username END,
      notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    parsed.data.name ?? existing.name,
    parsed.data.rollNo !== undefined ? parsed.data.rollNo || null : existing.roll_no,
    parsed.data.department !== undefined ? parsed.data.department || null : existing.department,
    parsed.data.year !== undefined ? parsed.data.year || null : existing.year,
    codolioUrl,
    codolioKey,
    resetHandles ? 1 : 0,
    codolioStatus,
    resetHandles ? 1 : 0,
    codolioNote,
    resetHandles ? 1 : 0,
    resetHandles ? 1 : 0,
    parsed.data.notes !== undefined ? parsed.data.notes || null : existing.notes,
    now,
    id
  );

  res.json({ student: toPlain(db.prepare('SELECT * FROM students WHERE id = ?').get(id)) });
});

app.delete('/api/students/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = toPlain(db.prepare('SELECT id FROM students WHERE id = ?').get(id));
  if (!existing) return res.status(404).json({ error: 'Student not found.' });
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
  res.json({ ok: true, enrolledCount: getActiveStudentCount() });
});

app.post('/api/students/:id/sync', async (req, res) => {
  const id = Number(req.params.id);
  try {
    const resolveCodolio = Boolean(req.body?.resolveCodolio);
    const result = await syncSingleStudent(id, { resolveCodolio });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ----------------- Leaderboards -----------------
app.get('/api/leaderboards/overall', (req, res) => {
  const sort = String(req.query.sort || 'total');
  const department = String(req.query.department || '');
  const year = String(req.query.year || '');
  res.json(getOverallLeaderboard({ sort, department, year }));
});

app.get('/api/leaderboards/daily', (req, res) => {
  const settings = getSettings();
  const date = req.query.date && isValidDateStr(String(req.query.date))
    ? String(req.query.date)
    : todayInTz(settings.timezone);
  const department = String(req.query.department || '');
  const year = String(req.query.year || '');
  res.json(getPeriodLeaderboard({ mode: 'daily', date, department, year }));
});

app.get('/api/leaderboards/weekly', (req, res) => {
  const settings = getSettings();
  const date = req.query.date && isValidDateStr(String(req.query.date))
    ? String(req.query.date)
    : todayInTz(settings.timezone);
  const department = String(req.query.department || '');
  const year = String(req.query.year || '');
  res.json(getPeriodLeaderboard({ mode: 'weekly', date, department, year }));
});

app.get('/api/leaderboards/contest-day', (req, res) => {
  const platform = String(req.query.platform || '');
  const contestId = String(req.query.contestId || '');
  const date = req.query.date && isValidDateStr(String(req.query.date)) ? String(req.query.date) : '';
  res.json(getContestDayLeaderboard({ platform, contestId, date }));
});

app.get('/api/contests', (_req, res) => {
  res.json(getAvailableContestsAndDates());
});

app.get('/api/contests/calendar', async (_req, res) => {
  res.json(await getContestCalendarData());
});

app.post('/api/contests/sync-recent', (req, res) => {
  const result = startBulkSync({ triggerType: 'contest_day_refresh', resolveCodolio: false });
  res.status(result.alreadyRunning ? 200 : 202).json(result);
});

// ----------------- Sync Center -----------------
app.post('/api/sync/all', (req, res) => {
  const resolveCodolio = Boolean(req.body?.resolveCodolio);
  const result = startBulkSync({ triggerType: 'manual_all', resolveCodolio });
  res.status(result.alreadyRunning ? 200 : 202).json(result);
});

app.post('/api/sync/retry-limited', (_req, res) => {
  const result = startRetryLimitedSync();
  res.status(result.alreadyRunning ? 200 : 202).json(result);
});

app.get('/api/sync/status', (_req, res) => {
  const activeRunId = getActiveSyncRunId();
  const activeRun = activeRunId
    ? toPlain(db.prepare('SELECT * FROM sync_runs WHERE id = ?').get(activeRunId))
    : null;
  const recentRuns = toPlainList(db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 15').all());
  const recentLogs = toPlainList(
    db
      .prepare(
        `SELECT l.*, s.name AS student_name
         FROM sync_logs l
         LEFT JOIN students s ON s.id = l.student_id
         ORDER BY l.id DESC LIMIT 120`
      )
      .all()
  );

  // Per-platform status matrix across enrolled cohort
  const matrixRows = toPlainList(
    db
      .prepare(
        `SELECT platform, status, COUNT(*) AS count
         FROM platform_profiles pp
         JOIN students s ON s.id = pp.student_id
         WHERE s.is_active = 1 AND pp.platform IN ('leetcode', 'codechef', 'codeforces', 'atcoder')
         GROUP BY platform, status`
      )
      .all()
  );

  res.json({
    isRunning: Boolean(activeRunId),
    activeRun,
    rateLimitedCount: getRateLimitedStudentCount(),
    recentRuns,
    recentLogs,
    matrixRows,
    enrolledCount: getActiveStudentCount(),
  });
});

// ----------------- CSV Exports -----------------
app.get('/api/export/overall.csv', (req, res) => {
  const data = getOverallLeaderboard({
    sort: String(req.query.sort || 'total'),
    department: String(req.query.department || ''),
    year: String(req.query.year || ''),
  });
  const header = [
    'Rank',
    'Name',
    'Roll No',
    'Department',
    'Year',
    'Total Verified Solved',
    'LC Solved',
    'LC Rating',
    'CC Solved',
    'CC Rating',
    'CF Solved',
    'CF Rating',
    'AC Solved',
    'AC Rating',
    'Codolio Reference Total',
    'Codolio Note',
    'Codolio URL',
  ];
  const lines = [header.map(csvEscape).join(',')];
  for (const r of data.rows) {
    lines.push(
      [
        r.rank,
        r.name,
        r.rollNo,
        r.department,
        r.year,
        r.totalSolved,
        r.platforms.leetcode?.solved,
        r.platforms.leetcode?.rating,
        r.platforms.codechef?.solved,
        r.platforms.codechef?.rating,
        r.platforms.codeforces?.solved,
        r.platforms.codeforces?.rating,
        r.platforms.atcoder?.solved,
        r.platforms.atcoder?.rating,
        r.codolioTotalRef,
        r.codolioNote,
        r.codolioUrl,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="overall-leaderboard.csv"');
  res.send(lines.join('\n'));
});

app.get('/api/export/period.csv', (req, res) => {
  const mode = req.query.mode === 'weekly' ? 'weekly' : 'daily';
  const date = req.query.date && isValidDateStr(String(req.query.date)) ? String(req.query.date) : null;
  const data = getPeriodLeaderboard({ mode, date });
  const header = [
    'Rank',
    'Name',
    'Roll No',
    'Department',
    'Year',
    `${mode === 'weekly' ? 'Weekly' : 'Daily'} Total`,
    'Active Days',
    'LC Count',
    'LC Data Source',
    'CC Count',
    'CC Data Source',
  ];
  const lines = [header.map(csvEscape).join(',')];
  for (const r of data.rows) {
    lines.push(
      [
        r.rank,
        r.name,
        r.rollNo,
        r.department,
        r.year,
        r.total,
        r.activeDays,
        r.platforms.leetcode.count,
        r.platforms.leetcode.source,
        r.platforms.codechef.count,
        r.platforms.codechef.source,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${mode}-ranking-${data.endDate}.csv"`);
  res.send(lines.join('\n'));
});

app.get('/api/export/contest-day.csv', (req, res) => {
  const data = getContestDayLeaderboard({
    platform: String(req.query.platform || ''),
    contestId: String(req.query.contestId || ''),
    date: String(req.query.date || ''),
  });

  const allStudents = toPlainList(
    db
      .prepare('SELECT id, roll_no, name FROM students WHERE is_active = 1 ORDER BY roll_no ASC, name ASC')
      .all()
  );

  const attendedIds = new Set(data.rows.map((r) => r.studentId));
  const notAttended = allStudents.filter((s) => !attendedIds.has(s.id));
  const defaultDate = data.selectedDate || data.contest?.contest_date || '';
  const defaultPlatform = data.contest?.platform ? data.contest.platform.toUpperCase() : '';

  const lines = [];
  // Summary lines at the top of CSV
  lines.push(['Total Students', allStudents.length, 'Attended', attendedIds.size, 'Not Attended', notAttended.length].map(csvEscape).join(','));
  lines.push('');

  const header = [
    'Register Number',
    'Name',
    'Status',
    'Platform',
    'Date',
    'Problems Solved',
    'Started Time',
    'Ended Time',
    'Total Time Cost',
  ];
  lines.push(header.map(csvEscape).join(','));

  for (const r of data.rows) {
    lines.push(
      [
        r.rollNo || '',
        r.name,
        'Attended',
        (r.platform || '').toUpperCase(),
        r.contestDate || defaultDate,
        r.problemsSolved != null ? r.problemsSolved : 'N/A',
        r.startedAtFormatted || 'Missing',
        r.endedAtFormatted || 'Missing',
        r.totalTimeCostFormatted || 'Missing',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  for (const s of notAttended) {
    lines.push(
      [
        s.roll_no || '',
        s.name,
        'Not Attended',
        defaultPlatform || '—',
        defaultDate || '—',
        0,
        '—',
        '—',
        '—',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="contest-result.csv"');
  res.send(lines.join('\n'));
});

// ----------------- Settings & Admin Security -----------------
app.get('/api/settings', (_req, res) => {
  res.json({
    settings: getSettings(),
    admin: getPublicAdmin(),
    maxStudents: MAX_STUDENTS,
    enrolledCount: getActiveStudentCount(),
  });
});

const settingsSchema = z.object({
  institutionName: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  autoSyncEnabled: z.boolean().optional(),
  autoSyncIntervalHours: z.number().int().min(1).max(48).optional(),
});

app.put('/api/settings', (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
  }
  if (parsed.data.timezone) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: parsed.data.timezone });
    } catch {
      return res.status(400).json({ error: 'Invalid IANA timezone name (e.g. Asia/Kolkata, UTC).' });
    }
    setSetting('timezone', parsed.data.timezone);
  }
  if (parsed.data.institutionName !== undefined) {
    setSetting('institution_name', parsed.data.institutionName);
  }
  if (parsed.data.autoSyncEnabled !== undefined) {
    setSetting('auto_sync_enabled', String(parsed.data.autoSyncEnabled));
  }
  if (parsed.data.autoSyncIntervalHours !== undefined) {
    setSetting('auto_sync_interval_hours', String(parsed.data.autoSyncIntervalHours));
  }
  res.json({ settings: getSettings() });
});

app.put('/api/admin/profile', (req, res) => {
  const schema = z.object({
    username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._@-]+$/),
    displayName: z.string().trim().min(2).max(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
  }
  res.json({ admin: updateAdminProfile(parsed.data) });
});

app.put('/api/admin/password', (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Password must be at least 8 characters.' });
  }
  const admin = getAdmin();
  if (!verifyPassword(parsed.data.currentPassword, admin.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  updateAdminPassword(parsed.data.newPassword);
  createSession(res);
  res.json({ ok: true });
});

// ----------------- Serve Production Build -----------------
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// ----------------- Periodic Auto-Sync & Automatic Rate-Limit Retry -----------------
let lastAutoCheckAt = Date.now();
let lastAutoRetryAt = 0;
setInterval(() => {
  if (getActiveSyncRunId() != null) return;

  // 1. Automatically retry any rate-limited / errored students every 2 minutes (no manual click needed)
  const limitedCount = getRateLimitedStudentCount();
  if (limitedCount > 0 && Date.now() - lastAutoRetryAt >= 2 * 60 * 1000) {
    lastAutoRetryAt = Date.now();
    console.log(`[auto-retry] Automatically retrying ${limitedCount} rate-limited/errored student(s)...`);
    startRetryLimitedSync();
    return;
  }

  // 2. Scheduled full cohort sync
  const settings = getSettings();
  if (!settings.autoSyncEnabled) return;
  const intervalMs = Math.max(1, settings.autoSyncIntervalHours) * 3600 * 1000;
  if (Date.now() - lastAutoCheckAt >= intervalMs) {
    lastAutoCheckAt = Date.now();
    console.log('[scheduler] Starting scheduled cohort sync...');
    startBulkSync({ triggerType: 'scheduled', resolveCodolio: false });
  }
}, 30 * 1000);

// ----------------- Error Handler -----------------
app.use((err, _req, res, _next) => {
  console.error('[server error]', err);
  res.status(500).json({ error: 'Internal server error.' });
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  console.log(`[server] College Coding Tracker running on http://localhost:${PORT}`);
});
