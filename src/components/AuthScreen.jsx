import { useState } from 'react';
import { Lock, ShieldCheck, ArrowRight, AlertCircle } from 'lucide-react';
import { api } from '../api';
import { CodeTrackerLogo } from './Logo';

export function AuthScreen({ configured, institutionName, onAuthenticated }) {
  const [username, setUsername] = useState(configured ? '' : 'admin');
  const [displayName, setDisplayName] = useState('Faculty Admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!configured && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/auth/login' : '/api/auth/setup';
      const payload = configured
        ? { username: username.trim(), password }
        : { username: username.trim(), displayName: displayName.trim(), password };
      const data = await api.post(endpoint, payload);
      onAuthenticated(data.admin);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center mb-8">
          <CodeTrackerLogo className="h-12 w-12 shadow-sm mb-4 rounded-xl" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">CodeTracker</h1>
          <p className="text-sm text-slate-500 mt-1">{institutionName || 'College Coding Tracker'}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-7">
          <div className="flex items-start gap-3 mb-6 pb-5 border-b border-slate-100">
            <div className="mt-0.5 rounded-lg bg-blue-50 p-2 text-blue-700">
              {configured ? <Lock className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {configured ? 'Admin Sign In' : 'Initialize Single Admin Account'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {configured
                  ? 'Single administrator access only. There are no separate student logins.'
                  : 'First-time setup: create the sole administrator account for this tracker. Registration closes permanently after this step.'}
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Admin Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. admin"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {!configured && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Prof. Sharma"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={configured ? 1 : 8}
                autoComplete={configured ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={configured ? 'Enter admin password' : 'Minimum 8 characters'}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {!configured && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? configured
                  ? 'Signing in...'
                  : 'Creating admin account...'
                : configured
                ? 'Sign In to Dashboard'
                : 'Create Admin Account'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          Tracks LeetCode, CodeChef, Codeforces &amp; AtCoder via Codolio links · 67 students
        </p>
      </div>
    </div>
  );
}
