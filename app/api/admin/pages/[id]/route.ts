import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-guard';
import { revalidatePublicSite } from '@/lib/cms-revalidate';
import { connectToDatabase } from '@/lib/db';
import { PageModel } from '@/models/Page';
import {
  sanitizePagePatch,
  validateAndFinalizePagePatch,
} from '@/lib/admin-page-update';
import { migrateLegacyCmsSection } from '@/lib/cms-sections/legacy-map';
import { syncChildTradeInParents } from '@/lib/parent-trade-sync';
import { createAutoRedirectForMove } from '@/lib/redirects-server';

type Params = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Params) {
  const auth = await requireAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  await connectToDatabase();
  const { id } = await params;
  const raw = await PageModel.findById(id).lean();

  if (!raw) {
    return NextResponse.json({ message: 'Page not found.' }, { status: 404 });
  }

  const sections = Array.isArray(raw.sections)
    ? raw.sections.map((s: { key?: string; type?: string; order?: number; data?: unknown }) =>
        migrateLegacyCmsSection({
          key: String(s.key || ''),
          type: String(s.type || ''),
          order: typeof s.order === 'number' ? s.order : 0,
          data:
            s.data && typeof s.data === 'object' && !Array.isArray(s.data)
              ? (s.data as Record<string, unknown>)
              : {},
        }),
      )
    : raw.sections;

  const data = { ...raw, sections };

  return NextResponse.json({ data });
}

export async function PATCH(request: Request, { params }: Params) {
  const auth = await requireAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  const raw = (await request.json()) as Record<string, unknown>;
  const patch = sanitizePagePatch(raw);
  const { id } = await params;

  await connectToDatabase();
  const existing = await PageModel.findById(id).lean();

  if (!existing) {
    return NextResponse.json({ message: 'Page not found.' }, { status: 404 });
  }

  const finalized = await validateAndFinalizePagePatch({
    existing: {
      _id: existing._id,
      name: existing.name,
      slug: existing.slug,
      path: existing.path,
      renderMode: existing.renderMode,
      placement: (existing as { placement?: string }).placement,
    },
    patch,
  });

  if (!finalized.ok) {
    return NextResponse.json({ message: finalized.message }, { status: 400 });
  }

  if (Object.keys(finalized.update).length === 0) {
    return NextResponse.json({ data: existing });
  }

  const data = await PageModel.findByIdAndUpdate(id, finalized.update, {
    new: true,
  }).lean();

  if (!data) {
    return NextResponse.json({ message: 'Page not found.' }, { status: 404 });
  }

  const ex = existing as Record<string, unknown>;
  const upd = data as Record<string, unknown>;
  const wasTrade = String(ex.placement ?? '') === 'trades';
  const isTrade = String(upd.placement ?? '') === 'trades';
  const oldPath = String(existing.path ?? '');
  const newPath = String((data as { path?: string }).path ?? '');

  // A live page moved to a new URL: keep the old URL (and its search ranking) working.
  const wasLiveDynamicPage = existing.renderMode === 'dynamic' && existing.status !== 'unpublished';
  if (wasLiveDynamicPage && upd.renderMode === 'dynamic' && oldPath && newPath && oldPath !== newPath) {
    await createAutoRedirectForMove(oldPath, newPath);
  }

  if (wasTrade || isTrade) {
    // Awaited so the parent trade page is updated before the cache purge below; otherwise a visit
    // in between could cache the old parent listing. Best effort: the page itself is already saved.
    try {
      await syncChildTradeInParents({
        childPath: newPath,
        previousChildPath: oldPath !== newPath ? oldPath : undefined,
        childName: String(upd.name ?? ''),
        childDescription: String(upd.parentTradeDescription ?? ''),
        oldTradeLocation: String(ex.tradeLocation ?? 'independent'),
        oldParentTrade: (ex.parentTrade as string | null) ?? null,
        newTradeLocation: String(upd.tradeLocation ?? 'independent'),
        newParentTrade: (upd.parentTrade as string | null) ?? null,
      });
    } catch (err) {
      console.error('[pages] parent trade sync failed', err);
    }
  }

  revalidatePublicSite();

  return NextResponse.json({ data });
}

export async function DELETE(_: Request, { params }: Params) {
  const auth = await requireAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  await connectToDatabase();
  const data = await PageModel.findByIdAndDelete(id).lean();

  if (!data) {
    return NextResponse.json({ message: 'Page not found.' }, { status: 404 });
  }

  revalidatePublicSite();

  return NextResponse.json({ ok: true });
}
