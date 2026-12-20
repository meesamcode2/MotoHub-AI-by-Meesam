import { useState } from 'react';
import { AlertCircle, Loader2, SearchCheck } from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { generateSessionId, sendChatMessage } from '../lib/api';

interface TrackBookingPageProps {
  n8nConfigured: boolean | null;
}

export function TrackBookingPage({ n8nConfigured }: TrackBookingPageProps) {
  const [bookingId, setBookingId] = useState('');
  const [email, setEmail] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [resultText, setResultText] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const cleanId = bookingId.trim();
    const cleanEmail = email.trim();

    if (cleanId.length < 3) {
      setValidationError('Please enter a valid Booking ID.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setValidationError('Please enter the registered email address used during booking.');
      return;
    }

    setValidationError(null);
    setApiError(null);
    setResultText(null);
    setIsLoading(true);

    const prompt = `Track my motorcycle booking status.\nBooking ID: ${cleanId}\nRegistered Email: ${cleanEmail}\nPlease verify both fields and return only the matching booking status.`;

    try {
      const response = await sendChatMessage(prompt, generateSessionId('track'));
      setResultText(response.output);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve booking status from the showroom backend right now.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
          Track Booking
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Enter your Booking ID and registered email to query the live showroom backend for your
          current approval or schedule status.
        </p>
      </div>

      {n8nConfigured === false && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-700/40 flex items-start gap-3 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            Live tracking requires the server-side n8n webhook secrets (
            <code className="font-mono">N8N_WEBHOOK_URL</code> and{' '}
            <code className="font-mono">N8N_WEBHOOK_KEY</code>).
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-xl bg-[#141418] border border-zinc-800 space-y-4"
        noValidate
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="track-id" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Booking ID *
            </label>
            <input
              id="track-id"
              type="text"
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value)}
              placeholder="e.g. MH-2026-1042"
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="track-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Registered Email *
            </label>
            <input
              id="track-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
            />
          </div>
        </div>

        {validationError && (
          <p className="text-xs text-red-400 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {validationError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <SearchCheck className="w-4 h-4" />
            )}
            {isLoading ? 'Checking...' : 'Check Booking Status'}
          </button>
        </div>
      </form>

      {apiError && (
        <div className="p-4 rounded-xl bg-red-950/35 border border-red-800/60 flex items-start gap-3 text-sm text-red-200">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed text-xs">{apiError}</div>
        </div>
      )}

      {resultText && (
        <div className="p-5 rounded-xl bg-[#141418] border border-zinc-700 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
            <h2 className="text-sm font-semibold text-white">Lookup Result</h2>
            <span className="font-mono text-xs text-zinc-400">{bookingId.trim()}</span>
          </div>
          <MarkdownRenderer content={resultText} />
        </div>
      )}
    </div>
  );
}
