import { useMemo } from 'react';
import { CalendarClock, Loader2 } from 'lucide-react';
import type { AdminBooking } from '../types/motohub';

export interface LiveAnalyticsSummary {
  total: number;
  pending: number;
  awaitingConfirmation: number;
  confirmed: number;
  rejected: number;
  other: number;
}

interface AdminAnalyticsSectionProps {
  bookings: AdminBooking[];
  summary: LiveAnalyticsSummary;
  loading: boolean;
  hasLoadedOnce: boolean;
  renderStatusBadge: (booking: AdminBooking) => React.ReactNode;
}

function isTestRideCategory(bookingType: string): boolean {
  const n = bookingType.trim().toLowerCase();
  return (
    n === 'test ride' ||
    n.startsWith('test ride ') ||
    n.startsWith('test ride(') ||
    n === 'test_ride' ||
    n === 'test-ride'
  );
}

function parseLocalDateKey(rawDate: string): string | null {
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  // Match YYYY-MM-DD directly to avoid timezone drift
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isExcludedFromUpcoming(booking: AdminBooking): boolean {
  const s = booking.status.trim().toLowerCase();
  const a = (booking.approvalStatus || '').trim().toLowerCase();
  return (
    a === 'rejected' ||
    s.includes('reject') ||
    s.includes('declin') ||
    s.includes('cancel') ||
    s.includes('complete')
  );
}

function parseTimeSortValue(rawTime: string): string {
  const t = rawTime.trim();
  if (!t) return '99:99';
  const ampm = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(t);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = ampm[2];
    const period = ampm[3].toUpperCase();
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${minute}`;
  }
  const h24 = /^(\d{1,2}):(\d{2})/.exec(t);
  if (h24) {
    return `${String(Number(h24[1])).padStart(2, '0')}:${h24[2]}`;
  }
  return t.toLowerCase();
}

export function AdminAnalyticsSection({
  bookings,
  summary,
  loading,
  hasLoadedOnce,
  renderStatusBadge,
}: AdminAnalyticsSectionProps) {
  const statusSegments = useMemo(() => {
    const base = [
      { key: 'pending', label: 'Pending Approvals', count: summary.pending, color: '#f59e0b' },
      {
        key: 'awaiting',
        label: 'Awaiting Confirmation',
        count: summary.awaitingConfirmation,
        color: '#38bdf8',
      },
      { key: 'confirmed', label: 'Confirmed', count: summary.confirmed, color: '#10b981' },
      { key: 'rejected', label: 'Rejected', count: summary.rejected, color: '#dc2626' },
    ];
    if (summary.other > 0) {
      base.push({ key: 'other', label: 'Other', count: summary.other, color: '#71717a' });
    }
    const denom = base.reduce((acc, s) => acc + s.count, 0);
    return { items: base, denom };
  }, [summary]);

  const topMotorcycles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of bookings) {
      const name = b.motorcycle?.trim() || 'Unspecified';
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 6);
  }, [bookings]);

  const typeComparison = useMemo(() => {
    let testRides = 0;
    let motorcycleBookings = 0;
    let other = 0;

    for (const b of bookings) {
      const raw = (b.bookingType || '').trim();
      if (isTestRideCategory(raw)) {
        testRides++;
      } else if (raw && raw.toLowerCase() !== 'unknown') {
        motorcycleBookings++;
      } else {
        other++;
      }
    }

    const total = testRides + motorcycleBookings + other;
    return {
      testRides,
      motorcycleBookings,
      other,
      total,
      testRidePct: total > 0 ? Math.round((testRides / total) * 100) : 0,
      bookingPct: total > 0 ? Math.round((motorcycleBookings / total) * 100) : 0,
      otherPct: total > 0 ? Math.round((other / total) * 100) : 0,
    };
  }, [bookings]);

  const upcomingAppointments = useMemo(() => {
    const todayKey = getTodayDateKey();
    return bookings
      .filter((b) => {
        if (isExcludedFromUpcoming(b)) return false;
        const dateKey = parseLocalDateKey(b.date);
        return dateKey !== null && dateKey >= todayKey;
      })
      .map((booking) => ({
        booking,
        dateKey: parseLocalDateKey(booking.date) || '',
        timeSort: parseTimeSortValue(booking.time),
      }))
      .sort((a, b) => {
        const d = a.dateKey.localeCompare(b.dateKey);
        if (d !== 0) return d;
        return a.timeSort.localeCompare(b.timeSort);
      })
      .slice(0, 6);
  }, [bookings]);

  // SVG donut math
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  if (loading && !hasLoadedOnce) {
    return (
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5" aria-label="Loading live analytics">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="h-[248px] rounded-xl bg-[#141418] border border-zinc-800 flex items-center justify-center text-xs text-zinc-500 gap-2"
          >
            <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
            Loading live analytics...
          </div>
        ))}
      </section>
    );
  }

  const maxBikeCount = topMotorcycles[0]?.count || 1;

  return (
    <div className="space-y-6">
      {/* 3-Column Live Charts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5" aria-label="Live booking analytics">
        {/* 1. Booking Status Distribution */}
        <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Booking Status Distribution</h2>
            <span className="text-[11px] text-zinc-500">Live API</span>
          </div>

          {statusSegments.denom === 0 ? (
            <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-zinc-500 text-center">
              No live bookings available to plot status distribution.
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5">
              <div className="relative w-[132px] h-[132px] shrink-0">
                <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#202026"
                    strokeWidth="14"
                  />
                  {statusSegments.items.map((seg) => {
                    if (seg.count <= 0) return null;
                    const dashLength = (seg.count / statusSegments.denom) * circumference;
                    const offset = runningOffset;
                    runningOffset += dashLength;
                    return (
                      <circle
                        key={seg.key}
                        cx="66"
                        cy="66"
                        r={radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="14"
                        strokeDasharray={`${dashLength} ${circumference - dashLength}`}
                        strokeDashoffset={-offset}
                        className="transition-all duration-300"
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-display text-2xl font-semibold text-white tabular-nums leading-none">
                    {summary.total}
                  </span>
                  <span className="text-[10px] text-zinc-400 mt-1">Total</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {statusSegments.items.map((seg) => {
                  const pct =
                    statusSegments.denom > 0
                      ? Math.round((seg.count / statusSegments.denom) * 100)
                      : 0;
                  return (
                    <div key={seg.key} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 text-zinc-300 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="truncate">{seg.label}</span>
                      </span>
                      <span className="font-mono text-zinc-200 tabular-nums shrink-0">
                        {seg.count}{' '}
                        <span className="text-zinc-500">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 2. Most Requested Motorcycles */}
        <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Most Requested Motorcycles</h2>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {topMotorcycles.length} models
            </span>
          </div>

          {topMotorcycles.length === 0 ? (
            <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-zinc-500 text-center">
              No motorcycle demand records found yet.
            </div>
          ) : (
            <div className="space-y-3 my-auto">
              {topMotorcycles.map((item) => {
                const widthPct = Math.max(4, Math.round((item.count / maxBikeCount) * 100));
                const sharePct =
                  bookings.length > 0 ? Math.round((item.count / bookings.length) * 100) : 0;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-200 truncate font-medium">{item.name}</span>
                      <span className="font-mono text-zinc-400 tabular-nums shrink-0">
                        {item.count} ({sharePct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-red-600 transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Test Rides vs. Motorcycle Bookings */}
        <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Test Rides vs. Bookings</h2>
            <span className="text-[11px] text-zinc-500">Live API</span>
          </div>

          {typeComparison.total === 0 ? (
            <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-zinc-500 text-center">
              No booking type data available yet.
            </div>
          ) : (
            <div className="space-y-5 my-auto">
              <div className="space-y-2">
                <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-zinc-900">
                  {typeComparison.testRides > 0 && (
                    <div
                      className="h-full bg-red-600 transition-all duration-300"
                      style={{ width: `${typeComparison.testRidePct}%` }}
                      title={`Test Rides: ${typeComparison.testRides}`}
                    />
                  )}
                  {typeComparison.motorcycleBookings > 0 && (
                    <div
                      className="h-full bg-zinc-300 transition-all duration-300"
                      style={{ width: `${typeComparison.bookingPct}%` }}
                      title={`Motorcycle Bookings: ${typeComparison.motorcycleBookings}`}
                    />
                  )}
                  {typeComparison.other > 0 && (
                    <div
                      className="h-full bg-zinc-600 transition-all duration-300"
                      style={{ width: `${typeComparison.otherPct}%` }}
                      title={`Other: ${typeComparison.other}`}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono tabular-nums">
                  <span>{typeComparison.testRidePct}% Test Rides</span>
                  <span>{typeComparison.bookingPct}% Bookings</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[#0d0d11] border border-zinc-800/90">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="w-2 h-2 rounded-xs bg-red-600" />
                    Test Rides
                  </div>
                  <div className="font-display text-2xl font-semibold text-white mt-1 tabular-nums">
                    {typeComparison.testRides}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#0d0d11] border border-zinc-800/90">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="w-2 h-2 rounded-xs bg-zinc-300" />
                    Motorcycle Bookings
                  </div>
                  <div className="font-display text-2xl font-semibold text-white mt-1 tabular-nums">
                    {typeComparison.motorcycleBookings}
                  </div>
                </div>
              </div>

              {typeComparison.other > 0 && (
                <div className="text-[11px] text-zinc-500 flex items-center justify-between">
                  <span>Other request categories</span>
                  <span className="font-mono tabular-nums">{typeComparison.other}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Upcoming Appointments */}
      <section className="rounded-xl bg-[#141418] border border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarClock className="w-4 h-4 text-red-400 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Upcoming Appointments
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Active bookings scheduled for today or later (excludes rejected, cancelled, and
                completed)
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-zinc-300 tabular-nums shrink-0">
            {upcomingAppointments.length} shown
          </span>
        </div>

        {upcomingAppointments.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-400">
            No upcoming active appointments found in the live bookings dataset.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-zinc-800/60">
            {upcomingAppointments.map(({ booking }) => (
              <div
                key={booking.bookingId || `${booking.customerName}-${booking.date}-${booking.time}`}
                className="p-4 bg-[#141418] flex flex-col justify-between gap-3 hover:bg-[#19191f] transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums truncate">
                      {booking.bookingId || '—'}
                    </span>
                    <span className="text-[11px] text-zinc-500 whitespace-nowrap">
                      {booking.bookingType}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-white truncate">
                    {booking.customerName}
                  </div>
                  <div className="text-xs text-zinc-300 truncate">{booking.motorcycle}</div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/70">
                  <span className="font-mono text-[11px] text-zinc-300 tabular-nums">
                    {booking.date}
                    {booking.time ? ` · ${booking.time}` : ''}
                  </span>
                  {renderStatusBadge(booking)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
