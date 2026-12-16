import type { Metadata } from 'next';
import { cache } from 'react';
import {
  DEFAULT_CONTACT,
  DEFAULT_PAGE_DEFINITIONS,
  DEFAULT_SERVICES,
} from '@/lib/cms-defaults';
import {
  HOME_PAGE_SECTIONS,
  HOME_SECTIONS_SCHEMA_VERSION,
} from '@/lib/cms-home-sections';
import {
  SERVICE_MARKETING_PAGES,
  SERVICE_MARKETING_SECTIONS_SCHEMA_VERSION,
  buildServiceMarketingSections,
} from '@/lib/cms-service-marketing-seed';
import {
  TRADES_DYNAMIC_PAGE_SEEDS,
  TRADES_SECTIONS_SCHEMA_VERSION,
} from '@/lib/cms-trades-pages-seed';
import { LEGAL_CONTENT_VERSION, LEGAL_PAGE_SEEDS } from '@/lib/cms-legal-pages-seed';
import { migrateLegalPagesContent } from '@/lib/migrate-legal-pages-content';
import { migrateLegacyTradesUrlsToRoot } from '@/lib/migrate-trades-urls-to-root';
import { migrateRenamedPageSlugs } from '@/lib/migrate-renamed-page-slugs';
import { connectToDatabase } from '@/lib/db';
import { ContactDataModel } from '@/models/ContactData';
import { AdminModel } from '@/models/Admin';
import { PageModel } from '@/models/Page';
import { ServiceModel } from '@/models/Service';
import { SubServiceModel } from '@/models/SubService';

type CmsBootstrapState = {
  seeded: boolean;
  promise: Promise<void> | null;
};

declare global {
  // eslint-disable-next-line no-var
  var cmsBootstrapState: CmsBootstrapState | undefined;
}

const globalWithCms = global as typeof global & {
  cmsBootstrapState?: CmsBootstrapState;
};

const cmsBootstrapState: CmsBootstrapState = globalWithCms.cmsBootstrapState ?? {
  seeded: false,
  promise: null,
};

if (!globalWithCms.cmsBootstrapState) {
  globalWithCms.cmsBootstrapState = cmsBootstrapState;
}

/** Legacy home CMS used `{}` per section — admin looked empty while the site used component defaults. */
function shouldApplyFullHomeSectionDefaults(sections: unknown): boolean {
  if (!Array.isArray(sections)) {
    return true;
  }
  const hero = sections.find(
    (s: { type?: string }) => s && (s as { type?: string }).type === 'site_hero',
  ) as { data?: Record<string, unknown> } | undefined;
  const d = hero?.data;
  if (!d || typeof d !== 'object') {
    return true;
  }
  return Object.keys(d).length === 0 || !String(d.subtitle ?? '').trim();
}

