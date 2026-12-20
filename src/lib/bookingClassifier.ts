import type { ChatBookingMeta } from './api';

export type BookingState =
  | 'AWAITING_CONFIRMATION'
  | 'SUBMITTED'
  | 'DUPLICATE'
  | 'UNAVAILABLE'
  | 'ERROR'
  | 'AMBIGUOUS';

export type EmailDeliveryState = 'not_sent_yet' | 'confirmed' | 'failed' | 'unconfirmed';

export interface ParsedBookingOutcome {
  state: BookingState;
  rawOutput: string;
  bookingId: string | null;
  bookingStatus: string;
  duplicateStatusLabel: string | null;
  emailState: EmailDeliveryState;
  emailLabel: string;
  emailDetail: string;
  savedConfirmed: boolean;
}

const PLACEHOLDER_ID_PATTERN =
  /^(?:not\s+yet\s+issued|not\s+issued|not\s+assigned|not\s+available|not\s+submitted|none|n\/?a|tbd|pending|unknown|null|nil|-+|—+)$/i;

function sanitizeBookingId(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/^[*`\s]+|[*`\s.,;:]+$/g, '').trim();
  if (!cleaned || cleaned.length < 3 || PLACEHOLDER_ID_PATTERN.test(cleaned)) {
    return null;
  }
  // Reject values that look like prose sentences rather than IDs
  if (cleaned.split(/\s+/).length > 2) {
    return null;
  }
  return cleaned;
}

function cleanLabelValue(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^\*+|\*+$/g, '')
    .replace(/^`+|`+$/g, '')
    .replace(/[.\s]+$/g, '')
    .trim();
  return cleaned || null;
}

/**
 * Extracts labeled fields from prose or multi-line backend responses.
 * Examples handled:
 *  - "Booking ID: Not yet issued. Booking status: Not submitted. Duplicate status: Not yet determined."
 *  - "**Booking ID:** MH-2026-1042\n**Status:** Pending Human Approval"
 */
function extractLabeledField(text: string, labelPattern: string): string | null {
  const regex = new RegExp(
    `(?:^|[.\\n;|•\\-*\\s])${labelPattern}\\s*[:=-]\\s*\\**\`?([^.\\n|\`;]+?)\\**\`?(?=\\s*(?:\\.\\s|[.\\n|;]|$))`,
    'i',
  );
  const match = regex.exec(text);
  return cleanLabelValue(match?.[1] || null);
}

function isDuplicateUndeterminedOrNegative(value: string): boolean {
  const v = value.toLowerCase().trim();
  return (
    v.includes('not yet') ||
    v.includes('undetermined') ||
    v.includes('unknown') ||
    v.includes('not checked') ||
    v.includes('unchecked') ||
    v.includes('not determined') ||
    v.includes('not a duplicate') ||
    v.includes('no duplicate') ||
    v.includes('non-duplicate') ||
    v.includes('not duplicate') ||
    v.includes('not found') ||
    v === 'no' ||
    v === 'none' ||
    v === 'false' ||
    v === 'clear' ||
    v === 'n/a' ||
    v === 'na' ||
    v === 'tbd' ||
    v === 'pending check' ||
    v === 'pending'
  );
}

function isDuplicatePositive(value: string): boolean {
  if (isDuplicateUndeterminedOrNegative(value)) return false;
  const v = value.toLowerCase().trim();
  return (
    v === 'yes' ||
    v === 'true' ||
    v === 'duplicate' ||
    v === 'detected' ||
    v === 'confirmed' ||
    v === 'found' ||
    v === 'exists' ||
    v.includes('duplicate found') ||
    v.includes('duplicate detected') ||
    v.includes('duplicate booking') ||
    v.includes('duplicate request') ||
    v.includes('already exists') ||
    v.includes('already booked') ||
    v.includes('already submitted') ||
    v.includes('existing booking') ||
    v.includes('confirmed duplicate')
  );
}

