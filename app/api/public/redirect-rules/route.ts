import { NextResponse } from 'next/server';
import { loadAllRedirectRules } from '@/lib/redirects-server';

/**
 * Enabled redirect rules as JSON, for `proxy.ts` (see `lib/redirect-rules-cache.ts`).
 *
 * Cached like a static page and purged by `revalidateRedirectRules` whenever an admin changes a
 * redirect, so the proxy reads rules without touching MongoDB. Exposes only what the redirects
 * already reveal to any visitor (source, destination, status) plus the rule id used to count hits;
 * disabled rules, notes and hit counts stay private.
 */
export const dynamic = 'force-static';
export const revalidate = 86400;

export async function GET() {
  const rules = (await loadAllRedirectRules()).filter((rule) => rule.enabled);
  return NextResponse.json({ rules });
}
