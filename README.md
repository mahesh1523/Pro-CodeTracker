# CodeTrack Admin — College Coding Tracker

An **admin-only** full-stack college coding tracker for up to **60 students** with a real Node.js/Express backend, persistent SQLite database (`node:sqlite`), single-admin authentication, and live integrations with **Codeforces**, **LeetCode**, **CodeChef**, and best-effort **Codolio** profile lookups.

## Key Features

- **Single Admin Login Only**: Database schema enforces `CHECK (id = 1)` on the `admin` table. No student logins, no public signup. On first launch, either set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` or complete the one-time setup screen (which locks permanently after creation).
- **Codolio Link Intake (Max 60 Students)**: Add students individually or via bulk import using `https://codolio.com/profile/<username>` links. Hard 60-student cap is enforced transactionally in SQLite.
- **Honest Multi-Platform Sync Engine**:
  - **Codeforces** (*Official Public API*): Unique accepted solves, exact submission timestamps (`creationTimeSeconds`), ratings, contest history, and official `contest.standings` fetcher for exact contest solve timing & penalty.
  - **LeetCode** (*Public GraphQL*): Total solved + Easy/Medium/Hard split, contest rating/history, daily submission calendar counts, and latest ~20 accepted submission timestamps (explicitly labeled `Recent 20` / `Calendar` / `Finish time only`).
  - **CodeChef** (*Best-effort Public Profile*): Total solved, rating, stars, global rank, and contest rating history when publicly accessible. Because CodeChef exposes no open API or per-problem solve timestamps, daily/weekly gains rely on stored **snapshot deltas** (`Snapshot Δ`) and any anti-bot/403 block is logged honestly without bypassing.
  - **Codolio** (*Best-effort Public Lookup*): Attempts to resolve linked platform handles from `api.codolio.com/profile?userKey=...` with a short timeout. Reference totals from Codolio are displayed separately and **never** mixed into verified platform totals to avoid double counting.
- **Leaderboards & Contest-Day Top 3**:
  - **Overall Leaderboard**: Verified total problems solved, per-platform breakdown, difficulty split, sorting, department/batch filtering, and CSV export.
  - **Daily & Weekly Rankings**: Truthful activity breakdown per platform with source tags (`Exact`, `Recent 20`, `Calendar`, `Snapshot Δ`, `No data`) and 7-day sparklines.
  - **Contest-Day Leaderboard**: Top 3 Podium + full table, supporting both **By Contest Date** and **Specific Contest** (plus a one-click Codeforces Contest ID fetcher for official standings). Always shows an explicit **Timing Data Completeness Banner** and flags ties where timing data is missing.

## Requirements

- **Node.js 22.5+** (built and verified on **Node.js 24.14.1** using the built-in `node:sqlite` module — zero native compilation needed).

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure environment variables
cp .env.example .env

# 3. Build frontend and start server on http://localhost:3000
npm run build
npm start
```

### Development Mode

Run backend (`:3000`) and Vite HMR frontend (`:5173`) together:

```bash
npm run dev
```

## Security Notes

- Passwords are hashed using Node's `crypto.scryptSync` with per-admin random salt and verified with `timingSafeEqual`.
- Sessions are stored in SQLite as SHA-256 token hashes and delivered via `HttpOnly; SameSite=Lax` cookies.
- All `/api/*` routes (except `/api/health` and auth bootstrap/login endpoints) require a valid admin session.
- All sync requests use polite spacing (`300–400ms`), strict timeouts, and **never** bypass CAPTCHAs, Cloudflare gates, or HTTP `403`/`429` blocks.

## Database File

Stored persistently at `data/tracker.db` (configurable via `DB_PATH` in `.env`). Tables include:
- `admin`, `sessions`, `settings`
- `students`, `platform_profiles`, `metric_snapshots`
- `solved_submissions`, `daily_activity`
- `contests`, `contest_results`
- `sync_runs`, `sync_logs`