function normalizeStructuredState(rawState?: string): BookingState | null {
  if (!rawState) return null;
  const v = rawState.toLowerCase().replace(/[\s-]+/g, '_').trim();

  if (
    v === 'awaiting_confirmation' ||
    v === 'needs_confirmation' ||
    v === 'pending_confirmation' ||
    v === 'confirmation_required' ||
    v === 'confirm_required' ||
    v === 'unconfirmed'
  ) {
    return 'AWAITING_CONFIRMATION';
  }
  if (
    v === 'duplicate' ||
    v === 'duplicate_booking' ||
    v === 'duplicate_found' ||
    v === 'duplicate_detected' ||
    v === 'already_exists'
  ) {
    return 'DUPLICATE';
  }
  if (
    v === 'unavailable' ||
    v === 'slot_unavailable' ||
    v === 'bike_unavailable' ||
    v === 'out_of_stock' ||
    v === 'not_available' ||
    v === 'fully_booked'
  ) {
    return 'UNAVAILABLE';
  }
  if (
    v === 'submitted' ||
    v === 'saved' ||
    v === 'created' ||
    v === 'recorded' ||
    v === 'pending_approval' ||
    v === 'pending_human_approval'
  ) {
    return 'SUBMITTED';
  }
  if (v === 'error' || v === 'failed' || v === 'failure' || v === 'server_error') {
    return 'ERROR';
  }

  return null;
}

function classifyTextEmailFailure(text: string): boolean {
  return (
    /(?:acknowledgement|confirmation|email)\s+(?:email\s+)?(?:delivery\s+)?(?:has\s+)?(?:failed|not\s+sent|unsent|bounced|rejected)/i.test(
      text,
    ) ||
    /\b(?:failed|unable|could\s+not)\s+(?:to\s+)?send(?:\s+the|\s+an)?\s+(?:acknowledgement\s+|confirmation\s+)?email\b/i.test(
      text,
    ) ||
    /\bemail\s+delivery\s+(?:status\s*[:=-]\s*)?(?:failed|error|unsuccessful|not\s+sent)\b/i.test(
      text,
    )
  );
}

function classifyTextEmailSent(text: string): boolean {
  if (classifyTextEmailFailure(text)) return false;
  return (
    /(?:acknowledgement|confirmation)\s+email\s+(?:has\s+been\s+|was\s+)?(?:sent|delivered)/i.test(
      text,
    ) ||
    /\bemail\s+(?:has\s+been\s+|was\s+)?(?:sent|delivered)\s+successfully\b/i.test(text) ||
    /\bemail\s+delivery\s+status\s*[:=-]\s*(?:sent|delivered|confirmed)\b/i.test(text)
  );
}

