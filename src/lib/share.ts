/**
 * Survey distribution utilities
 *
 * Generates shareable codes and URLs for pushed surveys.
 *
 * Production safety:
 * - If NEXT_PUBLIC_SURVEY_RESPONSE_BASE_URL is set, links are generated from it.
 * - If not set, fallback origin URLs are disabled in production unless
 *   NEXT_PUBLIC_ALLOW_FALLBACK_SHARE_URLS=true.
 */

/** Characters used for share codes - no ambiguous chars (0/O, 1/I/l) */
const SHARE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const RESPONSE_BASE_URL = process.env.NEXT_PUBLIC_SURVEY_RESPONSE_BASE_URL?.trim() || '';
const RESPONSE_PATH = process.env.NEXT_PUBLIC_SURVEY_RESPONSE_PATH?.trim() || '/s';
const ALLOW_FALLBACK_SHARE_URLS = process.env.NEXT_PUBLIC_ALLOW_FALLBACK_SHARE_URLS === 'true';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function normalizePath(path: string): string {
  const stripped = path.replace(/^\/+|\/+$/g, '');
  return stripped ? `/${stripped}` : '/s';
}

function normalizeBase(base: string): string {
  return base.replace(/\/+$/g, '');
}

/**
 * Generate a 6-character alphanumeric share code.
 * Uses crypto.getRandomValues for better randomness than Math.random.
 */
export function generateShareCode(): string {
  const array = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(array);
  } else {
    // Fallback for environments without crypto
    for (let i = 0; i < 6; i++) {
      array[i] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(array)
    .map((byte) => SHARE_CHARS[byte % SHARE_CHARS.length])
    .join('');
}

/**
 * Build a shareable survey URL from a share code.
 * Returns null when response links are not configured safely for production.
 */
export function buildShareUrl(code: string): string | null {
  const pathPrefix = normalizePath(RESPONSE_PATH);

  if (RESPONSE_BASE_URL) {
    return `${normalizeBase(RESPONSE_BASE_URL)}${pathPrefix}/${code}`;
  }

  if (ALLOW_FALLBACK_SHARE_URLS || !IS_PRODUCTION) {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `${normalizeBase(origin)}${pathPrefix}/${code}`;
  }

  return null;
}
