import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-guard';

/**
 * `GET /api/admin/preview?path=/some-page` — turns on Next draft mode for this browser and opens
 * the page. Draft mode skips the page cache, and `app/(site)/[slug]/page.tsx` then shows
 * unpublished drafts to a signed-in admin. Draft mode ends when the browser session ends or on
 * logout.
 */
export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.authorized) {
    return redirectTo('/login');
  }

  const path = sameSitePath(new URL(request.url).searchParams.get('path') ?? '');
  if (!path) {
    return NextResponse.json({ message: 'Invalid preview path.' }, { status: 400 });
  }

  (await draftMode()).enable();
  return redirectTo(path);
}

/**
 * Returns the normalized path if `raw` stays on this site, else `null`, so this route can't be
 * used as an open redirect. Parsing against a placeholder origin also catches tricks the URL
 * parser normalizes away, like `//host`, `/\host` or embedded tabs/newlines.
 */
function sameSitePath(raw: string): string | null {
  if (!raw.startsWith('/')) {
    return null;
  }
  const base = 'https://preview.invalid';
  let target: URL;
  try {
    target = new URL(raw, base);
  } catch {
    return null;
  }
  if (target.origin !== base) {
    return null;
  }
  return `${target.pathname}${target.search}${target.hash}`;
}

/** Relative redirect: correct behind any proxy or host name (apex, www, preview URLs). */
function redirectTo(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}
