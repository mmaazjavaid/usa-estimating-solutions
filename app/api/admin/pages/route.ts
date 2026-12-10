import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-guard';
import { ensureBaseCmsRecords } from '@/lib/cms';
import { revalidatePublicSite } from '@/lib/cms-revalidate';
import { connectToDatabase } from '@/lib/db';
import { PageModel } from '@/models/Page';
import { validateNewDynamicPage } from '@/lib/admin-page-update';
import { syncChildTradeInParents } from '@/lib/parent-trade-sync';

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  await ensureBaseCmsRecords();
  const data = await PageModel.find().sort({ path: 1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  const body = (await request.json()) as Record<string, unknown>;
  const validated = await validateNewDynamicPage(body);

  if (!validated.ok) {
    return NextResponse.json({ message: validated.message }, { status: 400 });
  }

  await ensureBaseCmsRecords();
  await connectToDatabase();
  const created = await PageModel.create(validated.doc);
  const data = created.toObject();

  const isTradePage = (data as { placement?: string }).placement === 'trades';
  if (isTradePage && data.tradeLocation === 'under_trade') {
    // Awaited so the parent trade page is updated before the cache purge below. Best effort: the
    // new page itself is already saved.
    try {
      await syncChildTradeInParents({
        childPath: String(data.path ?? ''),
        childName: String(data.name ?? ''),
        childDescription: String(data.parentTradeDescription ?? ''),
        oldTradeLocation: 'independent',
        oldParentTrade: null,
        newTradeLocation: 'under_trade',
        newParentTrade: (data.parentTrade as string | null) ?? null,
      });
    } catch (err) {
      console.error('[pages] parent trade sync failed', err);
    }
  }

  revalidatePublicSite();

  return NextResponse.json({ data }, { status: 201 });
}
