import { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  BarChart3,
  Trophy,
  CalendarDays,
  Users,
  RefreshCw,
  Settings,
  LogOut,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from './api';
import { CodeTrackerLogo } from './components/Logo';
import { AuthScreen } from './components/AuthScreen';
import { StudentDrawer } from './components/StudentDrawer';
import { StudentModal } from './components/StudentModal';
import { OverviewPage } from './pages/OverviewPage';
import { LeaderboardsPage } from './pages/LeaderboardsPage';
import { ContestCalendarPage } from './pages/ContestCalendarPage';
import { ContestResultPage } from './pages/ContestResultPage';
import { StudentsPage } from './pages/StudentsPage';
import { SyncCenterPage } from './pages/SyncCenterPage';
import { SettingsPage } from './pages/SettingsPage';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'leaderboards', label: 'Leaderboards', Icon: BarChart3 },
  { id: 'contest-calendar', label: 'Contest Calendar', Icon: CalendarDays },
  { id: 'contest-result', label: 'Contest Result', Icon: Trophy },
  { id: 'students', label: 'Students', Icon: Users },
  { id: 'sync', label: 'Sync Center', Icon: RefreshCw },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export default function App() {
  const [auth, setAuth] = useState({ loading: true, configured: false, authenticated: false, admin: null, institutionName: '' });
  const [page, setPage] = useState('overview');
  const [contestResultSelection, setContestResultSelection] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [editStudent, setEditStudent] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && prev.message === message ? null : prev));
    }, 4500);
  }, []);

  const checkAuth = async () => {
    try {
      const res = await api.get('/api/auth/status');
      setAuth({ loading: false, ...res });
    } catch {
      setAuth({ loading: false, configured: false, authenticated: false, admin: null, institutionName: '' });
    }
  };

  useEffect(() => {
    checkAuth();
  }, []);

  // Poll sync running state cleanly when authenticated
  useEffect(() => {
    if (!auth.authenticated) return;
    const poll = () => {
      api.get('/api/sync/status').then((res) => {
        setIsSyncing(Boolean(res.isRunning));
      }).catch(() => {});
    };
    poll();
    const timer = setInterval(poll, 4000);
    return () => clearInterval(timer);
  }, [auth.authenticated]);

  const handleLogout = async () => {
    await api.post('/api/auth/logout');
    setAuth((prev) => ({ ...prev, authenticated: false, admin: null }));
    setSelectedStudentId(null);
  };

  const handleTriggerSyncAll = async (resolveCodolio = false) => {
    try {
      const res = await api.post('/api/sync/all', { resolveCodolio });
      setIsSyncing(true);
      notify(res.alreadyRunning ? 'A sync run is already in progress.' : 'Started cohort sync across available APIs.');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  if (auth.loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-xs text-slate-400">
        Loading CodeTracker...
      </div>
    );
  }

  if (!auth.authenticated) {
    return (
      <AuthScreen
        configured={auth.configured}
        institutionName={auth.institutionName}
        onAuthenticated={(admin) => {
          setAuth((prev) => ({ ...prev, configured: true, authenticated: true, admin }));
          setPage('overview');
        }}
      />
    );
  }

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2.5 px-5 py-5 border-b border-slate-100">
        <CodeTrackerLogo className="h-9 w-9 shrink-0 shadow-xs rounded-[10px]" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">CodeTracker</p>
          <p className="text-[11px] text-slate-500 truncate">Admin-Only Portal</p>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = page === id;
          return (
            <button
              key={id}
              onClick={() => {
                setPage(id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-4 w-4 ${id === 'sync' && isSyncing ? 'animate-spin' : ''}`} />
              <span>{label}</span>
              {id === 'sync' && isSyncing && (
                <span className="ml-auto h-2 w-2 rounded-full bg-blue-400 animate-pulse" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-100 space-y-2">
        <div className="px-3 py-2 rounded-xl bg-slate-50">
          <p className="text-xs font-semibold text-slate-800 truncate">
            {auth.admin?.displayName || 'Administrator'}
          </p>
          <p className="text-[11px] font-mono text-slate-500 truncate">@{auth.admin?.username}</p>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white h-full shadow-2xl border-r border-slate-200 relative">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </div>
          <div className="flex-1 bg-slate-900/35" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-white border-b border-slate-200">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <CodeTrackerLogo className="h-7 w-7 shrink-0" />
            <span className="text-sm font-bold text-slate-900">CodeTracker</span>
          </div>
          {isSyncing && (
            <span className="text-[11px] font-medium text-blue-600 flex items-center gap-1">
              <RefreshCw className="h-3 w-3 animate-spin" /> Syncing
            </span>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {page === 'overview' && (
            <OverviewPage
              onNavigate={setPage}
              onSelectStudent={setSelectedStudentId}
              onTriggerSyncAll={() => handleTriggerSyncAll(false)}
              isSyncing={isSyncing}
            />
          )}
          {page === 'leaderboards' && <LeaderboardsPage onSelectStudent={setSelectedStudentId} />}
          {page === 'contest-calendar' && (
            <ContestCalendarPage
              onOpenContestResult={(sel) => {
                setContestResultSelection(sel);
                setPage('contest-result');
              }}
              onNotify={notify}
            />
          )}
          {page === 'contest-result' && (
            <ContestResultPage
              initialSelection={contestResultSelection}
              onSelectStudent={setSelectedStudentId}
              onNotify={notify}
            />
          )}
          {page === 'students' && (
            <StudentsPage onSelectStudent={setSelectedStudentId} onNotify={notify} />
          )}
          {page === 'sync' && (
            <SyncCenterPage
              onTriggerSyncAll={handleTriggerSyncAll}
              isSyncing={isSyncing}
              onNotify={notify}
            />
          )}
          {page === 'settings' && (
            <SettingsPage
              onAdminUpdated={(admin) => setAuth((prev) => ({ ...prev, admin }))}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Student Detail Drawer */}
      <StudentDrawer
        studentId={selectedStudentId}
        onClose={() => setSelectedStudentId(null)}
        onEdit={(s) => setEditStudent(s)}
        onSynced={(msg) => notify(msg)}
      />

      {/* Quick Edit from Drawer */}
      <StudentModal
        open={Boolean(editStudent)}
        student={editStudent}
        onClose={() => setEditStudent(null)}
        onSaved={(msg) => {
          notify(msg);
          const id = editStudent?.id;
          setEditStudent(null);
          if (id && selectedStudentId === id) {
            setSelectedStudentId(null);
            setTimeout(() => setSelectedStudentId(id), 10);
          }
        }}
      />

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[60] max-w-sm rounded-xl border px-4 py-3 shadow-lg flex items-center gap-2.5 text-xs font-medium ${
            toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
