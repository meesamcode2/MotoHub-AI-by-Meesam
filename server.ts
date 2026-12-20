import 'dotenv/config';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_CHAT_INPUT_LENGTH = 4000;
const MAX_SESSION_ID_LENGTH = 128;
const REQUEST_TIMEOUT_MS = 45000;

// Admin security configuration
const ADMIN_COOKIE_NAME = 'motohub_admin_sid';
const ADMIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ATTEMPTS = 5;
const ADMIN_KEY_HEADER = 'X-MotoHub-Admin-Key';

interface AdminSessionRecord {
  tokenHash: string;
  csrfToken: string;
  createdAt: number;
  expiresAt: number;
}

interface RateLimitEntry {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number;
}

// In-flight deduplication maps
const inFlightChatRequests = new Map<string, number>();
const inFlightDecisionRequests = new Map<string, number>();

// Server-side opaque admin session store (indexed by SHA-256 hash of raw cookie token)
const adminSessions = new Map<string, AdminSessionRecord>();

// Server-side login rate limit store keyed by client IP
const loginAttempts = new Map<string, RateLimitEntry>();

// Periodic cleanup of expired sessions & rate limit buckets
setInterval(() => {
  const now = Date.now();
  for (const [hash, session] of adminSessions.entries()) {
    if (session.expiresAt <= now) {
      adminSessions.delete(hash);
    }
  }
  for (const [ip, entry] of loginAttempts.entries()) {
    if (now - entry.firstAttemptAt > LOGIN_WINDOW_MS && entry.lockedUntil <= now) {
      loginAttempts.delete(ip);
    }
  }
}, 5 * 60 * 1000).unref();

function isValidWebhookUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    // Block cloud metadata link-local endpoints
    if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function constantTimePasswordMatches(submitted: string, expected: string): boolean {
  const submittedHash = crypto.createHash('sha256').update(submitted, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(submittedHash, expectedHash);
}

function constantTimeTokenMatches(submitted: string, expected: string): boolean {
  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getMissingAdminSecrets(): string[] {
  const missing: string[] = [];
  if (!process.env.ADMIN_PASSWORD?.trim()) missing.push('ADMIN_PASSWORD');
  if (!process.env.N8N_ADMIN_KEY?.trim()) missing.push('N8N_ADMIN_KEY');

  const bookingsUrl = process.env.N8N_ADMIN_BOOKINGS_URL?.trim() || '';
  if (!bookingsUrl || !isValidWebhookUrl(bookingsUrl)) {
    missing.push('N8N_ADMIN_BOOKINGS_URL');
  }

  const decisionUrl = process.env.N8N_ADMIN_DECISION_URL?.trim() || '';
  if (!decisionUrl || !isValidWebhookUrl(decisionUrl)) {
    missing.push('N8N_ADMIN_DECISION_URL');
  }

  return missing;
}

function isAdminConfigured(): boolean {
  return getMissingAdminSecrets().length === 0;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return req.secure;
}

function buildAdminCookie(token: string, maxAgeSeconds: number, isHttps: boolean): string {
  const expires =
    maxAgeSeconds <= 0
      ? 'Expires=Thu, 01 Jan 1970 00:00:00 GMT'
      : `Expires=${new Date(Date.now() + maxAgeSeconds * 1000).toUTCString()}`;
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    expires,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    // Plain local HTTP fallback so cookies work during localhost smoke tests
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function verifySameOriginIfPresent(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    return true;
  }
  let originHost: string;
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const forwardedHost = req.headers['x-forwarded-host'];
  const expectedHost = (
    (typeof forwardedHost === 'string' && forwardedHost.split(',')[0].trim()) ||
    req.headers.host ||
    ''
  ).toLowerCase();

  if (!expectedHost) return false;
  return originHost === expectedHost;
}

function getAuthenticatedAdminSession(req: Request): AdminSessionRecord | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[ADMIN_COOKIE_NAME];
  if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
    return null;
  }
  const tokenHash = sha256Hex(rawToken);
  const session = adminSessions.get(tokenHash);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(tokenHash);
    return null;
  }
  return session;
}

function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 128);
}

function requireAdminConfigured(_req: Request, res: Response, next: NextFunction): void {
  const missing = getMissingAdminSecrets();
  if (missing.length > 0) {
    res.status(503).json({
      error: 'Admin Dashboard is locked because required server environment secrets are missing.',
      code: 'ADMIN_NOT_CONFIGURED',
      missingKeys: missing,
    });
    return;
  }
  next();
}

