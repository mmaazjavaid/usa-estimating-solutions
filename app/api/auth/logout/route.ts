import { cookies, draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAdminCookieName } from '@/lib/auth';

export async function POST() {
  const cookieStore = await cookies();
  cookieStore.delete(getAdminCookieName());
  // End any draft preview so this browser goes back to the cached public pages.
  (await draftMode()).disable();
  return NextResponse.json({ ok: true });
}
