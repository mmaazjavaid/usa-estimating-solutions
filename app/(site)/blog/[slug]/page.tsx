import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { ScrollToTop } from '@/components/layout/scroll-to-top';
import { getBlogMetadata, getPublishedBlogBySlug } from '@/lib/blogs';
import { stripClassAttributes, stripUnsafeHtml } from '@/lib/cms-rich-html';

type PageProps = {
  params: Promise<{ slug: string }>;
};

/** Pages render on first visit and are then served from cache until an admin edit purges it. */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const blog = await getPublishedBlogBySlug(slug);
  if (!blog) {
    return {};
  }

  return getBlogMetadata(blog);
}

export default async function BlogDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const blog = await getPublishedBlogBySlug(slug);

  if (!blog) {
    notFound();
  }

  return (
    <>
      <Header />
      <main className="bg-black pt-24 text-white">
        <article className="mx-auto max-w-5xl px-6 py-14 md:py-20">
          <div className="mb-8 text-sm text-white/60">
            <Link href="/blog" className="hover:underline">
              Blogs
            </Link>{' '}
            {'>'} <span>{blog.title}</span>
          </div>

          <p className="text-xs uppercase tracking-wide text-white/60">
            {blog.category} - {new Date(blog.publishedDate).toLocaleDateString()}
          </p>
          <h1 className="mt-3 text-4xl font-bold leading-tight md:text-5xl">
            {blog.title}
          </h1>

          {blog.featuredImage ? (
            <div className="mt-8 overflow-hidden rounded-2xl border border-white/20">
              <img
                src={blog.featuredImage}
                alt={blog.title}
                className="h-auto w-full object-cover"
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
              />
            </div>
          ) : null}

          <div
            className="cms-rich-content cms-rich-content--blog mt-10 text-base text-white/85 md:text-lg"
            dangerouslySetInnerHTML={{ __html: stripClassAttributes(stripUnsafeHtml(blog.body)) }}
          />
        </article>
      </main>
      <Footer />
      <ScrollToTop />
    </>
  );
}