function requireAdminSession(req: Request, res: Response, next: NextFunction): void {
  const session = getAuthenticatedAdminSession(req);
  if (!session) {
    res.status(401).json({
      error: 'Admin authentication is required. Please sign in.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  (req as Request & { adminSession?: AdminSessionRecord }).adminSession = session;
  next();
}

function requireAdminCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!verifySameOriginIfPresent(req)) {
    res.status(403).json({
      error: 'Cross-origin request rejected.',
      code: 'CSRF_ORIGIN_MISMATCH',
    });
    return;
  }
  const session = (req as Request & { adminSession?: AdminSessionRecord }).adminSession;
  const headerToken = req.headers['x-csrf-token'];
  if (
    !session ||
    typeof headerToken !== 'string' ||
    !constantTimeTokenMatches(headerToken.trim(), session.csrfToken)
  ) {
    res.status(403).json({
      error: 'Invalid or missing CSRF security token. Please refresh and try again.',
      code: 'CSRF_TOKEN_INVALID',
    });
    return;
  }
  next();
}

function extractOutputText(payload: unknown): string | null {
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (Array.isArray(payload) && payload.length > 0) {
    return extractOutputText(payload[0]);
  }

  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const candidateKeys = ['output', 'response', 'text', 'message', 'reply', 'answer'];
    for (const key of candidateKeys) {
      const value = record[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value;
      }
    }
    if (record.json && typeof record.json === 'object') {
      return extractOutputText(record.json);
    }
    if (record.data && typeof record.data === 'object') {
      return extractOutputText(record.data);
    }
  }

  return null;
}

interface ChatBookingMeta {
  bookingId?: string;
  bookingStatus?: string;
  bookingState?: string;
  emailSent?: boolean;
  emailStatus?: string;
  duplicate?: boolean;
  duplicateStatus?: string;
  existingBookingId?: string;
  saved?: boolean;
  available?: boolean;
  requiresConfirmation?: boolean;
}

function extractChatMeta(payload: unknown): ChatBookingMeta | undefined {
  const unwrapped = Array.isArray(payload) && payload.length > 0 ? payload[0] : payload;
  if (!unwrapped || typeof unwrapped !== 'object') return undefined;

  const root = unwrapped as Record<string, unknown>;
  const record = (root.json && typeof root.json === 'object' ? root.json : root) as Record<
    string,
    unknown
  >;
  const dataSub =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : undefined;

  const lookup = (keys: string[]): unknown => {
    for (const key of keys) {
      if (record[key] !== undefined && record[key] !== null && record[key] !== '') {
        return record[key];
      }
      if (dataSub && dataSub[key] !== undefined && dataSub[key] !== null && dataSub[key] !== '') {
        return dataSub[key];
      }
    }
    return undefined;
  };

  const meta: ChatBookingMeta = {};

  const bookingId = lookup(['bookingId', 'booking_id', 'BookingID', 'id']);
  if (typeof bookingId === 'string' || typeof bookingId === 'number') {
    const clean = String(bookingId).trim();
    if (clean) meta.bookingId = clean;
  }

  const existingBookingId = lookup([
    'existingBookingId',
    'existing_booking_id',
    'duplicateBookingId',
    'duplicate_booking_id',
  ]);
  if (typeof existingBookingId === 'string' || typeof existingBookingId === 'number') {
    const clean = String(existingBookingId).trim();
    if (clean) meta.existingBookingId = clean;
  }

  const status = lookup(['bookingStatus', 'booking_status', 'status']);
  if (typeof status === 'string' && status.trim()) {
    meta.bookingStatus = status.trim();
  }

  const bookingState = lookup(['bookingState', 'booking_state', 'state', 'outcome']);
  if (typeof bookingState === 'string' && bookingState.trim()) {
    meta.bookingState = bookingState.trim();
  }

  const emailSent = lookup(['emailSent', 'email_sent', 'acknowledgementSent', 'ackEmailSent']);
  if (typeof emailSent === 'boolean') {
    meta.emailSent = emailSent;
  }

  const emailStatus = lookup([
    'emailStatus',
    'email_status',
    'acknowledgementStatus',
    'emailDeliveryStatus',
  ]);
  if (typeof emailStatus === 'string' && emailStatus.trim()) {
    meta.emailStatus = emailStatus.trim();
  }

  const duplicateStatus = lookup(['duplicateStatus', 'duplicate_status']);
  if (typeof duplicateStatus === 'string' && duplicateStatus.trim()) {
    meta.duplicateStatus = duplicateStatus.trim();
  }

  const duplicate = lookup(['duplicate', 'isDuplicate', 'is_duplicate']);
  if (typeof duplicate === 'boolean') {
    meta.duplicate = duplicate;
  } else if (typeof record.code === 'string') {
    const normalizedCode = record.code.trim().toUpperCase();
    if (
      normalizedCode === 'DUPLICATE' ||
      normalizedCode === 'DUPLICATE_BOOKING' ||
      normalizedCode === 'DUPLICATE_FOUND' ||
      normalizedCode === 'ALREADY_EXISTS'
    ) {
      meta.duplicate = true;
    }
  }

  const saved = lookup(['saved', 'bookingSaved', 'booking_saved']);
  if (typeof saved === 'boolean') {
    meta.saved = saved;
  }

  const available = lookup(['available', 'isAvailable', 'slotAvailable', 'slot_available']);
  if (typeof available === 'boolean') {
    meta.available = available;
  }

  const requiresConfirmation = lookup([
    'requiresConfirmation',
    'requires_confirmation',
    'awaitingConfirmation',
    'awaiting_confirmation',
    'needsConfirmation',
    'needs_confirmation',
  ]);
  if (typeof requiresConfirmation === 'boolean') {
    meta.requiresConfirmation = requiresConfirmation;
  }

  return Object.keys(meta).length > 0 ? meta : undefined;
}

