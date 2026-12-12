import {
  buildRedirectIndex,
  REDIRECT_STATUS_CODES,
  type RedirectIndex,
  type RedirectRule,
} from '@/lib/redirects';

/**
 * Redirect rules for `proxy.ts`, read over HTTP from a cached JSON route instead of MongoDB.
 *
 * The proxy runs before every page request. Querying MongoDB from it meant loading mongoose and
 * opening database connections in the proxy, which was about a third of the site's server CPU.
 * The JSON route is cached like a static page and purged when an admin changes a redirect
 * (`revalidateRedirectRules`), so a refresh here is a cheap cache read rather than a database query.
 *
 * Keep this module free of database and Node-only imports: it is bundled into the proxy.
 */

/** Served by `app/api/public/redirect-rules/route.ts` (outside the proxy matcher). */
export const REDIRECT_RULES_PATH = '/api/public/redirect-rules';

/** How long a proxy instance reuses its copy of the rules before re-reading the cached route. */
const CACHE_TTL_MS = 60_000;
/** After a failed load, wait this long before trying again. */
const ERROR_RETRY_MS = 10_000;
/** Never hold a page request longer than this waiting on the rules. */
const LOAD_TIMEOUT_MS = 2_500;

type Snapshot = { index: RedirectIndex; expiresAt: number };

const globalCache = globalThis as typeof globalThis & {
  redirectRulesCache?: { snapshot: Snapshot | null; loading: Promise<Snapshot> | null };
};
const cache = (globalCache.redirectRulesCache ??= { snapshot: null, loading: null });

function isRedirectRule(value: unknown): value is RedirectRule {
  const r = value as Partial<RedirectRule> | null;
  return (
    !!r &&
    typeof r.id === 'string' &&
    typeof r.source === 'string' &&
    typeof r.destination === 'string' &&
    REDIRECT_STATUS_CODES.includes(r.statusCode as (typeof REDIRECT_STATUS_CODES)[number]) &&
    typeof r.enabled === 'boolean'
  );
}

async function fetchRules(origin: string): Promise<RedirectRule[]> {
  const res = await fetch(new URL(REDIRECT_RULES_PATH, origin), {
    signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    // Freshness comes from the route's own cache and on-demand purge, not from Next's fetch cache.
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Redirect rules request failed with status ${res.status}`);
  }
  const body = (await res.json()) as { rules?: unknown };
  if (!Array.isArray(body.rules)) {
    throw new Error('Redirect rules response is malformed');
  }
  return body.rules.filter(isRedirectRule);
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function toOrigin(value: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).origin;
  } catch {
    return null; // Not a URL; the caller decides what that means.
  }
}

let warnedNoSiteUrl = false;

/**
 * Where to read the rules from. In production this is always the public site
 * (`NEXT_PUBLIC_SITE_URL`), never the incoming request's host:
 *  - the Host header is client-controlled, and a forged one could make the server load an
 *    attacker's "rules" into this shared cache and redirect every visitor;
 *  - platform-internal hosts, like Vercel's per-deployment URLs, sit behind a login page.
 * Local development and `next start` on localhost read from themselves.
 */
function rulesOrigin(requestOrigin: string): string | null {
  const local = toOrigin(requestOrigin);
  if (local && LOCAL_HOSTNAMES.has(new URL(local).hostname)) {
    return local;
  }
  const site = toOrigin(process.env.NEXT_PUBLIC_SITE_URL?.trim() ?? '');
  if (site) {
    return site;
  }
  if (!warnedNoSiteUrl) {
    warnedNoSiteUrl = true;
    console.warn('[redirects] NEXT_PUBLIC_SITE_URL is missing or invalid; CMS redirects are disabled');
  }
  return null;
}

/**
 * Cached redirect index. Fails open: if the rules can't be loaded the site keeps serving pages
 * (using the last known rules, or none) instead of erroring or hanging. Returns `null` when no
 * rules source is configured (see `rulesOrigin`).
 *
 * @param requestOrigin Origin of the current request.
 * @param waitUntil The request's `event.waitUntil`. Expired rules are refreshed in the background
 *   while the stale copy is served; serverless platforms (Vercel) suspend the instance once the
 *   response is sent, so an unregistered refresh stalls and times out on the next request.
 */
export async function getRedirectIndex(
  requestOrigin: string,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<RedirectIndex | null> {
  const origin = rulesOrigin(requestOrigin);
  if (!origin) {
    return null;
  }

  const now = Date.now();
  if (cache.snapshot && cache.snapshot.expiresAt > now) {
    return cache.snapshot.index;
  }
  if (!cache.loading) {
    cache.loading = fetchRules(origin)
      .then((rules) => {
        const snapshot = { index: buildRedirectIndex(rules), expiresAt: Date.now() + CACHE_TTL_MS };
        cache.snapshot = snapshot;
        return snapshot;
      })
      .catch((err) => {
        console.warn('[redirects] could not load rules', err);
        const fallback: Snapshot = {
          index: cache.snapshot?.index ?? buildRedirectIndex([]),
          expiresAt: Date.now() + ERROR_RETRY_MS,
        };
        cache.snapshot = fallback;
        return fallback;
      })
      .finally(() => {
        cache.loading = null;
      });
    waitUntil(cache.loading);
  }
  // Serve stale rules while a refresh is in flight; only the very first load waits.
  if (cache.snapshot) {
    return cache.snapshot.index;
  }
  return (await cache.loading).index;
}
