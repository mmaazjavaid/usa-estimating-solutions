import Link from 'next/link';
import { ensureBaseCmsRecords } from '@/lib/cms';
import { LEGAL_PAGE_SEEDS } from '@/lib/cms-legal-pages-seed';
import { PageModel } from '@/models/Page';

type LegalPageRow = {
  _id: { toString(): string };
  name: string;
  slug: string;
  path: string;
  status: 'published' | 'unpublished';
  updatedAt?: Date;
};

/**
 * Shortcut to the Privacy Policy and Terms & Conditions pages. They are regular dynamic CMS pages,
 * so editing happens in the shared page editor (`/admin/pages/[id]`). Auth is enforced by the
 * admin layout and `proxy.ts`.
 */
export const dynamic = 'force-dynamic';

export default async function AdminLegalPagesPage() {
  await ensureBaseCmsRecords();

  const pages = (await PageModel.find({
    $or: [
      { slug: { $in: LEGAL_PAGE_SEEDS.map((def) => def.slug) } },
      { path: { $in: LEGAL_PAGE_SEEDS.map((def) => def.path) } },
    ],
  })
    .select('name slug path status updatedAt')
    .lean()) as unknown as LegalPageRow[];

  const rows = LEGAL_PAGE_SEEDS.map((def) => ({
    def,
    page: pages.find((p) => p.slug === def.slug || p.path === def.path) ?? null,
  }));

  return (
    <section>
      <h1 className="text-2xl font-semibold">Legal Pages</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Edit the Privacy Policy and Terms &amp; Conditions linked in the website footer. Open a page,
        then change the text in its “Rich content” section, or its SEO title and description.
      </p>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {rows.map(({ def, page }) => (
          <div key={def.slug} className="rounded-lg border border-zinc-800 bg-zinc-900 p-5">
            <h2 className="text-lg font-medium">{page?.name ?? def.name}</h2>
            {page ? (
              <>
                <p className="mt-1 text-xs text-zinc-400">{page.path}</p>
                <p className="mt-3 text-sm text-zinc-400">
                  Status:{' '}
                  <span className={page.status === 'published' ? 'text-emerald-400' : 'text-amber-400'}>
                    {page.status}
                  </span>
                  {page.updatedAt ? (
                    <> · Last edited {new Date(page.updatedAt).toLocaleDateString('en-US')}</>
                  ) : null}
                </p>
                <div className="mt-4 flex gap-4 text-sm">
                  <Link
                    href={`/admin/pages/${page._id.toString()}`}
                    className="rounded-md bg-white px-4 py-2 font-medium text-black"
                  >
                    Edit content
                  </Link>
                  <Link href={page.path} target="_blank" className="self-center text-zinc-200 underline">
                    View on site
                  </Link>
                </div>
              </>
            ) : (
              <p className="mt-3 text-sm text-amber-400">
                This page was deleted, so its footer link shows a 404. It is recreated with the default
                text the next time the server restarts, or you can create a dynamic page at {def.path} in Pages.
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
