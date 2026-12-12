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

function hostnameOf(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Host names that are known to serve this app: the configured site domain (and its `www.` twin),
 * the Vercel deployment / branch / production domains, and local development.
 */
function trustedHostnames(): Set<string> {
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  const configured = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
  ];
  for (const value of configured) {
    const host = hostnameOf(value);
    if (!host) continue;
    const apex = host.replace(/^www\./, '');
    hosts.add(apex);
    hosts.add(`www.${apex}`);
  }
  return hosts;
}

let warnedUntrustedHost = false;

/**
 * Cached redirect index. Fails open: if the rules can't be loaded the site keeps serving pages
 * (using the last known rules, or none) instead of erroring or hanging.
 *
 * Rules are fetched from the request's own origin (so previews and local dev read their own
 * rules), but only when its host is one this app is known to run on. The Host header is
 * client-controlled; trusting it blindly would let a forged Host make the server load an
 * attacker's "rules" into this shared cache and redirect every visitor. Unknown hosts get no
 * CMS redirects (returns `null`).
 *
 * @param origin Origin of the current request.
 * @param waitUntil The request's `event.waitUntil`. Expired rules are refreshed in the background
 *   while the stale copy is served; serverless platforms (Vercel) suspend the instance once the
 *   response is sent, so an unregistered refresh stalls and times out on the next request.
 */
export async function getRedirectIndex(
  origin: string,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<RedirectIndex | null> {
  if (!trustedHostnames().has(hostnameOf(origin) ?? '')) {
    if (!warnedUntrustedHost) {
      warnedUntrustedHost = true;
      console.warn(
        `[redirects] skipping CMS redirects for untrusted host ${origin}; set NEXT_PUBLIC_SITE_URL to the site's domain`,
      );
    }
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
