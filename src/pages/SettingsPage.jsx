import { useEffect, useState } from 'react';
import { Shield, Save, KeyRound, Loader2 } from 'lucide-react';
import { api } from '../api';

export function SettingsPage({ onAdminUpdated, onNotify }) {
  const [institutionName, setInstitutionName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [autoSyncIntervalHours, setAutoSyncIntervalHours] = useState(6);
  const [savingSettings, setSavingSettings] = useState(false);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    api.get('/api/settings').then((res) => {
      setInstitutionName(res.settings.institutionName || '');
      setTimezone(res.settings.timezone || 'Asia/Kolkata');
      setAutoSyncEnabled(Boolean(res.settings.autoSyncEnabled));
      setAutoSyncIntervalHours(res.settings.autoSyncIntervalHours || 6);
      setUsername(res.admin?.username || '');
      setDisplayName(res.admin?.displayName || '');
    });
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.put('/api/settings', {
        institutionName,
        timezone,
        autoSyncEnabled,
        autoSyncIntervalHours: Number(autoSyncIntervalHours),
      });
      onNotify?.('Tracker settings saved.');
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.put('/api/admin/profile', { username, displayName });
      onAdminUpdated?.(res.admin);
      onNotify?.('Admin profile updated.');
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      onNotify?.('New passwords do not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await api.put('/api/admin/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onNotify?.('Admin password updated successfully.');
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Settings &amp; Admin Security</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Single-admin configuration, display timezone, and automated sync scheduling.
        </p>
      </div>

      {/* General & Scheduler */}
      <form onSubmit={handleSaveSettings} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Tracker Preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Institution / Cohort Name</label>
            <input
              type="text"
              required
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reporting Timezone (IANA)</label>
            <input
              type="text"
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="Asia/Kolkata"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={(e) => setAutoSyncEnabled(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <div>
              <p className="text-xs font-semibold text-slate-800">Enable scheduled background sync</p>
              <p className="text-[11px] text-slate-500">
                Runs while the backend server is online. Captures daily snapshots automatically (important for CodeChef deltas).
              </p>
            </div>
          </label>
          <div className="flex items-center gap-2 shrink-0 text-xs">
            <span className="text-slate-600">Every</span>
            <input
              type="number"
              min={1}
              max={48}
              value={autoSyncIntervalHours}
              onChange={(e) => setAutoSyncIntervalHours(e.target.value)}
              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-center"
            />
            <span className="text-slate-600">hours</span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {savingSettings ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Settings
          </button>
        </div>
      </form>

      {/* Admin Profile */}
      <form onSubmit={handleSaveProfile} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Single Admin Account</h2>
        </div>
        <p className="text-xs text-slate-500">
          This app strictly allows only one admin account at the database level (`CHECK id = 1`). There are no student accounts.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Admin Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Update Profile
          </button>
        </div>
      </form>

      {/* Change Password */}
      <form onSubmit={handleSavePassword} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Change Admin Password</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="password"
            required
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password (min 8)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {savingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Update Password
          </button>
        </div>
      </form>
    </div>
  );
}
