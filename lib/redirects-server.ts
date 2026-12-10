import { revalidatePath } from 'next/cache';
import { connectToDatabase } from '@/lib/db';
import { REDIRECT_RULES_PATH } from '@/lib/redirect-rules-cache';
import { getSiteUrl } from '@/lib/site-url';
import {
  findRedirectLoop,
  isWildcardSource,
  normalizeRedirectDestination,
  normalizeRedirectSource,
  type RedirectRule,
} from '@/lib/redirects';
import { RedirectModel } from '@/models/Redirect';

type LeanRedirect = {
  _id: { toString(): string };
  source: string;
  destination: string;
  statusCode?: number;
  enabled?: boolean;
};

export function toRedirectRule(doc: LeanRedirect): RedirectRule {
  return {
    id: doc._id.toString(),
    source: doc.source,
    destination: doc.destination,
    statusCode: doc.statusCode === 302 ? 302 : 301,
    enabled: doc.enabled !== false,
  };
}

/** Load all redirect rules (enabled and disabled) from the database. */
export async function loadAllRedirectRules(): Promise<RedirectRule[]> {
  await connectToDatabase();
  const docs = (await RedirectModel.find({})
    .select('source destination statusCode enabled')
    .lean()) as unknown as LeanRedirect[];
  return docs.map(toRedirectRule);
}

/**
 * After any redirect rule changes: purge the cached rules route so `proxy.ts` picks up the new
 * rules (within its 60s reuse window). Call from a route handler, never during render.
 */
export function revalidateRedirectRules(): void {
  try {
    revalidatePath(REDIRECT_RULES_PATH);
  } catch (err) {
    console.warn('[redirects] could not purge cached rules', err);
  }
}

/** Count a redirect hit (best effort — never throws). */
export async function recordRedirectHit(id: string): Promise<void> {
  try {
    await connectToDatabase();
    await RedirectModel.updateOne({ _id: id }, { $inc: { hits: 1 }, $set: { lastHitAt: new Date() } });
  } catch (err) {
    console.warn('[redirects] could not record hit', err);
  }
}

/**
 * Point every exact redirect that currently lands on `oldTarget` at `newTarget` instead, so visitors
 * and Google take one hop rather than a chain (A → B → C becomes A → C).
 */
export async function flattenRedirectChains(oldTarget: string, newTarget: string): Promise<void> {
  if (!oldTarget || oldTarget === newTarget) return;
  await RedirectModel.updateMany(
    { destination: oldTarget, source: { $ne: newTarget } },
    { $set: { destination: newTarget } },
  );
}

/**
 * Called when a published page/blog moves from `oldPath` to `newPath` in the admin: keeps the old
 * URL working (and its search ranking) with a permanent redirect. Best effort — a failure here must
 * not fail the page save, so errors are logged and swallowed.
 */
export async function createAutoRedirectForMove(oldPath: string, newPath: string): Promise<void> {
  try {
    const from = normalizeRedirectSource(oldPath);
    const to = normalizeRedirectSource(newPath);
    if (!from.ok || !to.ok || from.value === to.value) return;

    await connectToDatabase();

    // The new URL is live now — any redirect away from it would hide the page (or loop back).
    await RedirectModel.deleteMany({ source: to.value });

    const candidate: RedirectRule = {
      id: 'auto',
      source: from.value,
      destination: to.value,
      statusCode: 301,
      enabled: true,
    };
    const existing = (await RedirectModel.findOne({ source: from.value }).lean()) as LeanRedirect | null;
    if (existing) candidate.id = existing._id.toString();

    const loop = findRedirectLoop(await loadAllRedirectRules(), candidate);
    if (loop) {
      console.warn(`[redirects] skipped auto redirect ${from.value} → ${to.value}: ${loop}`);
      return;
    }

    await RedirectModel.updateOne(
      { source: from.value },
      {
        $set: { destination: to.value, statusCode: 301, enabled: true },
        $setOnInsert: {
          origin: 'auto',
          note: `Created automatically when ${from.value} was renamed to ${to.value}.`,
          hits: 0,
        },
      },
      { upsert: true },
    );
    await flattenRedirectChains(from.value, to.value);
    revalidateRedirectRules();
  } catch (err) {
    console.warn('[redirects] auto redirect failed', err);
  }
}

export type RedirectInput = {
  source?: unknown;
  destination?: unknown;
  statusCode?: unknown;
  enabled?: unknown;
  note?: unknown;
};

export type PreparedRedirect = {
  source: string;
  destination: string;
  statusCode: 301 | 302;
  enabled: boolean;
  note: string;
};

/**
 * Validate an admin-submitted redirect against the normalization rules, duplicates and loops.
 * `rules` is the current rule set; `selfId` is the redirect being edited (omit when creating).
 */
export function prepareRedirect(
  input: RedirectInput,
  rules: RedirectRule[],
  selfId?: string,
): { ok: true; value: PreparedRedirect } | { ok: false; error: string; status: number } {
  const source = normalizeRedirectSource(String(input.source ?? ''));
  if (!source.ok) return { ok: false, error: source.error, status: 400 };

  const destination = normalizeRedirectDestination(String(input.destination ?? ''), {
    wildcardSource: isWildcardSource(source.value),
    siteOrigin: getSiteUrl(),
  });
  if (!destination.ok) return { ok: false, error: destination.error, status: 400 };

  const duplicate = rules.find((r) => r.source === source.value && r.id !== selfId);
  if (duplicate) {
    return { ok: false, error: `A redirect for ${source.value} already exists.`, status: 409 };
  }

  const statusCode = Number(input.statusCode) === 302 ? 302 : 301;
  const enabled = input.enabled === undefined ? true : input.enabled !== false && input.enabled !== 'false';

  if (enabled) {
    const loop = findRedirectLoop(rules, {
      id: selfId ?? '__new__',
      source: source.value,
      destination: destination.value,
      statusCode,
      enabled: true,
    });
    if (loop) return { ok: false, error: loop, status: 400 };
  }

  return {
    ok: true,
    value: {
      source: source.value,
      destination: destination.value,
      statusCode,
      enabled,
      note: String(input.note ?? '').trim().slice(0, 500),
    },
  };
}
