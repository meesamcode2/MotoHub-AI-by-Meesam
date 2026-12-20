import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarCheck,
  CalendarX,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Mail,
  MailX,
  ShieldCheck,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { BOOKING_TIME_SLOTS, DEMO_MOTORCYCLES } from '../data/motorcycles';
import { ApiError, generateSessionId, sendChatMessage } from '../lib/api';
import { classifyBookingResponse, type ParsedBookingOutcome } from '../lib/bookingClassifier';

interface BookingPageProps {
  initialBikeId?: string;
  n8nConfigured: boolean | null;
}

type BookingType = 'Test Ride (20 min)' | 'Purchase Booking';

interface BookingDetailsSnapshot {
  sessionId: string;
  fingerprint: string;
  fullName: string;
  email: string;
  phone: string;
  motorcycleName: string;
  bookingType: BookingType;
  preferredDate: string;
  preferredTime: string;
  notes: string;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatBookingDetailsBlock(details: BookingDetailsSnapshot): string {
  return [
    `- Customer Name: ${details.fullName}`,
    `- Email: ${details.email}`,
    `- Phone: ${details.phone}`,
    `- Motorcycle: ${details.motorcycleName}`,
    `- Booking Type: ${details.bookingType}${
      details.bookingType === 'Test Ride (20 min)' ? ' (duration: 20 minutes)' : ''
    }`,
    `- Preferred Date: ${details.preferredDate}`,
    `- Preferred Time: ${details.preferredTime}`,
    details.notes ? `- Notes: ${details.notes}` : '- Notes: None',
  ].join('\n');
}

export function BookingPage({ initialBikeId, n8nConfigured }: BookingPageProps) {
  const initialBike =
    DEMO_MOTORCYCLES.find((b) => b.id === initialBikeId) || DEMO_MOTORCYCLES[4];

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [motorcycleName, setMotorcycleName] = useState(initialBike.name);
  const [bookingType, setBookingType] = useState<BookingType>('Test Ride (20 min)');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState(BOOKING_TIME_SLOTS[2]);
  const [notes, setNotes] = useState('');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [customerConfirmed, setCustomerConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmingBackend, setIsConfirmingBackend] = useState(false);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ParsedBookingOutcome | null>(null);
  const [activeSnapshot, setActiveSnapshot] = useState<BookingDetailsSnapshot | null>(null);
  const [cancelledNotice, setCancelledNotice] = useState<string | null>(null);

  // Tracks only bookings confirmed as SUBMITTED or DUPLICATE (never locks out cancelled/unavailable/error attempts)
  const [resolvedFingerprints, setResolvedFingerprints] = useState<Map<string, string | null>>(
    () => new Map(),
  );

  const requestFingerprint = `${fullName.trim().toLowerCase()}|${email.trim().toLowerCase()}|${phone.trim()}|${motorcycleName}|${bookingType}|${preferredDate}|${preferredTime}`;

  const validateForm = (): string | null => {
    if (fullName.trim().length < 2) return 'Please enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      return 'Please enter a valid phone number (10 to 15 digits).';
    }
    if (!motorcycleName) return 'Please choose a motorcycle.';
    if (!preferredDate) return 'Please select a preferred date.';
    if (preferredDate < getTodayIso()) return 'Preferred date cannot be in the past.';
    if (!preferredTime) return 'Please choose a preferred time slot.';
    if (resolvedFingerprints.has(requestFingerprint)) {
      const existingId = resolvedFingerprints.get(requestFingerprint);
      return existingId
        ? `Duplicate booking prevented: this request was already submitted (Booking ID: ${existingId}).`
        : 'Duplicate booking prevented: this exact request was already submitted in this session.';
    }
    return null;
  };