function isN8nChatConfigured(): boolean {
  const url = process.env.N8N_WEBHOOK_URL?.trim() || '';
  const key = process.env.N8N_WEBHOOK_KEY?.trim() || '';
  return Boolean(url && key && isValidWebhookUrl(url));
}

function toSafeString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function pickField(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null && String(record[key]).trim() !== '') {
      return record[key];
    }
  }
  return undefined;
}

function isTestRideBookingType(rawType: string): boolean {
  const normalized = rawType.trim().toLowerCase();
  return (
    normalized === 'test ride' ||
    normalized.startsWith('test ride ') ||
    normalized.startsWith('test ride(') ||
    normalized === 'test_ride' ||
    normalized === 'test-ride'
  );
}

function isEligibleTestRideDecision(booking: {
  bookingId: string;
  status: string;
  approvalStatus: string;
  bookingType: string;
}): boolean {
  const id = booking.bookingId.trim();
  const status = booking.status.trim().toLowerCase();
  const approvalStatus = booking.approvalStatus.trim().toLowerCase();
  return (
    Boolean(id) &&
    status === 'pending' &&
    approvalStatus === 'pending' &&
    isTestRideBookingType(booking.bookingType)
  );
}

function normalizeAdminBookingsPayload(rawPayload: unknown): {
  success: boolean;
  total: number;
  counts: {
    pending: number;
    awaitingConfirmation: number;
    confirmed: number;
    rejected: number;
    other: number;
  };
  bookings: Array<{
    bookingId: string;
    customerName: string;
    email: string;
    phone: string;
    motorcycle: string;
    bookingType: string;
    date: string;
    time: string;
    status: string;
    approvalStatus: string;
    createdAt: string;
    notes: string;
    calendarStatus: string;
    decisionEligible: boolean;
  }>;
} | null {
  const unwrapped = Array.isArray(rawPayload) && rawPayload.length === 1 ? rawPayload[0] : rawPayload;
  if (!unwrapped || typeof unwrapped !== 'object') return null;

  const root = unwrapped as Record<string, unknown>;
  const dataObj = (root.json && typeof root.json === 'object' ? root.json : root) as Record<
    string,
    unknown
  >;

  if (dataObj.success === false) {
    return null;
  }

  const rawBookings = Array.isArray(dataObj.bookings) ? dataObj.bookings : [];
  const bookings = rawBookings
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((rawItem) => {
      const item =
        rawItem.json && typeof rawItem.json === 'object'
          ? (rawItem.json as Record<string, unknown>)
          : rawItem;

      const bookingId = toSafeString(
        pickField(item, ['Booking_ID', 'bookingId', 'booking_id', 'Booking ID', 'BookingID', 'id']),
      );
      const status = toSafeString(
        pickField(item, ['Status', 'status', 'bookingStatus', 'booking_status', 'Booking_Status']),
      );
      const approvalStatus = toSafeString(
        pickField(item, [
          'Approval_Status',
          'approvalStatus',
          'approval_status',
          'Approval Status',
          'ApprovalStatus',
        ]),
      );
      const bookingType = toSafeString(
        pickField(item, [
          'Booking_Type',
          'bookingType',
          'booking_type',
          'Booking Type',
          'type',
          'Type',
        ]),
        'Booking',
      );

      // Strict eligibility: BOTH Status and Approval_Status must be Pending (case-insensitive, trimmed)
      // AND booking type must be Test Ride.
      const decisionEligible = isEligibleTestRideDecision({
        bookingId,
        status,
        approvalStatus,
        bookingType,
      });

      return {
        bookingId,
        customerName: toSafeString(
          pickField(item, [
            'Name',
            'Customer_Name',
            'customerName',
            'customer_name',
            'Customer Name',
            'name',
          ]),
          'Unknown',
        ),
        email: toSafeString(
          pickField(item, ['Email', 'email', 'Customer_Email', 'customerEmail', 'customer_email']),
        ),
        phone: toSafeString(
          pickField(item, ['Phone', 'phone', 'Customer_Phone', 'customerPhone', 'customer_phone']),
        ),
        motorcycle: toSafeString(
          pickField(item, [
            'Bike_Name',
            'Motorcycle',
            'motorcycle',
            'Motorcycle_Name',
            'motorcycleName',
            'bikeName',
            'bike_name',
            'bike',
            'model',
          ]),
          'Unspecified',
        ),
        bookingType,
        date: toSafeString(
          pickField(item, [
            'Date',
            'Preferred_Date',
            'date',
            'preferredDate',
            'preferred_date',
            'Preferred Date',
          ]),
        ),
        time: toSafeString(
          pickField(item, [
            'Time',
            'Preferred_Time',
            'time',
            'preferredTime',
            'preferred_time',
            'Preferred Time',
          ]),
        ),
        status,
        approvalStatus,
        createdAt: toSafeString(
          pickField(item, [
            'Created_At',
            'createdAt',
            'created_at',
            'Timestamp',
            'timestamp',
            'submittedAt',
          ]),
        ),
        notes: toSafeString(pickField(item, ['Notes', 'notes', 'message', 'comments'])),
        calendarStatus: toSafeString(
          pickField(item, ['Calendar_Status', 'calendarStatus', 'calendar_status', 'Calendar Status']),
        ),
        decisionEligible,
      };
    });

  // Compute fallback counts if upstream omitted any count field
  let computedPending = 0;
  let computedAwaitingConfirmation = 0;
  let computedConfirmed = 0;
  let computedRejected = 0;
  let computedOther = 0;

  for (const b of bookings) {
    const s = b.status.trim().toLowerCase();
    const a = b.approvalStatus.trim().toLowerCase();
    if (a === 'approved' && s !== 'confirmed') {
      computedAwaitingConfirmation++;
    } else if (a === 'rejected' || s.includes('reject') || s.includes('declin')) {
      computedRejected++;
    } else if (s === 'confirmed') {
      computedConfirmed++;
    } else if (s.includes('pending')) {
      computedPending++;
    } else {
      computedOther++;
    }
  }

  const rawCounts =
    dataObj.counts && typeof dataObj.counts === 'object'
      ? (dataObj.counts as Record<string, unknown>)
      : {};

  const readCount = (keys: string[], fallback: number): number => {
    for (const key of keys) {
      const val = rawCounts[key];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        return Math.round(val);
      }
      if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
        return Math.max(0, Math.round(Number(val)));
      }
    }
    return fallback;
  };

  const total =
    typeof dataObj.total === 'number' && Number.isFinite(dataObj.total) && dataObj.total >= 0
      ? Math.round(dataObj.total)
      : bookings.length;

  return {
    success: true,
    total,
    counts: {
      pending: readCount(['pending', 'pendingApprovals', 'pending_approvals', 'Pending'], computedPending),
      awaitingConfirmation: readCount(
        ['awaitingConfirmation', 'awaiting_confirmation', 'AwaitingConfirmation'],
        computedAwaitingConfirmation,
      ),
      confirmed: readCount(
        ['confirmed', 'approved', 'confirmedBookings', 'Confirmed', 'Approved'],
        computedConfirmed,
      ),
      rejected: readCount(['rejected', 'declined', 'rejectedBookings', 'Rejected'], computedRejected),
      other: readCount(['other', 'cancelled', 'Other'], computedOther),
    },
    bookings,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  // Lightweight public health & config status endpoint (never exposes secrets or admin details)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'motohub-ai',
      n8nConfigured: isN8nChatConfigured(),
    });
  });

  // ---------------------------------------------------------------------------
  // PUBLIC CHAT ROUTE (STRICTLY ISOLATED FROM ADMIN SECRETS & ADMIN TOOLS)
  // ---------------------------------------------------------------------------
  app.post('/api/chat', async (req: Request, res: Response) => {
    const rawWebhookUrl = process.env.N8N_WEBHOOK_URL?.trim() || '';
    const webhookKey = process.env.N8N_WEBHOOK_KEY?.trim() || '';

    if (!rawWebhookUrl || !webhookKey) {
      res.status(503).json({
        error:
          'The live showroom backend is not connected yet. Set N8N_WEBHOOK_URL and N8N_WEBHOOK_KEY in server environment secrets to enable live inventory, bookings, policy lookup, and Chat with Meesam.',
        code: 'BACKEND_NOT_CONFIGURED',
      });
      return;
    }

    const validatedUrl = isValidWebhookUrl(rawWebhookUrl);
    if (!validatedUrl) {
      res.status(500).json({
        error: 'The configured webhook URL on the server is invalid. Check N8N_WEBHOOK_URL.',
        code: 'INVALID_WEBHOOK_URL',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawInput = body?.chatInput;
    const rawSessionId = body?.sessionId;

    if (typeof rawInput !== 'string') {
      res.status(400).json({ error: 'Please provide a valid text message.', code: 'INVALID_INPUT' });
      return;
    }

    const chatInput = rawInput.trim();
    if (!chatInput) {
      res.status(400).json({ error: 'Message cannot be empty.', code: 'EMPTY_INPUT' });
      return;
    }

    if (chatInput.length > MAX_CHAT_INPUT_LENGTH) {
      res.status(400).json({
        error: `Message is too long. Maximum allowed length is ${MAX_CHAT_INPUT_LENGTH} characters.`,
        code: 'INPUT_TOO_LONG',
      });
      return;
    }

    if (typeof rawSessionId !== 'string') {
      res
        .status(400)
        .json({ error: 'A valid conversation session ID is required.', code: 'INVALID_SESSION' });
      return;
    }

    const sessionId = rawSessionId.trim();
    if (
      sessionId.length < 4 ||
      sessionId.length > MAX_SESSION_ID_LENGTH ||
      !/^[a-zA-Z0-9._-]+$/.test(sessionId)
    ) {
      res.status(400).json({ error: 'Session ID contains invalid characters.', code: 'INVALID_SESSION' });
      return;
    }

    const dedupeKey = `${sessionId}::${chatInput}`;
    const lastTimestamp = inFlightChatRequests.get(dedupeKey);
    const now = Date.now();
    if (lastTimestamp && now - lastTimestamp < 10000) {
      res.status(429).json({
        error: 'An identical request is already being processed. Please wait a moment.',
        code: 'DUPLICATE_REQUEST',
      });
      return;
    }

    inFlightChatRequests.set(dedupeKey, now);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const upstreamResponse = await fetch(validatedUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-MotoHub-Key': webhookKey,
          Accept: 'application/json, text/plain;q=0.9',
        },
        body: JSON.stringify({
          chatInput,
          sessionId,
        }),
        signal: controller.signal,
      });

      const contentType = upstreamResponse.headers.get('content-type') || '';
      const rawText = await upstreamResponse.text();

      if (!upstreamResponse.ok) {
        let upstreamMessage = 'The n8n backend returned an error response.';
        if (upstreamResponse.status === 401 || upstreamResponse.status === 403) {
          upstreamMessage = 'Authentication with the showroom backend failed. Verify N8N_WEBHOOK_KEY.';
        } else if (upstreamResponse.status === 404) {
          upstreamMessage = 'The configured n8n webhook endpoint could not be found (404).';
        }
        res.status(upstreamResponse.status >= 500 ? 502 : upstreamResponse.status).json({
          error: upstreamMessage,
          code: 'UPSTREAM_ERROR',
          status: upstreamResponse.status,
        });
        return;
      }

      if (!rawText.trim()) {
        res.status(502).json({
          error: 'The backend returned an empty response. No action could be confirmed.',
          code: 'EMPTY_UPSTREAM_RESPONSE',
        });
        return;
      }

      let output: string | null = null;
      let meta: ChatBookingMeta | undefined;
      if (
        contentType.includes('application/json') ||
        rawText.trim().startsWith('{') ||
        rawText.trim().startsWith('[')
      ) {
        try {
          const parsed = JSON.parse(rawText) as unknown;
          output = extractOutputText(parsed);
          meta = extractChatMeta(parsed);
        } catch {
          output = rawText.trim();
        }
      } else {
        output = rawText.trim();
      }

      if (!output) {
        res.status(502).json({
          error: 'Received an unexpected response format from the n8n backend.',
          code: 'INVALID_UPSTREAM_FORMAT',
        });
        return;
      }

      res.json(meta ? { output, meta } : { output });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        res.status(504).json({
          error: 'The request timed out while waiting for the showroom backend. Please try again.',
          code: 'UPSTREAM_TIMEOUT',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to reach the showroom backend right now. Please check your connection and try again.',
        code: 'UPSTREAM_UNREACHABLE',
      });
    } finally {
      clearTimeout(timeoutId);
      inFlightChatRequests.delete(dedupeKey);
    }
  });

  // ---------------------------------------------------------------------------
  // PROTECTED ADMIN DASHBOARD ROUTES
  // Prevent caching of all admin API responses
  // ---------------------------------------------------------------------------
  app.use('/api/admin', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Check whether required admin secrets are configured (names only, never values)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const missingKeys = getMissingAdminSecrets();
    res.json({
      configured: missingKeys.length === 0,
      missingKeys,
    });
  });

  // Verify existing HttpOnly cookie session
  app.get('/api/admin/session', requireAdminConfigured, (req: Request, res: Response) => {
    const session = getAuthenticatedAdminSession(req);
    if (!session) {
      res.json({
        authenticated: false,
      });
      return;
    }
    res.json({
      authenticated: true,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    });
  });

  // Password-protected admin login with rate limiting + constant-time verification
  app.post('/api/admin/login', requireAdminConfigured, (req: Request, res: Response) => {
    if (!verifySameOriginIfPresent(req)) {
      res.status(403).json({
        error: 'Cross-origin login attempt rejected.',
        code: 'CSRF_ORIGIN_MISMATCH',
      });
      return;
    }

    if (req.headers['x-requested-with'] !== 'MotoHubAdmin') {
      res.status(403).json({
        error: 'Invalid login request header.',
        code: 'CSRF_HEADER_MISSING',
      });
      return;
    }

    const ip = getClientIp(req);
    const now = Date.now();
    const existingLimit = loginAttempts.get(ip);

    if (existingLimit && existingLimit.lockedUntil > now) {
      const retryAfterSec = Math.max(1, Math.ceil((existingLimit.lockedUntil - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many failed sign-in attempts. Please wait ${Math.ceil(retryAfterSec / 60)} minute(s) before trying again.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const submittedPassword = typeof body?.password === 'string' ? body.password : '';
    const expectedPassword = process.env.ADMIN_PASSWORD?.trim() || '';

    if (!submittedPassword || submittedPassword.length > 256) {
      res.status(400).json({
        error: 'Please enter the admin password.',
        code: 'INVALID_PASSWORD_FORMAT',
      });
      return;
    }

    const matches = constantTimePasswordMatches(submittedPassword, expectedPassword);

    if (!matches) {
      const current =
        existingLimit && now - existingLimit.firstAttemptAt <= LOGIN_WINDOW_MS
          ? existingLimit
          : { count: 0, firstAttemptAt: now, lockedUntil: 0 };
      current.count += 1;
      if (current.count >= LOGIN_MAX_ATTEMPTS) {
        current.lockedUntil = now + LOGIN_WINDOW_MS;
      }
      loginAttempts.set(ip, current);

      const remaining = Math.max(0, LOGIN_MAX_ATTEMPTS - current.count);
      res.status(401).json({
        error:
          remaining > 0
            ? `Invalid admin password. ${remaining} attempt(s) remaining before temporary lockout.`
            : 'Too many failed sign-in attempts. Login is temporarily locked for 15 minutes.',
        code: 'INVALID_CREDENTIALS',
      });
      return;
    }

    // Clear failed attempts on successful sign-in
    loginAttempts.delete(ip);

    // Rotate any existing session presented by the caller
    const oldSession = getAuthenticatedAdminSession(req);
    if (oldSession) {
      adminSessions.delete(oldSession.tokenHash);
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = now + ADMIN_SESSION_TTL_MS;

    adminSessions.set(tokenHash, {
      tokenHash,
      csrfToken,
      createdAt: now,
      expiresAt,
    });

    res.setHeader(
      'Set-Cookie',
      buildAdminCookie(rawToken, Math.floor(ADMIN_SESSION_TTL_MS / 1000), isHttpsRequest(req)),
    );

    res.json({
      authenticated: true,
      csrfToken,
      expiresAt,
    });
  });

  // Logout & revoke session server-side, always clearing the session cookie
  app.post('/api/admin/logout', (req: Request, res: Response) => {
    if (!verifySameOriginIfPresent(req)) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }

    const session = getAuthenticatedAdminSession(req);
    if (session) {
      const headerToken = req.headers['x-csrf-token'];
      if (
        typeof headerToken !== 'string' ||
        !constantTimeTokenMatches(headerToken.trim(), session.csrfToken)
      ) {
        res.status(403).json({
          error: 'Invalid or missing CSRF security token.',
          code: 'CSRF_TOKEN_INVALID',
        });
        return;
      }
      adminSessions.delete(session.tokenHash);
    }

    // Clear cookie unconditionally (including Secure/Partitioned attributes when HTTPS)
    res.setHeader('Set-Cookie', buildAdminCookie('', 0, isHttpsRequest(req)));
    res.json({ authenticated: false, loggedOut: true });
  });

  // GET live bookings from N8N_ADMIN_BOOKINGS_URL
  app.get(
    '/api/admin/bookings',
    requireAdminConfigured,
    requireAdminSession,
    async (_req: Request, res: Response) => {
      const bookingsUrl = isValidWebhookUrl(process.env.N8N_ADMIN_BOOKINGS_URL?.trim() || '');
      const adminKey = process.env.N8N_ADMIN_KEY?.trim() || '';

      if (!bookingsUrl || !adminKey) {
        res.status(503).json({
          error: 'Admin bookings endpoint is not configured on the server.',
          code: 'ADMIN_NOT_CONFIGURED',
        });
        return;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const upstream = await fetch(bookingsUrl.toString(), {
          method: 'GET',
          headers: {
            [ADMIN_KEY_HEADER]: adminKey,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });

        const rawText = await upstream.text();

        if (!upstream.ok) {
          let message = 'The n8n admin bookings API returned an error.';
          if (upstream.status === 401 || upstream.status === 403) {
            message = 'n8n rejected the admin key. Verify N8N_ADMIN_KEY.';
          } else if (upstream.status === 404) {
            message = 'The configured N8N_ADMIN_BOOKINGS_URL endpoint was not found (404).';
          }
          res.status(upstream.status >= 500 ? 502 : upstream.status).json({
            error: message,
            code: 'UPSTREAM_ERROR',
          });
          return;
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          res.status(502).json({
            error: 'The admin bookings API returned invalid JSON.',
            code: 'INVALID_UPSTREAM_JSON',
          });
          return;
        }

        const normalized = normalizeAdminBookingsPayload(parsed);
        if (!normalized) {
          res.status(502).json({
            error: 'The admin bookings API did not confirm success or returned an unexpected structure.',
            code: 'UPSTREAM_FAILURE',
          });
          return;
        }

        res.json(normalized);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          res.status(504).json({
            error: 'Timed out while loading live bookings from n8n.',
            code: 'UPSTREAM_TIMEOUT',
          });
          return;
        }
        res.status(502).json({
          error: 'Unable to reach N8N_ADMIN_BOOKINGS_URL right now.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      } finally {
        clearTimeout(timeoutId);
      }
    },
  );

  // POST approve / reject decision to N8N_ADMIN_DECISION_URL
  app.post(
    '/api/admin/decision',
    requireAdminConfigured,
    requireAdminSession,
    requireAdminCsrf,
    async (req: Request, res: Response) => {
      const decisionUrl = isValidWebhookUrl(process.env.N8N_ADMIN_DECISION_URL?.trim() || '');
      const adminKey = process.env.N8N_ADMIN_KEY?.trim() || '';

      if (!decisionUrl || !adminKey) {
        res.status(503).json({
          error: 'Admin decision endpoint is not configured on the server.',
          code: 'ADMIN_NOT_CONFIGURED',
        });
        return;
      }

      const body = req.body as Record<string, unknown> | undefined;
      const bookingId = typeof body?.bookingId === 'string' ? body.bookingId.trim() : '';
      const action = typeof body?.action === 'string' ? body.action.trim().toLowerCase() : '';

      if (!bookingId || bookingId.length > 128 || !/^[a-zA-Z0-9._:/#-]+$/.test(bookingId)) {
        res.status(400).json({
          error: 'A valid bookingId is required.',
          code: 'INVALID_BOOKING_ID',
        });
        return;
      }

      if (action !== 'approve' && action !== 'reject') {
        res.status(400).json({
          error: 'Decision action must be either "approve" or "reject".',
          code: 'INVALID_ACTION',
        });
        return;
      }

      const dedupeKey = `${bookingId}::${action}`;
      const lastStart = inFlightDecisionRequests.get(dedupeKey);
      const now = Date.now();
      if (lastStart && now - lastStart < 15000) {
        res.status(429).json({
          error: 'This booking decision is already being processed. Please wait.',
          code: 'DUPLICATE_DECISION',
        });
        return;
      }
      inFlightDecisionRequests.set(dedupeKey, now);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const upstream = await fetch(decisionUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            [ADMIN_KEY_HEADER]: adminKey,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            bookingId,
            action,
          }),
          signal: controller.signal,
        });

        const rawText = await upstream.text();

        if (!upstream.ok) {
          let message = 'The n8n decision workflow rejected or failed this request.';
          if (upstream.status === 401 || upstream.status === 403) {
            message = 'n8n rejected the admin key. Verify N8N_ADMIN_KEY.';
          } else if (upstream.status === 404) {
            message = 'The configured N8N_ADMIN_DECISION_URL endpoint was not found (404).';
          } else if (rawText.trim()) {
            try {
              const errJson = JSON.parse(rawText) as Record<string, unknown>;
              if (typeof errJson.error === 'string' && errJson.error.trim()) {
                message = errJson.error.trim();
              } else if (typeof errJson.message === 'string' && errJson.message.trim()) {
                message = errJson.message.trim();
              }
            } catch {
              // Keep generic message
            }
          }
          res.status(upstream.status >= 500 ? 502 : upstream.status).json({
            success: false,
            error: message,
            code: 'UPSTREAM_ERROR',
          });
          return;
        }

        if (!rawText.trim()) {
          res.status(502).json({
            success: false,
            error: 'The backend returned an empty response and did not confirm the decision.',
            code: 'EMPTY_UPSTREAM_RESPONSE',
          });
          return;
        }

        let parsed: Record<string, unknown>;
        try {
          const rawJson = JSON.parse(rawText) as unknown;
          const unwrapped = Array.isArray(rawJson) && rawJson.length === 1 ? rawJson[0] : rawJson;
          if (!unwrapped || typeof unwrapped !== 'object') {
            throw new Error('Unexpected response shape');
          }
          parsed = unwrapped as Record<string, unknown>;
        } catch {
          res.status(502).json({
            success: false,
            error: 'The decision workflow did not return a valid JSON confirmation.',
            code: 'INVALID_UPSTREAM_JSON',
          });
          return;
        }

        if (parsed.success !== true) {
          const errorMsg =
            (typeof parsed.error === 'string' && parsed.error.trim()) ||
            (typeof parsed.message === 'string' && parsed.message.trim()) ||
            'The workflow did not confirm success for this booking decision.';
          res.status(502).json({
            success: false,
            error: errorMsg,
            code: 'DECISION_NOT_CONFIRMED',
          });
          return;
        }

        const message =
          (typeof parsed.message === 'string' && parsed.message.trim()) ||
          (action === 'approve'
            ? `Approval submitted for ${bookingId}. Note: calendar appointments are only confirmed once the existing workflow completes.`
            : `Rejection submitted for ${bookingId}.`);

        res.json({
          success: true,
          bookingId,
          action,
          message,
          workflowStatus: typeof parsed.status === 'string' ? parsed.status : undefined,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          res.status(504).json({
            success: false,
            error: 'Timed out waiting for n8n to confirm the decision. Refresh records before retrying.',
            code: 'UPSTREAM_TIMEOUT',
          });
          return;
        }
        res.status(502).json({
          success: false,
          error: 'Unable to reach N8N_ADMIN_DECISION_URL right now. No decision was confirmed.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      } finally {
        clearTimeout(timeoutId);
        inFlightDecisionRequests.delete(dedupeKey);
      }
    },
  );

  // Return JSON 404 for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const candidateDirs = [__dirname, path.resolve(__dirname, 'dist')];
    const distDir =
      candidateDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ||
      path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h', index: false }));

    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`MotoHub AI server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MotoHub AI server:', err);
  process.exit(1);
});
