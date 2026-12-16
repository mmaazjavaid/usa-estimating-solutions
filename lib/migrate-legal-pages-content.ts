import {
  LEGACY_LEGAL_ADDRESS,
  LEGAL_ADDRESS,
  LEGAL_CONTENT_VERSION,
  LEGAL_PAGE_SEEDS,
} from '@/lib/cms-legal-pages-seed';
import { PageModel } from '@/models/Page';

type LegalPageDoc = {
  _id: unknown;
  sections?: { type?: string; data?: Record<string, unknown> }[];
};

/**
 * Legal pages are seeded once and then owned by the admin, so changes to the default copy never
 * reach pages that already exist. This applies targeted in-place fixes instead, leaving the rest of
 * any admin edits untouched, and records `legalContentVersion` so each fix runs only once per page.
 *
 * v1: business address changed from Brooklyn, NY to Sheridan, WY.
 */
export async function migrateLegalPagesContent(): Promise<void> {
  const pages = (await PageModel.find({
    slug: { $in: LEGAL_PAGE_SEEDS.map((def) => def.slug) },
    $or: [
      { legalContentVersion: { $exists: false } },
      { legalContentVersion: { $lt: LEGAL_CONTENT_VERSION } },
    ],
  })
    .select('sections')
    .lean()) as unknown as LegalPageDoc[];

  for (const page of pages) {
    const sections = (page.sections ?? []).map((section) => {
      const content = section.data?.content;
      if (section.type !== 'site_rich_content' || typeof content !== 'string') {
        return section;
      }
      return {
        ...section,
        data: { ...section.data, content: content.split(LEGACY_LEGAL_ADDRESS).join(LEGAL_ADDRESS) },
      };
    });

    await PageModel.updateOne(
      { _id: page._id },
      { $set: { sections, legalContentVersion: LEGAL_CONTENT_VERSION } },
    );
  }
}