  const handleReviewClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);
    setCancelledNotice(null);

    const err = validateForm();
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    setCustomerConfirmed(false);
    setShowConfirmModal(true);
  };

  const applyOutcome = (parsed: ParsedBookingOutcome, snapshot: BookingDetailsSnapshot) => {
    setOutcome(parsed);
    if (parsed.state === 'SUBMITTED' || parsed.state === 'DUPLICATE') {
      setResolvedFingerprints((prev) => {
        const next = new Map(prev);
        next.set(snapshot.fingerprint, parsed.bookingId);
        return next;
      });
      setActiveSnapshot(null);
    } else if (parsed.state === 'AWAITING_CONFIRMATION') {
      // Preserve the exact sessionId and original booking details for the follow-up confirmation turn
      setActiveSnapshot(snapshot);
    } else {
      setActiveSnapshot(null);
    }
  };

  const handleInitialSubmit = async () => {
    if (!customerConfirmed || isSubmitting) return;

    const snapshot: BookingDetailsSnapshot = {
      sessionId: generateSessionId('booking'),
      fingerprint: requestFingerprint,
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      motorcycleName,
      bookingType,
      preferredDate,
      preferredTime,
      notes: notes.trim(),
    };

    setIsSubmitting(true);
    setIsConfirmingBackend(false);
    setSubmitError(null);
    setOutcome(null);
    setCancelledNotice(null);

    const prompt = [
      'Please submit the following motorcycle booking request. Keep the request status as Pending Human Approval once submitted.',
      'In your reply, clearly state: Booking ID, Booking Status, Duplicate Status, and Email Delivery Status.',
      '',
      formatBookingDetailsBlock(snapshot),
      '',
      'Customer Confirmation: Confirmed in form modal.',
    ].join('\n');

    try {
      const result = await sendChatMessage(prompt, snapshot.sessionId);
      const parsed = classifyBookingResponse(result.output, result.meta);
      applyOutcome(parsed, snapshot);
      setShowConfirmModal(false);
    } catch (err) {
      setShowConfirmModal(false);
      if (err instanceof ApiError && err.code === 'DUPLICATE_REQUEST') {
        setOutcome({
          state: 'DUPLICATE',
          rawOutput: err.message,
          bookingId: null,
          bookingStatus: 'Duplicate Request Blocked',
          duplicateStatusLabel: 'Duplicate in-flight request blocked',
          emailState: 'not_sent_yet',
          emailLabel: 'Not sent yet',
          emailDetail: 'No new acknowledgement email was sent.',
          savedConfirmed: false,
        });
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'The booking request could not be sent to the showroom backend. No booking was saved and no acknowledgement email was sent.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Explicit follow-up confirmation for AWAITING_CONFIRMATION responses (reuses the EXACT SAME sessionId & original details)
  const handleConfirmAwaitingSubmission = async () => {
    if (!activeSnapshot || isSubmitting) return;

    setIsSubmitting(true);
    setIsConfirmingBackend(true);
    setSubmitError(null);
    setCancelledNotice(null);

    const confirmPrompt = [
      'Yes, I explicitly confirm that I would like you to submit this booking request now. Keep the status as Pending Human Approval.',
      'Please proceed with the original booking details below and return the actual Booking ID, Booking Status, Duplicate Status, and Email Delivery Status:',
      '',
      formatBookingDetailsBlock(activeSnapshot),
      '',
      'Customer Confirmation: Explicitly confirmed.',
    ].join('\n');

    try {
      const result = await sendChatMessage(confirmPrompt, activeSnapshot.sessionId);
      const parsed = classifyBookingResponse(result.output, result.meta);
      applyOutcome(parsed, activeSnapshot);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to complete the booking confirmation right now. No booking confirmation was received.',
      );
    } finally {
      setIsSubmitting(false);
      setIsConfirmingBackend(false);
    }
  };

  const handleCancelAwaitingSubmission = () => {
    if (isSubmitting) return;
    setOutcome(null);
    setActiveSnapshot(null);
    setCancelledNotice('Submission cancelled. Your booking request was not submitted.');
  };

  const renderOutcomeCard = (result: ParsedBookingOutcome) => {
    let borderClass = 'border-zinc-700';
    let titleClass = 'text-zinc-100';
    let title = 'Response Received — Review Details';
    let subtitle =
      'The backend returned a response whose final booking status could not be determined automatically. Review the exact backend message below.';
    let icon = <HelpCircle className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />;

    if (result.state === 'AWAITING_CONFIRMATION') {
      borderClass = 'border-red-500/50';
      titleClass = 'text-white';
      title = 'Awaiting Your Confirmation';
      subtitle =
        'The backend checked your request and is asking you to explicitly confirm before submitting. No booking has been saved yet.';
      icon = <ShieldCheck className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />;
    } else if (result.state === 'SUBMITTED') {
      if (result.emailState === 'failed') {
        borderClass = 'border-amber-600/60';
        titleClass = 'text-amber-200';
        title = 'Booking Saved — Acknowledgement Email Not Sent';
        subtitle =
          'Your booking request was saved and remains pending human approval, but the acknowledgement email failed to send.';
        icon = <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />;
      } else {
        borderClass = 'border-emerald-700/55';
        titleClass = 'text-emerald-300';
        title = 'Booking Request Submitted';
        subtitle =
          'Your booking was saved and remains pending human staff approval before any slot or calendar appointment is confirmed.';
        icon = <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />;
      }
    } else if (result.state === 'DUPLICATE') {
      borderClass = 'border-amber-600/60';
      titleClass = 'text-amber-200';
      title = 'Duplicate Booking Detected';
      subtitle =
        'The backend confirmed an existing duplicate booking. No new booking was submitted automatically.';
      icon = <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />;
    } else if (result.state === 'UNAVAILABLE') {
      borderClass = 'border-red-700/60';
      titleClass = 'text-red-200';
      title = 'Motorcycle or Slot Unavailable';
      subtitle =
        'The requested motorcycle or appointment slot is not available. Please adjust your selection and try again.';
      icon = <CalendarX className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />;
    } else if (result.state === 'ERROR') {
      borderClass = 'border-red-800/70';
      titleClass = 'text-red-200';
      title = 'Booking Submission Error';
      subtitle =
        'The backend reported an error while handling your booking request. No booking was confirmed.';
      icon = <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />;
    }

    const emailIcon =
      result.emailState === 'confirmed' ? (
        <Mail className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
      ) : result.emailState === 'failed' ? (
        <MailX className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
      ) : (
        <Mail className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-500" />
      );

    const emailTextClass =
      result.emailState === 'confirmed'
        ? 'text-emerald-400'
        : result.emailState === 'failed'
          ? 'text-amber-300'
          : 'text-zinc-300';

    return (
      <section
        className={`p-5 rounded-xl bg-[#141418] border ${borderClass} space-y-4`}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-start gap-2.5">
          {icon}
          <div className="min-w-0">
            <h2 className={`text-sm font-semibold ${titleClass}`}>{title}</h2>
            <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        {/* Reported Fields Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-lg bg-[#0d0d11] border border-zinc-800">
            <div className="text-[11px] text-zinc-500">
              {result.state === 'DUPLICATE' ? 'Existing Booking ID' : 'Booking ID'}
            </div>
            <div className="font-mono text-sm font-medium text-white mt-1 break-all">
              {result.bookingId
                ? result.bookingId
                : result.state === 'AWAITING_CONFIRMATION'
                  ? 'Not yet issued'
                  : 'Not returned by backend'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0d0d11] border border-zinc-800">
            <div className="text-[11px] text-zinc-500">Booking Status</div>
            <div className="text-sm font-medium text-zinc-100 mt-1">{result.bookingStatus}</div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0d0d11] border border-zinc-800">
            <div className="text-[11px] text-zinc-500">Email Delivery Status</div>
            <div className={`text-xs font-medium mt-1 flex items-start gap-1.5 ${emailTextClass}`}>
              {emailIcon}
              <span>{result.emailLabel}</span>
            </div>
          </div>
        </div>

        {result.duplicateStatusLabel && result.state === 'AWAITING_CONFIRMATION' && (
          <p className="text-xs text-zinc-400">
            Duplicate check status:{' '}
            <span className="text-zinc-200">{result.duplicateStatusLabel}</span>
          </p>
        )}

        {result.state === 'SUBMITTED' && result.emailState === 'failed' && (
          <div className="p-3 rounded-lg bg-amber-950/35 border border-amber-700/40 text-xs text-amber-200 leading-relaxed">
            {result.emailDetail}
            {result.bookingId
              ? ` Save your Booking ID (${result.bookingId}) to track your request status anytime.`
              : ''}
          </div>
        )}

        {result.emailState === 'unconfirmed' && (
          <p className="text-xs text-zinc-400">{result.emailDetail}</p>
        )}

        <div className="pt-3 border-t border-zinc-800 space-y-1.5">
          <p className="text-[11px] font-medium text-zinc-500">Backend Response</p>
          <MarkdownRenderer content={result.rawOutput} />
        </div>

        {/* Action buttons strictly for AWAITING_CONFIRMATION */}
        {result.state === 'AWAITING_CONFIRMATION' && activeSnapshot && (
          <div className="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">
              Confirm to submit this booking using the same session and original details.
            </p>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCancelAwaitingSubmission}
                className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirmAwaitingSubmission()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {isSubmitting && isConfirmingBackend ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {isSubmitting && isConfirmingBackend ? 'Confirming...' : 'Confirm Submission'}
              </button>
            </div>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
          Book Motorcycle / Test Ride
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Submit a request to the showroom workflow. All bookings remain pending human approval, and
          test rides last 20 minutes.
        </p>
      </div>

      {n8nConfigured === false && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-700/40 flex items-start gap-3 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            The live n8n backend is not configured yet. Submitting this form will return an honest
            connection error until <code className="font-mono">N8N_WEBHOOK_URL</code> and{' '}
            <code className="font-mono">N8N_WEBHOOK_KEY</code> are set in server secrets.
          </div>
        </div>
      )}

      {/* Active Submission Loading Indicator */}
      {isSubmitting && (
        <div
          className="p-4 rounded-xl bg-[#141418] border border-red-500/40 flex items-center gap-3 text-sm text-zinc-100"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="w-5 h-5 text-red-400 animate-spin shrink-0" />
          <div>
            <p className="font-medium">
              {isConfirmingBackend
                ? 'Confirming submission with n8n...'
                : 'Submitting booking request to n8n...'}
            </p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Please wait while we await the actual booking ID, status, and email delivery result.
            </p>
          </div>
        </div>
      )}

      {/* Cancelled Notice */}
      {cancelledNotice && !outcome && (
        <div className="p-4 rounded-xl bg-[#141418] border border-zinc-700 text-xs text-zinc-300 flex items-center gap-2.5">
          <CalendarX className="w-4 h-4 text-zinc-400 shrink-0" />
          {cancelledNotice}
        </div>
      )}

      {/* Structured Outcome Card */}
      {outcome && renderOutcomeCard(outcome)}

      {/* Network / Request Error State */}
      {submitError && (
        <div className="p-4 rounded-xl bg-red-950/35 border border-red-800/60 flex items-start gap-3 text-sm text-red-200">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-red-100">Request Error</p>
            <p className="text-xs mt-1 leading-relaxed">{submitError}</p>
            <p className="text-xs text-red-300/80 mt-1">
              No booking was confirmed and no acknowledgement email was confirmed sent.
            </p>
          </div>
        </div>
      )}

      {/* Booking Form */}
      <form
        onSubmit={handleReviewClick}
        className="p-6 sm:p-7 rounded-xl bg-[#141418] border border-zinc-800 space-y-5"
        noValidate
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="bk-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Full Name *
            </label>
            <input
              id="bk-name"
              type="text"
              required
              disabled={isSubmitting}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ali Raza"
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="bk-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Registered Email *
            </label>
            <input
              id="bk-email"
              type="email"
              required
              disabled={isSubmitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="bk-phone" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Phone Number *
            </label>
            <input
              id="bk-phone"
              type="tel"
              required
              disabled={isSubmitting}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0300-1234567"
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="bk-bike" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Motorcycle Model *
            </label>
            <select
              id="bk-bike"
              disabled={isSubmitting}
              value={motorcycleName}
              onChange={(e) => setMotorcycleName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 focus:border-red-500 focus:outline-none disabled:opacity-60"
            >
              {DEMO_MOTORCYCLES.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name} ({m.engineCc}cc)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Booking Type */}
        <div>
          <span className="block text-xs font-medium text-zinc-300 mb-1.5">Booking Type *</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['Test Ride (20 min)', 'Purchase Booking'] as BookingType[]).map((type) => (
              <button
                key={type}
                type="button"
                disabled={isSubmitting}
                onClick={() => setBookingType(type)}
                className={`p-3.5 rounded-lg border text-left transition-colors disabled:opacity-60 ${
                  bookingType === type
                    ? 'bg-red-600/15 border-red-500/60 text-white'
                    : 'bg-[#0c0c0f] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <div className="text-sm font-medium">{type}</div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  {type === 'Test Ride (20 min)'
                    ? 'Supervised 20-minute showroom ride'
                    : 'Reserve motorcycle inquiry for staff follow-up'}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="bk-date" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Preferred Date *
            </label>
            <input
              id="bk-date"
              type="date"
              min={getTodayIso()}
              required
              disabled={isSubmitting}
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 focus:border-red-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="bk-time" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Preferred Time Slot *
            </label>
            <select
              id="bk-time"
              disabled={isSubmitting}
              value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 focus:border-red-500 focus:outline-none disabled:opacity-60"
            >
              {BOOKING_TIME_SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="bk-notes" className="block text-xs font-medium text-zinc-300 mb-1.5">
            Optional Notes
          </label>
          <textarea
            id="bk-notes"
            rows={2}
            disabled={isSubmitting}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferred color, financing inquiry, or questions..."
            className="w-full p-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none resize-none disabled:opacity-60"
          />
        </div>

        {validationError && (
          <p className="text-xs text-red-400 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {validationError}
          </p>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800">
          <p className="text-xs text-zinc-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0" />
            You will review and confirm all details before submission.
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CalendarCheck className="w-4 h-4" />
            )}
            {isSubmitting ? 'Submitting...' : 'Review & Confirm Booking'}
          </button>
        </div>
      </form>

      {/* Customer Review Modal */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-booking-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#141418] border border-zinc-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h2 id="confirm-booking-title" className="font-display text-lg font-semibold text-white">
                Confirm Booking Request
              </h2>
              <button
                type="button"
                onClick={() => !isSubmitting && setShowConfirmModal(false)}
                disabled={isSubmitting}
                aria-label="Close confirmation modal"
                className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <dl className="divide-y divide-zinc-800/80 text-sm border border-zinc-800 rounded-lg bg-[#0e0e12]">
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Name</dt>
                  <dd className="text-zinc-100 font-medium text-right">{fullName.trim()}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Email</dt>
                  <dd className="text-zinc-100 text-right break-all">{email.trim()}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Phone</dt>
                  <dd className="text-zinc-100 font-mono text-right">{phone.trim()}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Motorcycle</dt>
                  <dd className="text-zinc-100 font-medium text-right">{motorcycleName}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Type</dt>
                  <dd className="text-zinc-100 text-right">{bookingType}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-400">Date &amp; Time</dt>
                  <dd className="text-zinc-100 font-mono text-right">
                    {preferredDate} · {preferredTime}
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-zinc-400 leading-relaxed">
                This request will remain <strong className="text-zinc-200">pending human approval</strong>.
                {bookingType === 'Test Ride (20 min)'
                  ? ' Test rides last 20 minutes and are confirmed by showroom staff.'
                  : ' Purchase bookings are confirmed after showroom staff review.'}
              </p>

              <label className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={isSubmitting}
                  checked={customerConfirmed}
                  onChange={(e) => setCustomerConfirmed(e.target.checked)}
                  className="mt-0.5 accent-red-600 w-4 h-4 rounded"
                />
                <span>
                  I confirm these details are accurate and understand my request requires showroom
                  staff approval.
                </span>
              </label>

              {isSubmitting && (
                <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center gap-2.5 text-xs text-zinc-200">
                  <Loader2 className="w-4 h-4 text-red-400 animate-spin shrink-0" />
                  Sending request to n8n and checking booking status...
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={() => void handleInitialSubmit()}
                  disabled={!customerConfirmed || isSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:bg-zinc-800 disabled:text-zinc-500 transition-colors"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isSubmitting ? 'Submitting...' : 'Submit Booking Request'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
