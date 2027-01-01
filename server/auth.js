import crypto from 'node:crypto';
import { db, toPlain } from './db.js';

export const SESSION_COOKIE_NAME = 'cct_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Simple in-memory login throttle per IP
const loginAttempts = new Map();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function getAdmin() {
  return toPlain(
    db.prepare('SELECT id, username, display_name, password_hash, created_at, updated_at FROM admin WHERE id = 1').get()
  );
}

export function getPublicAdmin() {
  const admin = getAdmin();
  if (!admin) return null;
  return {
    id: admin.id,
    username: admin.username,
    displayName: admin.display_name,
    createdAt: admin.created_at,
    updatedAt: admin.updated_at,
  };
}

export function createInitialAdmin({ username, displayName, password }) {
  const existing = getAdmin();
  if (existing) {
    throw new Error('The single admin account is already configured.');
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO admin (id, username, display_name, password_hash, created_at, updated_at)
     VALUES (1, ?, ?, ?, ?, ?)`
  ).run(username.trim(), (displayName || 'Administrator').trim(), hashPassword(password), now, now);
  return getPublicAdmin();
}

export function ensureEnvAdmin() {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  const envPass = process.env.ADMIN_PASSWORD;
  if (envUser && envPass && !getAdmin()) {
    createInitialAdmin({
      username: envUser,
      displayName: 'Administrator',
      password: envPass,
    });
    console.log(`[auth] Initialized single admin account "${envUser}" from environment.`);
  }
}

export function updateAdminPassword(newPassword) {
  const now = new Date().toISOString();
  db.prepare('UPDATE admin SET password_hash = ?, updated_at = ? WHERE id = 1').run(
    hashPassword(newPassword),
    now
  );
  // Revoke all existing sessions except caller re-creates one
  db.prepare('DELETE FROM sessions').run();
}

export function updateAdminProfile({ displayName, username }) {
  const now = new Date().toISOString();
  db.prepare('UPDATE admin SET display_name = ?, username = ?, updated_at = ? WHERE id = 1').run(
    displayName.trim(),
    username.trim(),
    now
  );
  return getPublicAdmin();
}

export function createSession(res) {
  // Clean expired sessions opportunistically
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;

  db.prepare(
    'INSERT INTO sessions (token_hash, admin_id, expires_at, created_at) VALUES (?, 1, ?, ?)'
  ).run(tokenHash, expiresAt, new Date().toISOString());

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function destroySession(req, res) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
  });
}

export function getSessionAdmin(req) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token || typeof token !== 'string') return null;

  const session = toPlain(
    db.prepare('SELECT token_hash, expires_at FROM sessions WHERE token_hash = ?').get(hashToken(token))
  );
  if (!session) return null;
  if (session.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.token_hash);
    return null;
  }
  return getPublicAdmin();
}

export function requireAdmin(req, res, next) {
  const admin = getSessionAdmin(req);
  if (!admin) {
    return res.status(401).json({ error: 'Authentication required. Admin login only.' });
  }
  req.admin = admin;
  next();
}

export function checkLoginThrottle(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.firstAt > WINDOW_MS) {
    return { allowed: true };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((entry.firstAt + WINDOW_MS - now) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

export function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.firstAt > WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}
