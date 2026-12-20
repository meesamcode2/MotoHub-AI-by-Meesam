import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchAdminBookings,
  fetchAdminSession,
  fetchAdminStatus,
  loginAdmin,
  logoutAdmin,
  submitAdminDecision,
} from '../lib/adminApi';
import { ApiError } from '../lib/api';
import {
  AdminAnalyticsSection,
  type LiveAnalyticsSummary,
} from '../components/AdminAnalyticsSection';
import type {
  AdminBooking,
  AdminBookingsResponse,
  AdminDecisionAction,
} from '../types/motohub';

type StatusFilter = 'all' | 'pending' | 'awaiting' | 'confirmed' | 'rejected' | 'other';
type SortKey = 'date-desc' | 'date-asc' | 'id-asc' | 'customer-asc' | 'motorcycle-asc' | 'status-asc';

function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDateKey(rawDate: string): string | null {
  const trimmed = rawDate.trim();
  if (!trimmed) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalDateKey(parsed);
}

function getRelativeDateKey(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return formatLocalDateKey(d);
}

function isTestRideType(rawType: string): boolean {
  const normalized = rawType.trim().toLowerCase();
  return (
    normalized === 'test ride' ||
    normalized.startsWith('test ride ') ||
    normalized.startsWith('test ride(') ||
    normalized === 'test_ride' ||
    normalized === 'test-ride'
  );
}

function isEligibleTestRideBooking(booking: AdminBooking): boolean {
  const id = booking.bookingId.trim();
  const status = booking.status.trim().toLowerCase();
  const approvalStatus = (booking.approvalStatus || '').trim().toLowerCase();
  return (
    Boolean(id) &&
    status === 'pending' &&
    approvalStatus === 'pending' &&
    isTestRideType(booking.bookingType)
  );
}

function getDisplayStatusInfo(booking: AdminBooking): {
  label: string;
  filterBucket: Exclude<StatusFilter, 'all'>;
  visualKind: 'pending' | 'awaiting' | 'confirmed' | 'rejected' | 'other';
} {
  const rawStatus = booking.status.trim();
  const s = rawStatus.toLowerCase();
  const a = (booking.approvalStatus || '').trim().toLowerCase();

  // After admin approval, keep showing "Approved — Awaiting Confirmation"
  // until the existing n8n approval workflow updates Status to Confirmed.
  if (a === 'approved' && s !== 'confirmed') {
    return {
      label: 'Approved — Awaiting Confirmation',
      filterBucket: 'awaiting',
      visualKind: 'awaiting',
    };
  }
  if (s === 'confirmed') {
    return { label: rawStatus, filterBucket: 'confirmed', visualKind: 'confirmed' };
  }
  if (a === 'rejected' || s.includes('reject') || s.includes('declin')) {
    return { label: rawStatus || 'Rejected', filterBucket: 'rejected', visualKind: 'rejected' };
  }
  if (s.includes('pending')) {
    return { label: rawStatus, filterBucket: 'pending', visualKind: 'pending' };
  }
  if (s.includes('confirm') || s.includes('approv') || s.includes('schedul')) {
    return { label: rawStatus, filterBucket: 'confirmed', visualKind: 'confirmed' };
  }
  return { label: rawStatus || 'Unknown', filterBucket: 'other', visualKind: 'other' };
}

function StatusBadge({ booking }: { booking: AdminBooking }) {
  const info = getDisplayStatusInfo(booking);
  if (info.visualKind === 'awaiting') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-sky-950/55 text-sky-300 border border-sky-700/45 whitespace-nowrap">
        <Clock className="w-3 h-3 shrink-0" />
        {info.label}
      </span>
    );
  }
  if (info.visualKind === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-950/50 text-amber-300 border border-amber-700/40 whitespace-nowrap">
        <Clock className="w-3 h-3 shrink-0" />
        {info.label}
      </span>
    );
  }
  if (info.visualKind === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-950/50 text-emerald-300 border border-emerald-700/40 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        {info.label}
      </span>
    );
  }
  if (info.visualKind === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-red-950/50 text-red-300 border border-red-800/50 whitespace-nowrap">
        <XCircle className="w-3 h-3 shrink-0" />
        {info.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-800/80 text-zinc-300 border border-zinc-700/70 whitespace-nowrap">
      {info.label}
    </span>
  );
}

