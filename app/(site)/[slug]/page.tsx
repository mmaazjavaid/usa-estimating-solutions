import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies, draftMode } from 'next/headers';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { ScrollToTop } from '@/components/layout/scroll-to-top';
import { CTASection } from '@/components/home/cta-section';
import { ServiceTradesSection } from '@/components/services/service-trades-section';
import { CmsPageSections } from '@/components/cms/cms-section-renderer';
import { RawHeadTags } from '@/components/seo/raw-head-tags';
import {
  getPublishedServiceBySlug,
  getPublishedSubServices,
} from '@/lib/cms';
import {
  buildDynamicPageMetadataFromDoc,
  loadDynamicCmsPageBySlug,
  normalizeSectionsInput,
} from '@/lib/cms-pages';
import { coerceTradeHeroSections } from '@/lib/coerce-trade-cms-sections';
import { getAdminCookieName, verifyAdminToken } from '@/lib/auth';
import type { CmsPageSection } from '@/lib/cms-sections/types';

type PageProps = {
  params: Promise<{ slug: string }>;
};

/** Pages render on first visit and are then served from cache until an admin edit purges it. */
export function generateStaticParams() {
  return [];
}

/**
 * Draft preview for admins: `/api/admin/preview` turns on Next draft mode, which bypasses the page
 * cache for that browser only. The admin session is still checked here, so the draft-mode cookie on
 * its own never reveals unpublished pages. Normal visitors never reach `cookies()`, which keeps
 * this route cacheable.
 *
 * `cache()` keeps `cookies()` + JWT verify to a single execution per request — `generateMetadata`
 * and the page body would otherwise both run it.
 */
const getAdminPreviewSession = cache(async (): Promise<boolean> => {
  const { isEnabled } = await draftMode();
  if (!isEnabled) {
    return false;
  }
  try {
    const jar = await cookies();
    const token = jar.get(getAdminCookieName())?.value;
    if (!token) {
      return false;
    }
    await verifyAdminToken(token);
    return true;
  } catch {
    return false;
  }
});

/**
 * Single Mongo read per request covering both `generateMetadata` and the page body.
 * We always read with `allowDraft: true` so we can derive the unpublished-404 decision locally
 * (avoiding a second `findOne`), but still hide unpublished pages from non-preview viewers.
 */
