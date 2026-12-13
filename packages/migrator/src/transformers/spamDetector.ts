import { UserRole } from '@raingutters/shared';

export interface SpamDetectionInput {
  role: UserRole;
  firstName: string;
  lastName: string;
  username: string | null;
  phone: string | null;
  orderCount: number;
  deliveryCount: number;
}

export interface SpamDetectionResult {
  isSuspectedSpam: boolean;
  reason: string | null;
}

const URL_OR_HTML_RE = /(https?:\/\/|<a\s|<script|href=|www\.|[a-z0-9-]+\.[a-z]{2,}\/)/i;
const RADMON_PHONE_RE = /^#?radmon/i;
const LEGACY_DOMAIN_SPAM_RE = /raingutterschicago\.com/i;

/**
 * Conservatively identifies automated storefront signup spam accounts.
 * Accounts with any order or delivery history or internal staff roles are
 * never quarantined.
 */
export function detectSpamUser(
  input: SpamDetectionInput,
): SpamDetectionResult {
  if (input.role !== UserRole.CUSTOMER) {
    return { isSuspectedSpam: false, reason: null };
  }
  if (input.orderCount > 0 || input.deliveryCount > 0) {
    return { isSuspectedSpam: false, reason: null };
  }

  if (input.phone && RADMON_PHONE_RE.test(input.phone.trim())) {
    return { isSuspectedSpam: true, reason: 'synthetic_radmon_phone' };
  }

  const textFields = [input.firstName, input.lastName, input.username ?? ''];
  for (const field of textFields) {
    if (URL_OR_HTML_RE.test(field)) {
      return { isSuspectedSpam: true, reason: 'url_or_html_in_profile' };
    }
    if (LEGACY_DOMAIN_SPAM_RE.test(field)) {
      return { isSuspectedSpam: true, reason: 'domain_spam_in_profile' };
    }
  }

  return { isSuspectedSpam: false, reason: null };
}