function resolveEmailStatus(
  state: BookingState,
  savedConfirmed: boolean,
  cleanText: string,
  meta?: ChatBookingMeta,
  labeledEmailStatus?: string | null,
): { emailState: EmailDeliveryState; emailLabel: string; emailDetail: string } {
  const metaEmailStatus = meta?.emailStatus?.toLowerCase().trim() || '';
  const labeledLower = labeledEmailStatus?.toLowerCase().trim() || '';

  const explicitMetaConfirmed =
    meta?.emailSent === true ||
    metaEmailStatus === 'sent' ||
    metaEmailStatus === 'delivered' ||
    metaEmailStatus === 'confirmed';

  const explicitMetaFailed =
    meta?.emailSent === false ||
    metaEmailStatus.includes('fail') ||
    metaEmailStatus.includes('error') ||
    metaEmailStatus.includes('not_sent') ||
    metaEmailStatus.includes('not sent') ||
    metaEmailStatus.includes('unsent');

  const explicitMetaNotYet =
    metaEmailStatus.includes('not sent yet') ||
    metaEmailStatus.includes('not_sent_yet') ||
    metaEmailStatus.includes('pending submission') ||
    metaEmailStatus.includes('not queued');

  // Booking has NOT been submitted yet — NEVER display email delivery failure
  if (state === 'AWAITING_CONFIRMATION' || state === 'UNAVAILABLE') {
    if (explicitMetaConfirmed) {
      return {
        emailState: 'confirmed',
        emailLabel: 'Confirmed sent by n8n',
        emailDetail: 'n8n confirmed that the acknowledgement email was sent.',
      };
    }
    return {
      emailState: 'not_sent_yet',
      emailLabel: 'Not sent yet',
      emailDetail: 'No email has been sent because the booking has not been submitted yet.',
    };
  }

  if (state === 'DUPLICATE') {
    if (explicitMetaConfirmed) {
      return {
        emailState: 'confirmed',
        emailLabel: 'Confirmed sent by n8n',
        emailDetail: 'n8n confirmed that an email was sent.',
      };
    }
    if (explicitMetaFailed) {
      return {
        emailState: 'failed',
        emailLabel: 'Not sent (delivery failed)',
        emailDetail: 'The acknowledgement email could not be sent.',
      };
    }
    return {
      emailState: 'not_sent_yet',
      emailLabel: 'Not sent yet',
      emailDetail: 'No new acknowledgement email was sent for this duplicate request.',
    };
  }

  if (state === 'ERROR') {
    if (explicitMetaConfirmed) {
      return {
        emailState: 'confirmed',
        emailLabel: 'Confirmed sent by n8n',
        emailDetail: 'n8n confirmed that an email was sent.',
      };
    }
    return {
      emailState: 'not_sent_yet',
      emailLabel: 'Not sent yet',
      emailDetail: 'No acknowledgement email was sent because the submission encountered an error.',
    };
  }

  // SUBMITTED or AMBIGUOUS: check explicit delivery signals carefully
  if (explicitMetaNotYet || labeledLower.includes('not sent yet')) {
    return {
      emailState: 'not_sent_yet',
      emailLabel: 'Not sent yet',
      emailDetail: 'The acknowledgement email has not been sent yet.',
    };
  }

  const labelIndicatesFailed =
    labeledLower.includes('fail') ||
    labeledLower.includes('error') ||
    labeledLower.includes('unsent') ||
    (labeledLower.includes('not sent') && !labeledLower.includes('not sent yet'));

  if (explicitMetaFailed || labelIndicatesFailed || classifyTextEmailFailure(cleanText)) {
    return {
      emailState: 'failed',
      emailLabel: 'Not sent (delivery failed)',
      emailDetail: savedConfirmed
        ? 'Your booking request was saved, but the acknowledgement email was not sent.'
        : 'The acknowledgement email could not be sent.',
    };
  }

  const labelIndicatesSent =
    labeledLower === 'sent' ||
    labeledLower === 'delivered' ||
    labeledLower === 'confirmed' ||
    labeledLower.includes('sent successfully');

  if (explicitMetaConfirmed || labelIndicatesSent || classifyTextEmailSent(cleanText)) {
    return {
      emailState: 'confirmed',
      emailLabel: 'Confirmed sent by n8n',
      emailDetail: 'n8n confirmed that the acknowledgement email was sent.',
    };
  }

  return {
    emailState: 'unconfirmed',
    emailLabel: 'Not confirmed by backend',
    emailDetail:
      'Acknowledgement email delivery was not explicitly confirmed by the backend, so we cannot confirm that an email was sent.',
  };
}

