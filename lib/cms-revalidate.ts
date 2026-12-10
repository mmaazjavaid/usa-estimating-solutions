import { revalidatePath, revalidateTag } from 'next/cache';
import { CMS_SHELL_CACHE_TAG } from '@/lib/cms-shell-cache';

/**
 * Public pages are cached (ISR) and only re-rendered when content changes. Every page shares the
 * CMS-driven header and footer, and services, sub-services, trades and blogs are cross-linked, so
 * any admin edit can affect any page: purge the whole public site rather than guessing which
 * paths changed. Admin edits are rare, so the cost is a handful of re-renders on the next visits.
 *
 * Must be called from a route handler or server action (never during render).
 */
export function revalidatePublicSite(): void {
  try {
    // Every route under the root layout (all public pages, including cached 404s).
    revalidatePath('/', 'layout');
    // Metadata routes live outside the layout tree.
    revalidatePath('/sitemap.xml');
    // `unstable_cache` header/footer data. `expire: 0` = drop now, not stale-while-revalidate.
    revalidateTag(CMS_SHELL_CACHE_TAG, { expire: 0 });
  } catch (e) {
    console.warn('[cms-revalidate] public site', e);
  }
}
