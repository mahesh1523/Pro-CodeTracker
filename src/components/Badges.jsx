import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  MinusCircle,
  ShieldAlert,
  HelpCircle,
} from 'lucide-react';

export const PLATFORM_META = {
  codeforces: {
    label: 'Codeforces',
    short: 'CF',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-600',
    barColor: '#2563EB',
  },
  leetcode: {
    label: 'LeetCode',
    short: 'LC',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    barColor: '#D97706',
  },
  codechef: {
    label: 'CodeChef',
    short: 'CC',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    dotClass: 'bg-violet-600',
    barColor: '#7C3AED',
  },
  atcoder: {
    label: 'AtCoder',
    short: 'AC',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dotClass: 'bg-teal-600',
    barColor: '#0D9488',
  },
  codolio: {
    label: 'Codolio',
    short: 'CD',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-500',
    barColor: '#64748B',
  },
};

export function PlatformBadge({ platform, size = 'sm' }) {
  const meta = PLATFORM_META[platform] || PLATFORM_META.codolio;
  const pad = size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs';
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border font-medium ${pad} ${meta.badgeClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {size === 'xs' ? meta.short : meta.label}
    </span>
  );
}

export function SyncStatusBadge({ status, title }) {
  const map = {
    ok: {
      label: 'Synced',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: CheckCircle2,
    },
    resolved: {
      label: 'Resolved',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: CheckCircle2,
    },
    partial: {
      label: 'Partial',
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
      Icon: AlertTriangle,
    },
    pending: {
      label: 'Pending',
      cls: 'bg-slate-50 text-slate-600 border-slate-200',
      Icon: Clock,
    },
    not_configured: {
      label: 'Not Set',
      cls: 'bg-slate-50 text-slate-500 border-slate-200',
      Icon: MinusCircle,
    },
    blocked: {
      label: 'Blocked',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      Icon: ShieldAlert,
    },
    rate_limited: {
      label: 'Rate Limited',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: AlertTriangle,
    },
    not_found: {
      label: 'Not Found',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      Icon: XCircle,
    },
    unavailable: {
      label: 'Unavailable',
      cls: 'bg-slate-100 text-slate-600 border-slate-200',
      Icon: HelpCircle,
    },
    no_link: {
      label: 'No Codolio Link',
      cls: 'bg-slate-100 text-slate-600 border-slate-200',
      Icon: MinusCircle,
    },
    error: {
      label: 'Error',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      Icon: XCircle,
    },
    completed: {
      label: 'Completed',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: CheckCircle2,
    },
    running: {
      label: 'Running',
      cls: 'bg-blue-50 text-blue-700 border-blue-200',
      Icon: Clock,
    },
    failed: {
      label: 'Failed',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      Icon: XCircle,
    },
  };
  const cfg = map[status] || map.pending;
  const Icon = cfg.Icon;
  return (
    <span
      title={title || cfg.label}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${cfg.cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {cfg.label}
    </span>
  );
}

export function TimingQualityBadge({ quality, title }) {
  const map = {
    exact: {
      label: 'Exact timing',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: CheckCircle2,
    },
    finish_only: {
      label: 'Finish time only',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: Clock,
    },
    date_only: {
      label: 'Rank / date only',
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      Icon: AlertTriangle,
    },
    missing: {
      label: 'Timing missing',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      Icon: HelpCircle,
    },
  };
  const cfg = map[quality] || map.missing;
  const Icon = cfg.Icon;
  return (
    <span
      title={title || cfg.label}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${cfg.cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {cfg.label}
    </span>
  );
}

export function DataSourceTag({ source }) {
  const map = {
    exact: { label: 'Exact', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    recent_20: { label: 'Recent 20', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
    calendar: { label: 'Calendar', cls: 'text-sky-700 bg-sky-50 border-sky-200' },
    snapshot_delta: { label: 'Snapshot Δ', cls: 'text-violet-700 bg-violet-50 border-violet-200' },
    missing: { label: 'No data', cls: 'text-slate-500 bg-slate-100 border-slate-200' },
  };
  const cfg = map[source] || map.missing;
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.2 text-[10px] font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function formatRelativeTime(iso) {
  if (!iso) return 'Never';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 0) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatDurationSec(sec) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '—';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