export function classifyBookingResponse(
  output: string,
  meta?: ChatBookingMeta,
): ParsedBookingOutcome {
  const cleanText = output.replace(/\r\n/g, '\n').trim();

  // Extract explicit labeled fields from the response text
  const labeledId =
    extractLabeledField(cleanText, '(?:existing\\s+)?booking\\s*(?:id|#|no\\.?|number)') ||
    extractLabeledField(cleanText, '(?:reference|request|ticket)\\s*(?:id|#|no\\.?|number)');
  const labeledStatus = extractLabeledField(cleanText, '(?:booking\\s+)?status');
  const labeledDuplicateStatus = extractLabeledField(cleanText, 'duplicate\\s+status');
  const labeledEmailStatus = extractLabeledField(
    cleanText,
    '(?:email(?:\\s+delivery)?|acknowledgement)\\s+status',
  );

  // Extract actual issued Booking ID (never treats "Not yet issued" as an ID)
  let bookingId =
    sanitizeBookingId(meta?.existingBookingId) ||
    sanitizeBookingId(meta?.bookingId) ||
    sanitizeBookingId(labeledId);

  if (!bookingId) {
    const codeMatch = /\b(MH-[A-Z0-9-]{3,32})\b/i.exec(cleanText);
    if (codeMatch?.[1]) {
      bookingId = sanitizeBookingId(codeMatch[1].toUpperCase());
    }
  }

  const duplicateStatusLabel =
    cleanLabelValue(meta?.duplicateStatus) || labeledDuplicateStatus || null;

  // ---------------------------------------------------------------------------
  // STATE CLASSIFICATION (strict priority: explicit structured fields first)
  // ---------------------------------------------------------------------------
  let state: BookingState | null = normalizeStructuredState(meta?.bookingState);

  if (!state && meta?.requiresConfirmation === true) {
    state = 'AWAITING_CONFIRMATION';
  }
  if (!state && meta?.available === false) {
    state = 'UNAVAILABLE';
  }
  if (!state && meta?.duplicate === true) {
    state = 'DUPLICATE';
  }
  if (!state && meta?.duplicateStatus && isDuplicatePositive(meta.duplicateStatus)) {
    state = 'DUPLICATE';
  }
  if (!state && meta?.saved === true) {
    state = 'SUBMITTED';
  }
  if (!state && meta?.bookingStatus) {
    const ms = meta.bookingStatus.toLowerCase();
    if (ms.includes('not submitted') || ms.includes('unsubmitted') || ms.includes('awaiting confirmation')) {
      state = 'AWAITING_CONFIRMATION';
    } else if (isDuplicatePositive(meta.bookingStatus)) {
      state = 'DUPLICATE';
    } else if (ms.includes('unavailable') || ms.includes('out of stock') || ms.includes('fully booked')) {
      state = 'UNAVAILABLE';
    } else if (ms.includes('error') || ms.includes('failed')) {
      state = 'ERROR';
    } else if (
      ms.includes('submitted') ||
      ms.includes('saved') ||
      ms.includes('recorded') ||
      ms.includes('pending approval') ||
      ms.includes('pending human approval')
    ) {
      state = 'SUBMITTED';
    }
  }

  // Fallback to explicit labeled text fields
  if (!state && labeledDuplicateStatus && isDuplicatePositive(labeledDuplicateStatus)) {
    state = 'DUPLICATE';
  }

  const lowerStatusLabel = labeledStatus?.toLowerCase() || '';
  const statusExplicitlyNotSubmitted =
    lowerStatusLabel.includes('not submitted') ||
    lowerStatusLabel.includes('not yet submitted') ||
    lowerStatusLabel.includes('unsubmitted') ||
    lowerStatusLabel.includes('awaiting confirmation') ||
    lowerStatusLabel.includes('draft');

  // Text-based classification (NO loose "duplicate" keyword matching)
  const textIndicatesUnavailable =
    /\b(?:slot|appointment|date|time|motorcycle|bike|model)\s+is\s+(?:currently\s+|no\s+longer\s+)?(?:not\s+available|unavailable)\b/i.test(
      cleanText,
    ) ||
    /\b(?:out\s+of\s+stock|fully\s+booked|no\s+(?:available\s+)?slots|slot\s+already\s+taken)\b/i.test(
      cleanText,
    ) ||
    /\bcurrently\s+unavailable\b/i.test(cleanText);

  const textAsksToConfirm =
    /\bplease\s+confirm\b/i.test(cleanText) ||
    /\bwould\s+you\s+like\s+me\s+to\s+submit\b/i.test(cleanText) ||
    /\bconfirm\s+(?:that\s+you(?:'d|\s+would)\s+like|submission|before\s+i\s+submit)\b/i.test(
      cleanText,
    ) ||
    /\bawaiting\s+(?:your\s+|customer\s+)?confirmation\b/i.test(cleanText) ||
    /\bnot\s+yet\s+submitted\b/i.test(cleanText);

  const textExplicitlyDuplicate =
    /\bduplicate\s+(?:booking|request|entry)\s+(?:found|detected|exists|confirmed)\b/i.test(
      cleanText,
    ) ||
    /\b(?:this|your)\s+(?:booking|request)\s+is\s+a\s+duplicate\b/i.test(cleanText) ||
    /\b(?:an?\s+)?existing\s+booking\s+(?:was\s+found|already\s+exists|matches)\b/i.test(cleanText) ||
    /\b(?:booking|request)\s+already\s+exists\b/i.test(cleanText) ||
    /\byou\s+(?:already\s+have\s+a\s+booking|have\s+already\s+booked)\b/i.test(cleanText);

  const textIndicatesSubmissionError =
    /\b(?:could\s+not|unable\s+to|failed\s+to)\s+(?:save|submit|record|create|process)\s+(?:your\s+|the\s+)?(?:booking|request)\b/i.test(
      cleanText,
    ) ||
    /\b(?:submission\s+failed|booking\s+error|unexpected\s+backend\s+error|database\s+error)\b/i.test(
      cleanText,
    );

  const textExplicitlySubmitted =
    !statusExplicitlyNotSubmitted &&
    (/\b(?:booking|request)\s+(?:has\s+been|was)\s+(?:successfully\s+)?(?:submitted|saved|recorded|created|logged)\b/i.test(
      cleanText,
    ) ||
      /\bsuccessfully\s+(?:submitted|saved|recorded|created)\s+(?:your\s+)?(?:booking|request)\b/i.test(
        cleanText,
      ) ||
      (Boolean(bookingId) &&
        /\b(?:submitted|saved|recorded|pending\s+(?:human\s+|staff\s+)?approval)\b/i.test(
          lowerStatusLabel,
        )));

  if (!state) {
    if (textIndicatesUnavailable && !textExplicitlySubmitted) {
      state = 'UNAVAILABLE';
    } else if (statusExplicitlyNotSubmitted || (textAsksToConfirm && !textExplicitlySubmitted)) {
      state = 'AWAITING_CONFIRMATION';
    } else if (textExplicitlyDuplicate) {
      state = 'DUPLICATE';
    } else if (textIndicatesSubmissionError) {
      state = 'ERROR';
    } else if (textExplicitlySubmitted) {
      state = 'SUBMITTED';
    } else {
      // Never falsely claim success, duplicate, or failure for ambiguous responses
      state = 'AMBIGUOUS';
    }
  }

  // Final display status string (prefer exact backend label)
  let bookingStatus = cleanLabelValue(meta?.bookingStatus) || labeledStatus || '';
  if (!bookingStatus) {
    switch (state) {
      case 'AWAITING_CONFIRMATION':
        bookingStatus = 'Not submitted (awaiting confirmation)';
        break;
      case 'SUBMITTED':
        bookingStatus = 'Pending Human Approval';
        break;
      case 'DUPLICATE':
        bookingStatus = 'Duplicate booking found';
        break;
      case 'UNAVAILABLE':
        bookingStatus = 'Unavailable';
        break;
      case 'ERROR':
        bookingStatus = 'Error — not submitted';
        break;
      case 'AMBIGUOUS':
      default:
        bookingStatus = 'Status unclear — review message';
        break;
    }
  }

  const savedConfirmed = state === 'SUBMITTED';

  const { emailState, emailLabel, emailDetail } = resolveEmailStatus(
    state,
    savedConfirmed,
    cleanText,
    meta,
    labeledEmailStatus,
  );

  return {
    state,
    rawOutput: output,
    bookingId,
    bookingStatus,
    duplicateStatusLabel,
    emailState,
    emailLabel,
    emailDetail,
    savedConfirmed,
  };
}