async function runCmsBootstrap() {
  await connectToDatabase();

  await migrateLegacyTradesUrlsToRoot();
  await migrateRenamedPageSlugs();

  if (process.env.ADMIN_EMAIL) {
    await AdminModel.updateOne(
      { email: process.env.ADMIN_EMAIL },
      { $setOnInsert: { email: process.env.ADMIN_EMAIL } },
      { upsert: true },
    );
  }

  await ContactDataModel.updateOne(
    {},
    { $setOnInsert: DEFAULT_CONTACT },
    { upsert: true },
  );

  for (const page of DEFAULT_PAGE_DEFINITIONS) {
    await PageModel.updateOne(
      { $or: [{ slug: page.slug }, { path: page.path }] },
      {
        $setOnInsert: {
          name: page.name,
          slug: page.slug,
          path: page.path,
          metaTitle: '',
          metaDescription: '',
        },
      },
      { upsert: true },
    );
  }

  const homePage = await PageModel.findOne({ path: '/' })
    .select('sections slug renderMode homeSectionsVersion')
    .lean() as {
    sections?: unknown;
    slug?: string;
    renderMode?: string;
    homeSectionsVersion?: number;
  } | null;

  if (homePage && homePage.homeSectionsVersion !== HOME_SECTIONS_SCHEMA_VERSION) {
    const sections = homePage.sections;
    const needsFullDefaults =
      !Array.isArray(sections) ||
      sections.length === 0 ||
      shouldApplyFullHomeSectionDefaults(sections);

    if (needsFullDefaults) {
      await PageModel.updateOne(
        { path: '/' },
        {
          $set: {
            renderMode: 'dynamic',
            sections: HOME_PAGE_SECTIONS,
            homeSectionsVersion: HOME_SECTIONS_SCHEMA_VERSION,
          },
        },
      );
    } else {
      await PageModel.updateOne(
        { path: '/' },
        { $set: { homeSectionsVersion: HOME_SECTIONS_SCHEMA_VERSION } },
      );
    }
  }

  // Migrate root slug "/" → "homepage" (avoids clashing with a separate /home page using slug "home").
  const rootSlugConflict = await PageModel.findOne({ slug: 'homepage' })
    .select('path')
    .lean();
  const rootSlug =
    !rootSlugConflict || rootSlugConflict.path === '/'
      ? 'homepage'
      : '__homepage';
  await PageModel.updateOne(
    { path: '/', slug: '/' },
    { $set: { slug: rootSlug } },
  );

  for (const def of SERVICE_MARKETING_PAGES) {
    const existing = (await PageModel.findOne({ path: def.path })
      .select('sections serviceMarketingSectionsVersion')
      .lean()) as {
      sections?: unknown;
      serviceMarketingSectionsVersion?: number;
    } | null;

    const sections = existing?.sections;
    const hasLegacyTemplate =
      Array.isArray(sections) &&
      sections.some(
        (s: { type?: string }) => s && (s as { type?: string }).type === 'site_service_page_template',
      );
    const empty = !Array.isArray(sections) || sections.length === 0;
    const version = existing?.serviceMarketingSectionsVersion ?? 0;
    const needsFullSeed = hasLegacyTemplate || empty;
    const needsVersionBump = version !== SERVICE_MARKETING_SECTIONS_SCHEMA_VERSION && !needsFullSeed;

    if (needsFullSeed) {
      await PageModel.updateOne(
        { path: def.path },
        {
          $set: {
            renderMode: 'dynamic',
            placement: 'services',
            sections: buildServiceMarketingSections(def.slug),
            serviceMarketingSectionsVersion: SERVICE_MARKETING_SECTIONS_SCHEMA_VERSION,
          },
        },
      );
    } else if (needsVersionBump) {
      await PageModel.updateOne(
        { path: def.path },
        { $set: { serviceMarketingSectionsVersion: SERVICE_MARKETING_SECTIONS_SCHEMA_VERSION } },
      );
    }
  }

  for (const def of TRADES_DYNAMIC_PAGE_SEEDS) {
    const existing = (await PageModel.findOne({ path: def.path })
      .select('sections tradesSectionsVersion')
      .lean()) as {
      sections?: unknown;
      tradesSectionsVersion?: number;
    } | null;

    const sections = existing?.sections;
    const empty = !Array.isArray(sections) || sections.length === 0;
    const version = existing?.tradesSectionsVersion ?? 0;
    const needsFullSeed = empty || version !== TRADES_SECTIONS_SCHEMA_VERSION;

    if (needsFullSeed) {
      await PageModel.updateOne(
        { path: def.path },
        {
          $set: {
            name: def.name,
            slug: def.slug,
            renderMode: 'dynamic',
            placement: 'trades',
            status: 'published',
            indexStatus: 'index',
            sections: def.sections,
            tradesSectionsVersion: TRADES_SECTIONS_SCHEMA_VERSION,
            metaTitle: def.metaTitle,
            metaDescription: def.metaDescription,
          },
        },
      );
    }
  }

  // Insert-only: once a legal page exists (even if renamed, unpublished or edited), the admin owns it.
  for (const def of LEGAL_PAGE_SEEDS) {
    await PageModel.updateOne(
      { $or: [{ slug: def.slug }, { path: def.path }] },
      {
        $setOnInsert: {
          name: def.name,
          slug: def.slug,
          path: def.path,
          renderMode: 'dynamic',
          placement: 'none',
          status: 'published',
          indexStatus: 'index',
          metaTitle: def.metaTitle,
          metaDescription: def.metaDescription,
          sections: def.sections,
          legalContentVersion: LEGAL_CONTENT_VERSION,
        },
      },
      { upsert: true },
    );
  }
  await migrateLegalPagesContent();

  for (const service of DEFAULT_SERVICES) {
    await ServiceModel.updateOne(
      { $or: [{ slug: service.slug }, { path: service.path }] },
      {
        $setOnInsert: {
          ...service,
          metaImage: service.image,
          metaTitle: service.name,
          metaDescription: service.shortDescription,
          indexStatus: 'index',
          status: 'published',
          displayInFooterMenu: false,
        },
      },
      { upsert: true },
    );
  }
}

