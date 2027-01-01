import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_TIMEZONE, toPlain, toPlainList } from './utils.js';

const dbPath = path.resolve(process.cwd(), process.env.DB_PATH || 'data/tracker.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

// Configure SQLite for durability & concurrency
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

const PLATFORM_CHECK_TABLES = [
  {
    name: 'platform_profiles',
    ddl: `
      CREATE TABLE platform_profiles (
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
        handle TEXT,
        status TEXT NOT NULL DEFAULT 'not_configured',
        source_name TEXT,
        total_solved INTEGER,
        easy_solved INTEGER,
        medium_solved INTEGER,
        hard_solved INTEGER,
        rating INTEGER,
        max_rating INTEGER,
        rank_label TEXT,
        contests_count INTEGER,
        has_solve_timestamps TEXT NOT NULL DEFAULT 'none',
        has_contest_timestamps TEXT NOT NULL DEFAULT 'none',
        quality_notes_json TEXT NOT NULL DEFAULT '[]',
        last_error TEXT,
        last_synced_at TEXT,
        PRIMARY KEY (student_id, platform)
      );
    `,
  },
  {
    name: 'metric_snapshots',
    ddl: `
      CREATE TABLE metric_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
        snapshot_date TEXT NOT NULL,
        total_solved INTEGER,
        rating INTEGER,
        captured_at TEXT NOT NULL,
        UNIQUE (student_id, platform, snapshot_date)
      );
    `,
  },
  {
    name: 'solved_submissions',
    ddl: `
      CREATE TABLE solved_submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
        problem_key TEXT NOT NULL,
        problem_name TEXT NOT NULL,
        problem_url TEXT,
        difficulty TEXT,
        rating INTEGER,
        solved_at INTEGER,
        solved_date TEXT,
        contest_id TEXT,
        participant_type TEXT,
        source TEXT NOT NULL,
        UNIQUE (student_id, platform, problem_key)
      );
    `,
    indexes: [
      'CREATE INDEX IF NOT EXISTS idx_solved_date ON solved_submissions(solved_date, platform);',
      'CREATE INDEX IF NOT EXISTS idx_solved_student_date ON solved_submissions(student_id, solved_date);',
    ],
  },
  {
    name: 'daily_activity',
    ddl: `
      CREATE TABLE daily_activity (
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
        activity_date TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        metric_type TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (student_id, platform, activity_date)
      );
    `,
    indexes: ['CREATE INDEX IF NOT EXISTS idx_daily_activity_date ON daily_activity(activity_date);'],
  },
  {
    name: 'contests',
    ddl: `
      CREATE TABLE contests (
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
        contest_id TEXT NOT NULL,
        name TEXT NOT NULL,
        contest_date TEXT,
        start_time INTEGER,
        duration_seconds INTEGER,
        url TEXT,
        phase TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (platform, contest_id)
      );
    `,
    indexes: ['CREATE INDEX IF NOT EXISTS idx_contests_date ON contests(contest_date DESC);'],
  },
  {
    name: 'contest_results',
    ddl: `
      CREATE TABLE contest_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
        contest_id TEXT NOT NULL,
        contest_name TEXT NOT NULL,
        contest_url TEXT,
        contest_date TEXT,
        start_time INTEGER,
        end_time INTEGER,
        rank INTEGER,
        old_rating INTEGER,
        new_rating INTEGER,
        rating_delta INTEGER,
        problems_solved INTEGER,
        total_problems INTEGER,
        penalty INTEGER,
        finish_time_seconds INTEGER,
        earliest_solve_seconds INTEGER,
        latest_solve_seconds INTEGER,
        timing_quality TEXT NOT NULL DEFAULT 'missing',
        timing_note TEXT,
        raw_source TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        UNIQUE (student_id, platform, contest_id)
      );
    `,
    indexes: [
      'CREATE INDEX IF NOT EXISTS idx_contest_results_contest ON contest_results(platform, contest_id);',
      'CREATE INDEX IF NOT EXISTS idx_contest_results_date ON contest_results(contest_date DESC);',
    ],
  },
];

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'Administrator',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES admin(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      roll_no TEXT,
      department TEXT,
      year TEXT,
      codolio_url TEXT,
      codolio_key TEXT UNIQUE,
      codolio_status TEXT NOT NULL DEFAULT 'pending',
      codolio_note TEXT,
      codolio_total_ref INTEGER,
      codolio_last_sync TEXT,
      codeforces_handle TEXT,
      leetcode_username TEXT,
      codechef_username TEXT,
      atcoder_handle TEXT,
      notes TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_profiles (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
      handle TEXT,
      status TEXT NOT NULL DEFAULT 'not_configured',
      source_name TEXT,
      total_solved INTEGER,
      easy_solved INTEGER,
      medium_solved INTEGER,
      hard_solved INTEGER,
      rating INTEGER,
      max_rating INTEGER,
      rank_label TEXT,
      contests_count INTEGER,
      has_solve_timestamps TEXT NOT NULL DEFAULT 'none',
      has_contest_timestamps TEXT NOT NULL DEFAULT 'none',
      quality_notes_json TEXT NOT NULL DEFAULT '[]',
      last_error TEXT,
      last_synced_at TEXT,
      PRIMARY KEY (student_id, platform)
    );

    CREATE TABLE IF NOT EXISTS metric_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
      snapshot_date TEXT NOT NULL,
      total_solved INTEGER,
      rating INTEGER,
      captured_at TEXT NOT NULL,
      UNIQUE (student_id, platform, snapshot_date)
    );

    CREATE TABLE IF NOT EXISTS solved_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
      problem_key TEXT NOT NULL,
      problem_name TEXT NOT NULL,
      problem_url TEXT,
      difficulty TEXT,
      rating INTEGER,
      solved_at INTEGER,
      solved_date TEXT,
      contest_id TEXT,
      participant_type TEXT,
      source TEXT NOT NULL,
      UNIQUE (student_id, platform, problem_key)
    );

    CREATE INDEX IF NOT EXISTS idx_solved_date ON solved_submissions(solved_date, platform);
    CREATE INDEX IF NOT EXISTS idx_solved_student_date ON solved_submissions(student_id, solved_date);

    CREATE TABLE IF NOT EXISTS daily_activity (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
      activity_date TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      metric_type TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (student_id, platform, activity_date)
    );

    CREATE INDEX IF NOT EXISTS idx_daily_activity_date ON daily_activity(activity_date);

    CREATE TABLE IF NOT EXISTS contests (
      platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
      contest_id TEXT NOT NULL,
      name TEXT NOT NULL,
      contest_date TEXT,
      start_time INTEGER,
      duration_seconds INTEGER,
      url TEXT,
      phase TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (platform, contest_id)
    );

    CREATE INDEX IF NOT EXISTS idx_contests_date ON contests(contest_date DESC);

    CREATE TABLE IF NOT EXISTS contest_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef', 'atcoder')),
      contest_id TEXT NOT NULL,
      contest_name TEXT NOT NULL,
      contest_url TEXT,
      contest_date TEXT,
      start_time INTEGER,
      end_time INTEGER,
      rank INTEGER,
      old_rating INTEGER,
      new_rating INTEGER,
      rating_delta INTEGER,
      problems_solved INTEGER,
      total_problems INTEGER,
      penalty INTEGER,
      finish_time_seconds INTEGER,
      earliest_solve_seconds INTEGER,
      latest_solve_seconds INTEGER,
      timing_quality TEXT NOT NULL DEFAULT 'missing',
      timing_note TEXT,
      raw_source TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      UNIQUE (student_id, platform, contest_id)
    );

    CREATE INDEX IF NOT EXISTS idx_contest_results_contest ON contest_results(platform, contest_id);
    CREATE INDEX IF NOT EXISTS idx_contest_results_date ON contest_results(contest_date DESC);

    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL,
      status TEXT NOT NULL,
      students_total INTEGER NOT NULL DEFAULT 0,
      students_processed INTEGER NOT NULL DEFAULT 0,
      students_succeeded INTEGER NOT NULL DEFAULT 0,
      students_partial INTEGER NOT NULL DEFAULT 0,
      students_failed INTEGER NOT NULL DEFAULT 0,
      summary_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sync_run_id INTEGER REFERENCES sync_runs(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      message TEXT NOT NULL,
      http_status INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sync_logs_run ON sync_logs(sync_run_id);
    CREATE INDEX IF NOT EXISTS idx_sync_logs_created ON sync_logs(created_at DESC);
  `);

  // Safe migration: add atcoder_handle column to students if missing
  const stuCols = toPlainList(db.prepare('PRAGMA table_info(students)').all());
  if (!stuCols.some((c) => c.name === 'atcoder_handle')) {
    db.exec('ALTER TABLE students ADD COLUMN atcoder_handle TEXT;');
  }

  // Safe migration: expand platform CHECK constraints to include 'atcoder'
  for (const tbl of PLATFORM_CHECK_TABLES) {
    const info = toPlain(
      db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(tbl.name)
    );
    if (info?.sql && !info.sql.includes("'atcoder'")) {
      db.exec('PRAGMA foreign_keys = OFF;');
      const tmpName = `${tbl.name}_old_mig`;
      db.exec(`ALTER TABLE ${tbl.name} RENAME TO ${tmpName};`);
      db.exec(tbl.ddl);
      db.exec(`INSERT INTO ${tbl.name} SELECT * FROM ${tmpName};`);
      db.exec(`DROP TABLE ${tmpName};`);
      if (tbl.indexes) {
        for (const idx of tbl.indexes) db.exec(idx);
      }
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const now = new Date().toISOString();
  const defaults = {
    institution_name: 'Department of Computer Science',
    timezone: DEFAULT_TIMEZONE,
    auto_sync_enabled: 'false',
    auto_sync_interval_hours: '6',
  };
  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [key, value] of Object.entries(defaults)) {
    upsertSetting.run(key, value, now);
  }
}

export function getSettings() {
  const rows = toPlainList(db.prepare('SELECT key, value FROM settings').all());
  const out = {};
  for (const row of rows) {
    out[row.key] = row.value;
  }
  return {
    institutionName: out.institution_name || 'Department of Computer Science',
    timezone: out.timezone || DEFAULT_TIMEZONE,
    autoSyncEnabled: out.auto_sync_enabled === 'true',
    autoSyncIntervalHours: Number(out.auto_sync_interval_hours || 6),
  };
}

export function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, String(value), new Date().toISOString());
}

export function getDbPath() {
  return dbPath;
}

export function getActiveStudentCount() {
  const row = toPlain(db.prepare('SELECT COUNT(*) AS count FROM students WHERE is_active = 1').get());
  return row ? Number(row.count) : 0;
}

export function runInTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export { toPlain, toPlainList };