const loadSlugPage = cache(async (slug: string) => {
  return loadDynamicCmsPageBySlug(slug, { allowDraft: true });
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const preview = await getAdminPreviewSession();
  const cmsPage = await loadSlugPage(slug);
  const isPublished = !cmsPage || cmsPage.status !== 'unpublished';
  const visibleCmsPage = preview || isPublished ? cmsPage : null;

  if (visibleCmsPage && (visibleCmsPage.renderMode ?? 'seo_only') === 'dynamic') {
    return buildDynamicPageMetadataFromDoc(visibleCmsPage);
  }

  if (!preview && cmsPage && !isPublished) {
    notFound();
  }

  const service = await getPublishedServiceBySlug(slug);

  if (service) {
    const imageUrl = normalizeImageUrl(service.metaImage || service.image);
    const keywords = [
      ...extractKeywords(service.headerMetaTags),
      ...extractKeywords(service.footerMetaTags),
    ];

    return {
      title: service.metaTitle || service.name,
      description: service.metaDescription || service.shortDescription || '',
      keywords: keywords.length > 0 ? keywords : undefined,
      alternates: {
        canonical: service.path || `/${service.slug}`,
      },
      openGraph: {
        title: service.metaTitle || service.name,
        description: service.metaDescription || service.shortDescription || '',
        images: imageUrl ? [{ url: imageUrl, alt: service.imageAlt || service.name }] : [],
      },
      twitter: {
        card: imageUrl ? 'summary_large_image' : 'summary',
        title: service.metaTitle || service.name,
        description: service.metaDescription || service.shortDescription || '',
        images: imageUrl ? [imageUrl] : [],
      },
      robots:
        service.indexStatus === 'noindex'
          ? { index: false, follow: false }
          : { index: true, follow: true },
    };
  }

  return {};
}

export default async function DynamicServicePage({ params }: PageProps) {
  const { slug } = await params;
  const preview = await getAdminPreviewSession();
  const cmsPage = await loadSlugPage(slug);
  const isPublished = !cmsPage || cmsPage.status !== 'unpublished';
  const visibleCmsPage = preview || isPublished ? cmsPage : null;

  if (visibleCmsPage && (visibleCmsPage.renderMode ?? 'seo_only') === 'dynamic') {
    const sectionListRaw = normalizeSectionsInput(
      (visibleCmsPage.sections ?? []) as CmsPageSection[],
    );
    const placement = String((visibleCmsPage as { placement?: string }).placement ?? '').trim();
    const breadcrumbCurrent = String((visibleCmsPage as { name?: string }).name ?? '').trim() || slug;
    const sectionList =
      placement === 'services'
        ? coerceServiceMarketingHeroSections(sectionListRaw, breadcrumbCurrent)
        : placement === 'trades'
          ? coerceTradeHeroSections(sectionListRaw, breadcrumbCurrent)
          : sectionListRaw;

    return (
      <>
        <RawHeadTags html={visibleCmsPage.headerMetaTags} />
        <Header />
        <main className="pt-20">
          {preview && visibleCmsPage.status === 'unpublished' ? (
            <div className="bg-amber-900/40 px-4 py-2 text-center text-xs text-amber-100">
              Draft preview — this page is not published.
            </div>
          ) : null}
          <CmsPageSections sections={sectionList} />
        </main>
        <Footer />
        <ScrollToTop />
        <RawHeadTags html={visibleCmsPage.footerMetaTags} />
      </>
    );
  }

  if (!preview && cmsPage && !isPublished) {
    notFound();
  }

  const service = await getPublishedServiceBySlug(slug);

  if (service) {
    const subServices = await getPublishedSubServices(service._id.toString());
    const serviceImageUrl = normalizeImageUrl(service.image);

    return (
      <>
        <RawHeadTags html={service.headerMetaTags} />
        <Header />
        <main className="pt-20">
          <section className="bg-black text-white">
            <section className="relative overflow-hidden px-6 pb-16 pt-6 md:px-12 lg:px-20">
              <nav className="mb-16 text-sm text-[#d9d9d9]/60">
                <Link href="/services">Services</Link>
                <span className="mx-2">{'>'}</span>
                <span>{service.name}</span>
              </nav>

              <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
                <div className="max-w-2xl">
                  <h1 className="mb-6 text-4xl font-bold leading-tight md:text-5xl">
                    {service.name}
                  </h1>
                  <p className="text-sm leading-relaxed text-[#d9d9d9]/75 md:text-base">
                    {service.shortDescription ||
                      'Service details will be updated soon.'}
                  </p>
                </div>

                <div className="flex justify-center lg:justify-end">
                  {serviceImageUrl ? (
                    <img
                      src={serviceImageUrl}
                      alt={service.imageAlt?.trim() || service.name}
                      className="h-auto w-full max-w-[700px] rounded-xl border border-white/20"
                      loading="eager"
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="h-[360px] w-full max-w-[700px] rounded-xl border border-white/20 bg-white/[0.03]" />
                  )}
                </div>
              </div>
            </section>

            {subServices.length > 0 ? (
              <section className="px-6 py-16 md:px-12 lg:px-20">
                <h2 className="mb-8 text-center text-3xl font-bold md:text-4xl">
                  Sub-Services
                </h2>
                <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-2">
                  {subServices.map((subService) => (
                    <article
                      key={subService._id.toString()}
                      className="rounded-lg border border-white/20 bg-white/[0.03] p-5"
                    >
                      <h3 className="text-xl font-semibold">{subService.name}</h3>
                      <p className="mt-2 text-sm text-white/70">
                        {subService.shortDescription ||
                          'Sub-service details are available on request.'}
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="px-6 md:px-12 lg:px-20">
              <ServiceTradesSection />
            </section>
          </section>
          <CTASection variant="dark" />
        </main>
        <Footer />
        <ScrollToTop />
        <RawHeadTags html={service.footerMetaTags} />
      </>
    );
  }

  notFound();
}

function coerceServiceMarketingHeroSections(sections: CmsPageSection[], breadcrumbCurrent: string): CmsPageSection[] {
  return sections.map((section) => {
    if (section.type !== 'site_hero') {
      return section;
    }

    const d =
      section.data && typeof section.data === 'object' && !Array.isArray(section.data)
        ? (section.data as Record<string, unknown>)
        : {};

    const headlineHtml = String(d.headline ?? '').trim() || breadcrumbCurrent;
    const intro = String(d.subtitle ?? '').trim();
    const imageSrc = String(d.imageSrc ?? '').trim() || '/images/cityscape.png';
    const imageAlt =
      String(d.imageAlt ?? '').trim() ||
      'City skyline illustration representing construction and urban development';

    return {
      ...section,
      type: 'site_service_marketing_hero',
      data: {
        breadcrumbParentHref: '/services',
        breadcrumbParentLabel: 'Services',
        breadcrumbCurrent,
        headlineHtml,
        intro: intro || undefined,
        layout: 'marketing_split',
        rightVisual: 'image',
        imageSrc,
        imageAlt,
      },
    } as CmsPageSection;
  });
}

function extractKeywords(tags: string): string[] {
  if (!tags) {
    return [];
  }

  return tags
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeImageUrl(value?: string): string {
  const raw = value?.trim().replace(/^['"]|['"]$/g, '') || '';
  if (!raw) {
    return '';
  }

  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('/')) {
    return raw;
  }

  if (raw.startsWith('www.')) {
    return `https://${raw}`;
  }

  return raw;
}
