import { ApiError } from './api';
import type {
  AdminBookingsResponse,
  AdminDecisionAction,
  AdminDecisionResponse,
  AdminSessionResponse,
  AdminStatusResponse,
} from '../types/motohub';

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function fetchAdminStatus(): Promise<AdminStatusResponse> {
  const res = await fetch('/api/admin/status', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data) {
    throw new ApiError('Unable to check Admin Dashboard configuration.', res.status);
  }
  return {
    configured: Boolean(data.configured),
    missingKeys: Array.isArray(data.missingKeys)
      ? data.missingKeys.filter((k): k is string => typeof k === 'string')
      : [],
  };
}

export async function fetchAdminSession(): Promise<AdminSessionResponse> {
  const res = await fetch('/api/admin/session', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonSafe(res);
  if (res.status === 503) {
    throw new ApiError(
      (typeof data?.error === 'string' && data.error) || 'Admin Dashboard is not configured.',
      503,
      'ADMIN_NOT_CONFIGURED',
    );
  }
  if (!res.ok || !data) {
    return { authenticated: false };
  }
  return {
    authenticated: Boolean(data.authenticated),
    csrfToken: typeof data.csrfToken === 'string' ? data.csrfToken : undefined,
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
  };
}

export async function loginAdmin(password: string): Promise<AdminSessionResponse> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'MotoHubAdmin',
    },
    body: JSON.stringify({ password }),
  });

  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.authenticated) {
    throw new ApiError(
      (typeof data?.error === 'string' && data.error) || 'Sign-in failed. Please try again.',
      res.status,
      typeof data?.code === 'string' ? data.code : undefined,
    );
  }

  return {
    authenticated: true,
    csrfToken: typeof data.csrfToken === 'string' ? data.csrfToken : undefined,
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
  };
}

export async function logoutAdmin(csrfToken: string): Promise<void> {
  const res = await fetch('/api/admin/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
  });
  if (!res.ok && res.status !== 401) {
    const data = await parseJsonSafe(res);
    throw new ApiError(
      (typeof data?.error === 'string' && data.error) || 'Unable to log out cleanly.',
      res.status,
    );
  }
}

export async function fetchAdminBookings(): Promise<AdminBookingsResponse> {
  const res = await fetch('/api/admin/bookings', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  const data = await parseJsonSafe(res);
  if (!res.ok || !data || data.success !== true) {
    throw new ApiError(
      (typeof data?.error === 'string' && data.error) ||
        'Unable to load live bookings from the backend.',
      res.status,
      typeof data?.code === 'string' ? data.code : undefined,
    );
  }

  return data as unknown as AdminBookingsResponse;
}

export async function submitAdminDecision(
  bookingId: string,
  action: AdminDecisionAction,
  csrfToken: string,
): Promise<AdminDecisionResponse> {
  const res = await fetch('/api/admin/decision', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ bookingId, action }),
  });

  const data = await parseJsonSafe(res);
  if (!res.ok || !data || data.success !== true) {
    throw new ApiError(
      (typeof data?.error === 'string' && data.error) ||
        'The backend did not confirm this booking decision.',
      res.status,
      typeof data?.code === 'string' ? data.code : undefined,
    );
  }

  return data as unknown as AdminDecisionResponse;
}