function formatExpiryTime(timestamp: number | null): string {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

interface AdminDashboardPageProps {
  onLogoutSuccess?: () => void;
}

export function AdminDashboardPage({ onLogoutSuccess }: AdminDashboardPageProps) {
  // Configuration & session state (CSRF token kept ONLY in React memory)
  const [checkingInit, setCheckingInit] = useState(true);
  const [configured, setConfigured] = useState<boolean>(false);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [csrfToken, setCsrfToken] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);

  // Login form state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Bookings data state
  const [bookingsData, setBookingsData] = useState<AdminBookingsResponse | null>(null);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);

  // Table filter & sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('date-desc');

  // Decision confirmation dialog & result notice
  const [pendingDecision, setPendingDecision] = useState<{
    booking: AdminBooking;
    action: AdminDecisionAction;
  } | null>(null);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionFeedback, setDecisionFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const resetAuthMemory = useCallback(() => {
    setAuthenticated(false);
    setCsrfToken('');
    setExpiresAt(null);
    setBookingsData(null);
    setPendingDecision(null);
  }, []);

  const loadBookings = useCallback(async () => {
    setLoadingBookings(true);
    setBookingsError(null);
    try {
      const data = await fetchAdminBookings();
      setBookingsData(data);
      setLastRefreshedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        resetAuthMemory();
        setLoginError('Your admin session expired. Please sign in again.');
        return;
      }
      if (err instanceof ApiError && err.status === 503) {
        resetAuthMemory();
        setConfigured(false);
        return;
      }
      setBookingsError(
        err instanceof Error
          ? err.message
          : 'Unable to load live bookings from the backend.',
      );
    } finally {
      setLoadingBookings(false);
    }
  }, [resetAuthMemory]);

  const initializeAdmin = useCallback(async () => {
    setCheckingInit(true);
    setLoginError(null);
    try {
      const status = await fetchAdminStatus();
      setConfigured(status.configured);
      setMissingKeys(status.missingKeys);

      if (!status.configured) {
        resetAuthMemory();
        return;
      }

      const session = await fetchAdminSession();
      if (session.authenticated && session.csrfToken) {
        setAuthenticated(true);
        setCsrfToken(session.csrfToken);
        setExpiresAt(session.expiresAt || null);
        await loadBookings();
      } else {
        resetAuthMemory();
      }
    } catch (err) {
      setBookingsError(
        err instanceof Error ? err.message : 'Unable to verify admin dashboard status.',
      );
    } finally {
      setCheckingInit(false);
    }
  }, [loadBookings, resetAuthMemory]);

  useEffect(() => {
    void initializeAdmin();
  }, [initializeAdmin]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginBusy || !password) return;

    setLoginBusy(true);
    setLoginError(null);
    setDecisionFeedback(null);

    try {
      const session = await loginAdmin(password);
      // Clear password from React state immediately after login
      setPassword('');
      if (session.authenticated && session.csrfToken) {
        setAuthenticated(true);
        setCsrfToken(session.csrfToken);
        setExpiresAt(session.expiresAt || null);
        await loadBookings();
      } else {
        setLoginError('Server did not establish a valid admin session.');
      }
    } catch (err) {
      setPassword('');
      if (err instanceof ApiError && err.status === 503) {
        await initializeAdmin();
        return;
      }
      setLoginError(
        err instanceof Error ? err.message : 'Invalid admin password or sign-in rejected.',
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setDecisionFeedback(null);
    try {
      await logoutAdmin(csrfToken);
    } catch {
      // Clear local session state and return to dashboard even if session had already expired
    } finally {
      resetAuthMemory();
      setPassword('');
      setLoginError(null);
      setLogoutBusy(false);
      onLogoutSuccess?.();
    }
  };

  const handleConfirmDecision = async () => {
    if (!pendingDecision || decisionBusy || !csrfToken) return;

    const { booking, action } = pendingDecision;
    setDecisionBusy(true);
    setDecisionFeedback(null);

    try {
      const res = await submitAdminDecision(booking.bookingId, action, csrfToken);
      setPendingDecision(null);
      setDecisionFeedback({
        kind: 'success',
        text: res.message,
      });
      // Always refresh live records after a backend-confirmed decision
      await loadBookings();
    } catch (err) {
      setPendingDecision(null);
      if (err instanceof ApiError && err.status === 401) {
        resetAuthMemory();
        setLoginError('Your session expired before the decision was processed. Please sign in again.');
        return;
      }
      setDecisionFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'The backend did not confirm this decision. Refresh records before retrying.',
      });
    } finally {
      setDecisionBusy(false);
    }
  };

  const allBookings = bookingsData?.bookings || [];

  const availableTypes = useMemo(() => {
    const types = new Set<string>();
    for (const b of allBookings) {
      if (b.bookingType) types.add(b.bookingType);
    }
    return Array.from(types).sort();
  }, [allBookings]);

  const pendingEligibleBookings = useMemo(
    () => allBookings.filter((b) => isEligibleTestRideBooking(b)),
    [allBookings],
  );

  const analyticsSummary: LiveAnalyticsSummary = useMemo(() => {
    if (allBookings.length > 0) {
      let pending = 0;
      let awaitingConfirmation = 0;
      let confirmed = 0;
      let rejected = 0;
      let other = 0;

      for (const b of allBookings) {
        const { visualKind } = getDisplayStatusInfo(b);
        if (visualKind === 'pending') pending++;
        else if (visualKind === 'awaiting') awaitingConfirmation++;
        else if (visualKind === 'confirmed') confirmed++;
        else if (visualKind === 'rejected') rejected++;
        else other++;
      }

      return {
        total:
          bookingsData?.total && bookingsData.total >= allBookings.length
            ? bookingsData.total
            : allBookings.length,
        pending,
        awaitingConfirmation,
        confirmed,
        rejected,
        other,
      };
    }

    return {
      total: bookingsData?.total ?? 0,
      pending: bookingsData?.counts.pending ?? 0,
      awaitingConfirmation: bookingsData?.counts.awaitingConfirmation ?? 0,
      confirmed: bookingsData?.counts.confirmed ?? 0,
      rejected: bookingsData?.counts.rejected ?? 0,
      other: bookingsData?.counts.other ?? 0,
    };
  }, [allBookings, bookingsData]);

  const filteredAndSortedBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allBookings.filter((b) => {
      if (statusFilter !== 'all' && getDisplayStatusInfo(b).filterBucket !== statusFilter) {
        return false;
      }
      if (typeFilter !== 'all' && b.bookingType !== typeFilter) return false;
      if (dateFrom || dateTo) {
        const dateKey = normalizeDateKey(b.date);
        if (!dateKey) return false;
        if (dateFrom && dateKey < dateFrom) return false;
        if (dateTo && dateKey > dateTo) return false;
      }
      if (q) {
        const hay = `${b.bookingId} ${b.customerName} ${b.email} ${b.phone} ${b.motorcycle} ${b.bookingType} ${b.status} ${b.approvalStatus}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'date-asc':
          return (a.date || '').localeCompare(b.date || '');
        case 'id-asc':
          return a.bookingId.localeCompare(b.bookingId);
        case 'customer-asc':
          return a.customerName.localeCompare(b.customerName);
        case 'motorcycle-asc':
          return a.motorcycle.localeCompare(b.motorcycle);
        case 'status-asc':
          return a.status.localeCompare(b.status);
        case 'date-desc':
        default: {
          const dateCmp = (b.date || '').localeCompare(a.date || '');
          if (dateCmp !== 0) return dateCmp;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        }
      }
    });
    return sorted;
  }, [allBookings, searchQuery, statusFilter, typeFilter, dateFrom, dateTo, sortBy]);

  const toggleSortColumn = (ascKey: SortKey, descKey?: SortKey) => {
    if (descKey && sortBy === descKey) {
      setSortBy(ascKey);
    } else if (descKey && sortBy === ascKey) {
      setSortBy(descKey);
    } else {
      setSortBy(descKey || ascKey);
    }
  };

  // Loading initial server status
  if (checkingInit) {
    return (
      <div className="min-h-[420px] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <Loader2 className="w-5 h-5 text-red-500 animate-spin" />
          Checking Admin Dashboard security status...
        </div>
      </div>
    );
  }

  // Locked screen when required server environment secrets are missing
  if (!configured) {
    return (
      <div className="max-w-xl mx-auto py-10 space-y-6">
        <div className="p-7 rounded-xl bg-[#141418] border border-zinc-800 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-red-600/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <h1 className="font-display text-xl font-semibold text-white">
                Admin Dashboard Locked
              </h1>
              <p className="text-sm text-zinc-400 mt-1 leading-relaxed">
                Admin routes remain strictly inaccessible until all required server environment
                secrets are configured.
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[#0c0c0f] border border-zinc-800 p-4 space-y-2.5">
            <p className="text-xs font-medium text-zinc-300">Missing Server Secrets</p>
            <ul className="space-y-1.5">
              {(missingKeys.length > 0
                ? missingKeys
                : [
                    'ADMIN_PASSWORD',
                    'N8N_ADMIN_KEY',
                    'N8N_ADMIN_BOOKINGS_URL',
                    'N8N_ADMIN_DECISION_URL',
                  ]
              ).map((key) => (
                <li key={key} className="font-mono text-xs text-red-300 flex items-center gap-2">
                  <X className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  {key}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-4 pt-1">
            <p className="text-xs text-zinc-500">
              Add these secrets in your deployment Settings &rarr; Secrets panel, then re-check.
            </p>
            <button
              type="button"
              onClick={() => void initializeAdmin()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-check
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Password-protected login screen
  if (!authenticated) {
    return (
      <div className="max-w-md mx-auto py-12">
        <div className="p-7 rounded-xl bg-[#141418] border border-zinc-800 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-lg bg-red-600/15 border border-red-500/30 flex items-center justify-center mb-3">
              <Lock className="w-5 h-5 text-red-400" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-white">Admin Sign In</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Protected area for MotoHub AI staff. Enter the server-verified admin password to
              access live bookings and the Approval Center.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Admin Password
              </label>
              <div className="relative">
                <input
                  id="admin-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full h-11 pl-3.5 pr-10 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-lg bg-red-950/40 border border-red-800/60 flex items-start gap-2 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy || !password}
              className="w-full h-11 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              {loginBusy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Sign In to Admin Dashboard
                </>
              )}
            </button>
          </form>

          <p className="text-[11px] text-zinc-500 leading-relaxed border-t border-zinc-800 pt-4">
            Protected by server-side password verification, rate limiting, expiring HttpOnly
            sessions, and CSRF checks. Credentials are never stored in browser storage.
          </p>
        </div>
      </div>
    );
  }

  // Authenticated Live Admin Dashboard
  const showKpiPlaceholder = loadingBookings && !bookingsData;
  const hasDateFilter = Boolean(dateFrom || dateTo);
  const todayKey = getRelativeDateKey(0);
  const next7EndKey = getRelativeDateKey(7);
  const isTodayActive = dateFrom === todayKey && dateTo === todayKey;
  const isNext7Active = dateFrom === todayKey && dateTo === next7EndKey;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Admin Dashboard
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Live showroom bookings and Approval Center
            {lastRefreshedAt ? ` · Updated ${lastRefreshedAt}` : ''}
            {expiresAt ? ` · Session expires ${formatExpiryTime(expiresAt)}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadBookings()}
            disabled={loadingBookings || decisionBusy}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 border border-zinc-700/80 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingBookings ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={logoutBusy}
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#16161a] hover:bg-red-950/50 disabled:opacity-50 text-zinc-300 hover:text-red-200 border border-zinc-800 hover:border-red-800/60 text-xs font-medium transition-colors whitespace-nowrap"
          >
            {logoutBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            {logoutBusy ? 'Signing out...' : 'Logout'}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {decisionFeedback && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 text-sm ${
            decisionFeedback.kind === 'success'
              ? 'bg-emerald-950/35 border-emerald-700/50 text-emerald-200'
              : 'bg-red-950/40 border-red-800/60 text-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {decisionFeedback.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span className="text-xs leading-relaxed">{decisionFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setDecisionFeedback(null)}
            aria-label="Dismiss notice"
            className="p-1 text-zinc-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Load Error Banner */}
      {bookingsError && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/60 flex items-start gap-3 text-xs text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-red-100">Unable to fetch live bookings</p>
            <p className="mt-0.5 leading-relaxed">{bookingsError}</p>
          </div>
        </div>
      )}

      {/* 5-Column Live KPI Row */}
      <section
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4"
        aria-label="Booking summary counts"
      >
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`p-5 rounded-xl bg-[#141418] border text-left transition-colors ${
            statusFilter === 'all'
              ? 'border-zinc-500'
              : 'border-zinc-800/90 hover:border-zinc-700'
          }`}
        >
          <p className="text-xs text-zinc-400">Total Bookings</p>
          <p className="font-display text-3xl font-semibold text-white mt-1.5 tabular-nums">
            {showKpiPlaceholder ? '—' : analyticsSummary.total}
          </p>
          <p className="text-xs text-zinc-500 mt-1">All live records</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('pending')}
          className={`p-5 rounded-xl bg-[#141418] border text-left transition-colors ${
            statusFilter === 'pending'
              ? 'border-amber-500/70'
              : 'border-zinc-800/90 hover:border-zinc-700'
          }`}
        >
          <p className="text-xs text-zinc-400">Pending Approvals</p>
          <p className="font-display text-3xl font-semibold text-amber-400 mt-1.5 tabular-nums">
            {showKpiPlaceholder ? '—' : analyticsSummary.pending}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Needs decision</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('awaiting')}
          className={`p-5 rounded-xl bg-[#141418] border text-left transition-colors ${
            statusFilter === 'awaiting'
              ? 'border-sky-500/70'
              : 'border-zinc-800/90 hover:border-zinc-700'
          }`}
        >
          <p className="text-xs text-zinc-400">Awaiting Confirmation</p>
          <p className="font-display text-3xl font-semibold text-sky-400 mt-1.5 tabular-nums">
            {showKpiPlaceholder ? '—' : analyticsSummary.awaitingConfirmation}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Approved, syncing</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('confirmed')}
          className={`p-5 rounded-xl bg-[#141418] border text-left transition-colors ${
            statusFilter === 'confirmed'
              ? 'border-emerald-500/70'
              : 'border-zinc-800/90 hover:border-zinc-700'
          }`}
        >
          <p className="text-xs text-zinc-400">Confirmed Bookings</p>
          <p className="font-display text-3xl font-semibold text-emerald-400 mt-1.5 tabular-nums">
            {showKpiPlaceholder ? '—' : analyticsSummary.confirmed}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Fully confirmed</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('rejected')}
          className={`p-5 rounded-xl bg-[#141418] border text-left transition-colors col-span-2 sm:col-span-1 ${
            statusFilter === 'rejected'
              ? 'border-red-500/70'
              : 'border-zinc-800/90 hover:border-zinc-700'
          }`}
        >
          <p className="text-xs text-zinc-400">Rejected Bookings</p>
          <p className="font-display text-3xl font-semibold text-red-400 mt-1.5 tabular-nums">
            {showKpiPlaceholder ? '—' : analyticsSummary.rejected}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Declined requests</p>
        </button>
      </section>

      {/* Live Business Analytics & Upcoming Appointments */}
      {bookingsError && !bookingsData ? (
        <section className="p-8 rounded-xl bg-[#141418] border border-zinc-800 text-center space-y-3">
          <AlertCircle className="w-6 h-6 text-red-400 mx-auto" />
          <div>
            <h2 className="text-sm font-semibold text-white">Analytics Unavailable</h2>
            <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
              Could not connect to the live bookings API to compute charts and upcoming
              appointments. Verify connectivity and retry.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadBookings()}
            disabled={loadingBookings}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingBookings ? 'animate-spin' : ''}`} />
            Retry Connection
          </button>
        </section>
      ) : (
        <AdminAnalyticsSection
          bookings={allBookings}
          summary={analyticsSummary}
          loading={loadingBookings}
          hasLoadedOnce={Boolean(bookingsData)}
          renderStatusBadge={(booking) => <StatusBadge booking={booking} />}
        />
      )}

      {/* Workflow Note */}
      <div className="px-4 py-3 rounded-lg bg-[#121216] border border-zinc-800 text-xs text-zinc-400">
        Approval workflow notice: submitting <strong className="text-zinc-200">Approve</strong> does
        not confirm the Google Calendar appointment until the existing n8n workflow finishes
        processing.
      </div>

      {/* Approval Center */}
      <section className="rounded-xl bg-[#141418] border border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Approval Center</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Pending Test Ride requests where both Status and Approval Status are Pending
            </p>
          </div>
          <span className="font-mono text-xs text-amber-300 tabular-nums whitespace-nowrap">
            {pendingEligibleBookings.length} eligible
          </span>
        </div>

        {loadingBookings && !bookingsData ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
            Loading pending approvals...
          </div>
        ) : pendingEligibleBookings.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-400">
            No pending Test Ride bookings currently require approval.
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {pendingEligibleBookings.map((booking) => (
              <div
                key={booking.bookingId}
                className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-zinc-900/45 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-mono text-xs text-zinc-300 tabular-nums">
                      {booking.bookingId}
                    </span>
                    <StatusBadge booking={booking} />
                    {booking.approvalStatus && (
                      <span className="text-[11px] text-zinc-400">
                        Approval: {booking.approvalStatus}
                      </span>
                    )}
                    <span className="text-xs text-zinc-500">{booking.bookingType}</span>
                  </div>
                  <div className="text-sm font-medium text-white">
                    {booking.customerName}{' '}
                    <span className="text-zinc-500 font-normal">·</span>{' '}
                    <span className="text-zinc-200">{booking.motorcycle}</span>
                  </div>
                  <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    {(booking.date || booking.time) && (
                      <span className="font-mono tabular-nums">
                        {booking.date || 'No date'}
                        {booking.time ? ` · ${booking.time}` : ''}
                      </span>
                    )}
                    {booking.email && <span>{booking.email}</span>}
                    {booking.phone && <span className="font-mono">{booking.phone}</span>}
                  </div>
                  {booking.notes && (
                    <p className="text-xs text-zinc-500 pt-0.5 max-w-2xl">Note: {booking.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => setPendingDecision({ booking, action: 'approve' })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => setPendingDecision({ booking, action: 'reject' })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Live Bookings Table */}
      <section className="rounded-xl bg-[#141418] border border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-800 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search booking ID, name, email, phone, or bike..."
                aria-label="Search live bookings"
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0c0c0f] border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {availableTypes.length > 0 && (
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="Filter by booking type"
                  className="h-9 px-2.5 rounded-lg bg-[#0c0c0f] border border-zinc-800 text-xs text-zinc-200 focus:border-red-500 focus:outline-none"
                >
                  <option value="all">All Types</option>
                  {availableTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort bookings"
                className="h-9 px-2.5 rounded-lg bg-[#0c0c0f] border border-zinc-800 text-xs text-zinc-200 focus:border-red-500 focus:outline-none"
              >
                <option value="date-desc">Sort: Date (Newest)</option>
                <option value="date-asc">Sort: Date (Oldest)</option>
                <option value="id-asc">Sort: Booking ID</option>
                <option value="customer-asc">Sort: Customer A–Z</option>
                <option value="motorcycle-asc">Sort: Motorcycle A–Z</option>
                <option value="status-asc">Sort: Status</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div
              className="flex items-center gap-1 p-1 rounded-lg bg-[#0c0c0f] border border-zinc-800 overflow-x-auto w-fit max-w-full"
              role="group"
              aria-label="Filter bookings by status"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'awaiting', label: 'Awaiting Confirmation' },
                  { id: 'confirmed', label: 'Confirmed' },
                  { id: 'rejected', label: 'Rejected' },
                  { id: 'other', label: 'Other' },
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <label htmlFor="admin-date-from" className="text-[11px] whitespace-nowrap">
                  From
                </label>
                <input
                  id="admin-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-8 px-2 rounded-lg bg-[#0c0c0f] border border-zinc-800 text-xs text-zinc-200 focus:border-red-500 focus:outline-none [color-scheme:dark]"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <label htmlFor="admin-date-to" className="text-[11px] whitespace-nowrap">
                  To
                </label>
                <input
                  id="admin-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-8 px-2 rounded-lg bg-[#0c0c0f] border border-zinc-800 text-xs text-zinc-200 focus:border-red-500 focus:outline-none [color-scheme:dark]"
                />
              </div>
              <div
                className="flex items-center gap-1"
                role="group"
                aria-label="Quick date range filters"
              >
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    !hasDateFilter
                      ? 'bg-zinc-800 text-white border-zinc-600'
                      : 'bg-[#0c0c0f] text-zinc-400 border-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  All Dates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom(todayKey);
                    setDateTo(todayKey);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    isTodayActive
                      ? 'bg-red-600 text-white border-red-500'
                      : 'bg-[#0c0c0f] text-zinc-400 border-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom(todayKey);
                    setDateTo(next7EndKey);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    isNext7Active
                      ? 'bg-red-600 text-white border-red-500'
                      : 'bg-[#0c0c0f] text-zinc-400 border-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  Next 7 Days
                </button>
                {hasDateFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom('');
                      setDateTo('');
                    }}
                    className="px-2 py-1.5 rounded-md text-[11px] text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[920px]">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#101014] text-zinc-400">
                <th className="py-3 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('id-asc')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Booking ID
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('customer-asc')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Customer
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('motorcycle-asc')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Motorcycle
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('date-asc', 'date-desc')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Scheduled Slot
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('status-asc')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Status
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {loadingBookings && !bookingsData ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-400">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
                      Loading live bookings...
                    </span>
                  </td>
                </tr>
              ) : filteredAndSortedBookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-400">
                    {allBookings.length === 0
                      ? 'No live bookings were returned by the backend.'
                      : 'No bookings match your current search or filter.'}
                  </td>
                </tr>
              ) : (
                filteredAndSortedBookings.map((booking) => (
                  <tr key={booking.bookingId || `${booking.email}-${booking.date}`} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3 px-4 font-mono text-zinc-200 tabular-nums whitespace-nowrap">
                      {booking.bookingId || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-zinc-100 font-medium">{booking.customerName}</div>
                      <div className="text-[11px] text-zinc-500">
                        {booking.email}
                        {booking.phone ? ` · ${booking.phone}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-zinc-200 font-medium whitespace-nowrap">
                      {booking.motorcycle}
                    </td>
                    <td className="py-3 px-4 text-zinc-300 whitespace-nowrap">
                      {booking.bookingType}
                    </td>
                    <td className="py-3 px-4 font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                      <div>
                        {booking.date || '—'}
                        {booking.time ? ` · ${booking.time}` : ''}
                      </div>
                      {booking.calendarStatus && (
                        <div className="text-[10px] font-sans text-zinc-500 mt-0.5">
                          Calendar: {booking.calendarStatus}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="space-y-1">
                        <StatusBadge booking={booking} />
                        {booking.approvalStatus && (
                          <div className="text-[10px] text-zinc-500 whitespace-nowrap">
                            Approval: {booking.approvalStatus}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEligibleTestRideBooking(booking) ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={decisionBusy}
                            onClick={() => setPendingDecision({ booking, action: 'approve' })}
                            className="px-2.5 py-1.5 rounded-md bg-emerald-700/90 hover:bg-emerald-600 disabled:opacity-50 text-white text-[11px] font-medium transition-colors"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={decisionBusy}
                            onClick={() => setPendingDecision({ booking, action: 'reject' })}
                            className="px-2.5 py-1.5 rounded-md bg-red-600/90 hover:bg-red-700 disabled:opacity-50 text-white text-[11px] font-medium transition-colors"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-zinc-500">
                          {booking.approvalStatus.trim().toLowerCase() === 'approved' &&
                          booking.status.trim().toLowerCase() !== 'confirmed'
                            ? 'Awaiting Confirmation'
                            : 'No action'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Decision Confirmation Modal */}
      {pendingDecision && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="decision-modal-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[#141418] border border-zinc-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h2
                id="decision-modal-title"
                className="font-display text-lg font-semibold text-white"
              >
                {pendingDecision.action === 'approve'
                  ? 'Confirm Booking Approval'
                  : 'Confirm Booking Rejection'}
              </h2>
              <button
                type="button"
                disabled={decisionBusy}
                onClick={() => setPendingDecision(null)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <dl className="divide-y divide-zinc-800/80 text-xs border border-zinc-800 rounded-lg bg-[#0e0e12]">
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Booking ID</dt>
                  <dd className="font-mono text-zinc-100 font-medium">
                    {pendingDecision.booking.bookingId}
                  </dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Customer</dt>
                  <dd className="text-zinc-100 text-right">
                    {pendingDecision.booking.customerName}
                  </dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Motorcycle</dt>
                  <dd className="text-zinc-100 text-right">{pendingDecision.booking.motorcycle}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Slot</dt>
                  <dd className="font-mono text-zinc-100 text-right">
                    {pendingDecision.booking.date || '—'}
                    {pendingDecision.booking.time ? ` · ${pendingDecision.booking.time}` : ''}
                  </dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Action</dt>
                  <dd
                    className={`font-semibold uppercase tracking-wide ${
                      pendingDecision.action === 'approve' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {pendingDecision.action}
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-zinc-400 leading-relaxed">
                {pendingDecision.action === 'approve'
                  ? 'This sends an approval decision to the n8n workflow. The calendar appointment is not confirmed until the existing workflow completes.'
                  : 'This sends a rejection decision to the n8n workflow for this booking. Please confirm you want to proceed.'}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={decisionBusy}
                  onClick={() => setPendingDecision(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={decisionBusy}
                  onClick={() => void handleConfirmDecision()}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-white disabled:opacity-50 transition-colors ${
                    pendingDecision.action === 'approve'
                      ? 'bg-emerald-700 hover:bg-emerald-600'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {decisionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {decisionBusy
                    ? 'Submitting...'
                    : pendingDecision.action === 'approve'
                      ? 'Confirm Approval'
                      : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