export async function ensureBaseCmsRecords() {
  if (cmsBootstrapState.seeded) {
    return;
  }

  if (!cmsBootstrapState.promise) {
    cmsBootstrapState.promise = runCmsBootstrap()
      .then(() => {
        cmsBootstrapState.seeded = true;
      })
      .finally(() => {
        cmsBootstrapState.promise = null;
      });
  }

  await cmsBootstrapState.promise;
}

/**
 * Per-request memoization (React `cache`) keeps repeated reads inside a single render — most
 * importantly `generateMetadata` + the page body — from each issuing their own Mongo Atlas
 * round-trip. Across requests, pages are cached and purged by `revalidatePublicSite` on admin edits.
 */
export const getContactData = cache(async () => {
  await ensureBaseCmsRecords();
  const doc = await ContactDataModel.findOne().lean();
  return doc ?? DEFAULT_CONTACT;
});

export const getPublishedServices = cache(async () => {
  await ensureBaseCmsRecords();
  return await ServiceModel.find({ status: 'published' })
    .sort({ createdAt: -1 })
    .lean();
});

export const getFooterMenuServices = cache(async () => {
  await ensureBaseCmsRecords();
  return await ServiceModel.find({
    status: 'published',
    displayInFooterMenu: true,
  })
    .sort({ createdAt: -1 })
    .lean();
});

export const getPublishedServiceBySlug = cache(async (slug: string) => {
  await ensureBaseCmsRecords();
  return await ServiceModel.findOne({ slug, status: 'published' }).lean();
});

export const getPublishedSubServices = cache(async (serviceId: string) => {
  await connectToDatabase();
  return await SubServiceModel.find({
    serviceId,
    status: 'published',
  })
    .sort({ createdAt: -1 })
    .lean();
});

export const getPublishedSubServiceBySlug = cache(async (slug: string) => {
  await connectToDatabase();
  return await SubServiceModel.findOne({
    slug,
    status: 'published',
  })
    .populate('serviceId', 'name slug path')
    .lean();
});

/**
 * Metadata for static routes (`/about`, `/pricing`, …) from their SEO-only CMS record.
 *
 * Empty CMS fields fall back to `fallback`, and keys with no value are left out entirely: in Next,
 * returning `title: undefined` clears the inherited title, which shipped these pages to Google
 * with no <title> or meta description at all.
 */
export const getSeoMetadataByPath = cache(
  async (path: string, fallback?: { title?: string; description?: string }): Promise<Metadata | null> => {
    await ensureBaseCmsRecords();
    const page = await PageModel.findOne({ path }).lean();

    if (page?.status === 'unpublished') {
      return null;
    }

    const title = String(page?.metaTitle ?? '').trim() || fallback?.title;
    const description = String(page?.metaDescription ?? '').trim() || fallback?.description;

    const metadata: Metadata = {
      alternates: { canonical: path },
      robots:
        page?.indexStatus === 'noindex'
          ? { index: false, follow: false }
          : { index: true, follow: true },
    };
    if (title) {
      metadata.title = title;
      metadata.openGraph = { title, ...(description ? { description } : {}), url: path };
    }
    if (description) {
      metadata.description = description;
    }
    return metadata;
  },
);
