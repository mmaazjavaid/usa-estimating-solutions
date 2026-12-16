import {
  LAST_UPDATED,
  LEGACY_LAST_UPDATED,
  LEGACY_LEGAL_ADDRESS,
  LEGAL_ADDRESS,
  LEGAL_CONTENT_VERSION,
  LEGAL_PAGE_SEEDS,
  LEGAL_SMS_SECTIONS,
} from '@/lib/cms-legal-pages-seed';
import { PageModel } from '@/models/Page';

type LegalSection = { type?: string; data?: Record<string, unknown> };

type LegalPageDoc = {
  _id: unknown;
  slug?: string;
  legalContentVersion?: number;
  sections?: LegalSection[];
};

/** One in-place change to a page's rich-content HTML, applied once when the page is below `version`. */
type ContentStep = { version: number; apply: (html: string, slug: string) => string };

/** Fallback heading when the owner renamed/renumbered "Contact Us": the section is appended unnumbered. */
const UNNUMBERED_SMS_HEADINGS: Record<string, string> = {
  'privacy-policy': 'SMS / Text Messaging',
  'terms-and-conditions': 'SMS Messaging Terms',
};

const CONTENT_STEPS: ContentStep[] = [
  {
    version: 1,
    apply: (html) => html.split(LEGACY_LEGAL_ADDRESS).join(LEGAL_ADDRESS),
  },
  {
    version: 2,
    apply: (html, slug) => {
      const sms = LEGAL_SMS_SECTIONS[slug];
      if (!sms) {
        return html;
      }
      let next = html.split(`Last updated: ${LEGACY_LAST_UPDATED}`).join(`Last updated: ${LAST_UPDATED}`);
      if (next.includes(sms.contactBefore)) {
        next = next.replace(
          sms.contactBefore,
          `${sms.html(sms.numberedHeading)}\n\n${sms.contactAfter}`,
        );
      } else {
        next = `${next}\n\n${sms.html(UNNUMBERED_SMS_HEADINGS[slug] ?? sms.numberedHeading)}`;
      }
      return next;
    },
  },
];

/**
 * Applies the content steps a page has not had yet to its rich-content sections. Pure, so the
 * migration logic can be checked without a database.
 */
export function applyLegalContentSteps(
  sections: LegalSection[],
  slug: string,
  fromVersion: number,
): LegalSection[] {
  const pending = CONTENT_STEPS.filter((step) => step.version > fromVersion);
  if (pending.length === 0) {
    return sections;
  }
  return sections.map((section) => {
    const content = section.data?.content;
    if (section.type !== 'site_rich_content' || typeof content !== 'string') {
      return section;
    }
    const updated = pending.reduce((html, step) => step.apply(html, slug), content);
    return { ...section, data: { ...section.data, content: updated } };
  });
}

/**
 * Legal pages are seeded once and then owned by the admin, so changes to the default copy never
 * reach pages that already exist. This applies targeted in-place changes instead, leaving the rest
 * of any admin edits untouched, and records `legalContentVersion` so each step runs once per page.
 */
export async function migrateLegalPagesContent(): Promise<void> {
  const pages = (await PageModel.find({
    slug: { $in: LEGAL_PAGE_SEEDS.map((def) => def.slug) },
    $or: [
      { legalContentVersion: { $exists: false } },
      { legalContentVersion: { $lt: LEGAL_CONTENT_VERSION } },
    ],
  })
    .select('slug sections legalContentVersion')
    .lean()) as unknown as LegalPageDoc[];

  for (const page of pages) {
    const sections = applyLegalContentSteps(
      page.sections ?? [],
      String(page.slug ?? ''),
      page.legalContentVersion ?? 0,
    );

    await PageModel.updateOne(
      { _id: page._id },
      { $set: { sections, legalContentVersion: LEGAL_CONTENT_VERSION } },
    );
  }
}
