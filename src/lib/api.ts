import type { HealthStatus } from '../types/motohub';

export interface ChatBookingMeta {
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

export interface ChatApiResult {
  output: string;
  meta?: ChatBookingMeta;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function generateSessionId(prefix = 'meesam'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

export async function fetchBackendHealth(): Promise<HealthStatus> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { ok: false, service: 'motohub-ai', n8nConfigured: false };
    }
    return (await res.json()) as HealthStatus;
  } catch {
    return { ok: false, service: 'motohub-ai', n8nConfigured: false };
  }
}

export async function sendChatMessage(
  chatInput: string,
  sessionId: string,
  signal?: AbortSignal,
): Promise<ChatApiResult> {
  const trimmed = chatInput.trim();
  if (!trimmed) {
    throw new ApiError('Please enter a message before sending.', 400, 'EMPTY_INPUT');
  }

  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        chatInput: trimmed,
        sessionId,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError('Request was cancelled.', 0, 'ABORTED');
    }
    throw new ApiError(
      'Network error: unable to reach the MotoHub AI server. Please check your connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (typeof data?.error === 'string' && data.error) ||
      'Unable to complete your request right now. Please try again shortly.';
    const code = typeof data?.code === 'string' ? data.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  if (!data || typeof data.output !== 'string' || !data.output.trim()) {
    throw new ApiError(
      'The backend returned an empty or unexpected response. Please try again.',
      502,
      'INVALID_RESPONSE',
    );
  }

  const meta =
    data.meta && typeof data.meta === 'object' ? (data.meta as ChatBookingMeta) : undefined;

  return meta ? { output: data.output, meta } : { output: data.output };
}
