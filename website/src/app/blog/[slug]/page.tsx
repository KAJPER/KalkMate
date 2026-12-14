import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { BlogCta, BlogHero, PostCard, TagLink, jsonLd } from "@/components/blog/BlogBits";
import { renderBlogMarkdown } from "@/components/blog/renderMarkdown";
import { allPublished, formatPlDate, getPublishedBySlug, relatedPosts, DEFAULT_AUTHOR } from "@/lib/blog";
import { ogImages } from "@/lib/seo";
import { siteUrlFromHost } from "@/lib/i18n";

// Wpis bloga. Dynamiczny (jak cala witryna — root layout czyta headers()),
// dane z SQLite; nieopublikowany/zaplanowany/nieistniejacy -> 404.

type Props = { params: Promise<{ slug: string }> };

function absUrl(siteUrl: string, u: string): string {
  return u.startsWith("/") ? `${siteUrl}${u}` : u;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedBySlug(slug);
  if (!post) return { title: "Nie znaleziono wpisu", robots: { index: false, follow: false } };
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/blog/${post.slug}`;
  const title = post.title.length <= 52 ? `${post.title} | KalkMate` : post.title;
  const images = post.coverImage
    ? [{ url: absUrl(siteUrl, post.coverImage), width: 1200, height: 630, alt: post.coverAlt || post.title }]
    : ogImages;
  return {
    title: { absolute: title },
    description: post.description,
    authors: [{ name: post.author }],
    keywords: post.tags,
    alternates: { canonical: post.canonical || url, types: { "application/rss+xml": `${siteUrl}/blog/rss.xml` } },
    openGraph: {
      type: "article",
      title: post.title,
      description: post.description,
      url,
      siteName: "KalkMate",
      locale: "pl_PL",
      images,
      publishedTime: post.publishedAt || undefined,
      modifiedTime: post.updatedAt,
      authors: [post.author],
      tags: post.tags,
    },
    twitter: { card: "summary_large_image", title: post.title, description: post.description, images: images.map((i) => i.url) },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getPublishedBySlug(slug);
  if (!post) notFound();
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/blog/${post.slug}`;

  const { body, toc } = renderBlogMarkdown(post.content);
  const all = await allPublished();
  const related = relatedPosts(post, all, 3);
  const showToc = toc.filter((t) => t.level === 2).length >= 3 || (post.readingMinutes >= 5 && toc.length >= 2);
  const updated =
    post.updatedAt.slice(0, 10) > (post.publishedAt || "").slice(0, 10) ? formatPlDate(post.updatedAt) : "";
  const authorIsOrg = post.author === DEFAULT_AUTHOR;

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#post`,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        headline: post.title.slice(0, 110),
        description: post.description,
        image: post.coverImage ? [absUrl(siteUrl, post.coverImage)] : undefined,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        inLanguage: "pl-PL",
        keywords: post.tags.join(", ") || undefined,
        wordCount: Math.round(post.content.split(/\s+/).filter(Boolean).length),
        author: { "@type": authorIsOrg ? "Organization" : "Person", name: post.author, url: authorIsOrg ? siteUrl : undefined },
        publisher: {
          "@type": "Organization",
          name: "KalkMate",
          url: siteUrl,
          logo: { "@type": "ImageObject", url: `${siteUrl}/web-app-manifest-512x512.png` },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Strona główna", item: `${siteUrl}/` },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${siteUrl}/blog` },
          { "@type": "ListItem", position: 3, name: post.title, item: url },
        ],
      },
    ],
  };

  const tocList = (
    <ol className="space-y-1.5">
      {toc.map((t) => (
        <li key={t.id} className={t.level === 3 ? "pl-4" : undefined}>
          <a
            href={`#${t.id}`}
            className={`block leading-snug hover:text-[#D8FF3D] transition-colors ${
              t.level === 3 ? "text-[13px] text-[#F2EDE3]/50" : "text-[14px] text-[#F2EDE3]/75"
            }`}
          >
            {t.text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      <Navigation lang="pl" switchPath="/blog" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />

      <BlogHero eyebrow="[ blog ]">
        <nav aria-label="Okruszki" className="km-mono-eyebrow text-[#F2EDE3]/50 mt-6 flex flex-wrap gap-x-2">
          <Link href="/" className="hover:text-[#D8FF3D]">Strona główna</Link>
          <span aria-hidden="true">/</span>
          <Link href="/blog" className="hover:text-[#D8FF3D]">Blog</Link>
          <span aria-hidden="true">/</span>
          <span className="text-[#F2EDE3]/80 truncate max-w-[60vw]" aria-current="page">{post.title}</span>
        </nav>
        <h1 className="km-display text-[clamp(38px,6vw,84px)] mt-5 leading-[1] text-[#F2EDE3] break-words max-w-4xl">
          {post.title}
        </h1>
        <p className="mt-6 text-[17px] leading-[1.6] text-[#F2EDE3]/70 max-w-3xl">{post.description}</p>
        <p className="mt-6 km-mono-eyebrow text-[#F2EDE3]/55 flex flex-wrap gap-x-4 gap-y-1">
          <span>{post.author}</span>
          <time dateTime={post.publishedAt || undefined}>{formatPlDate(post.publishedAt)}</time>
          {updated && <span>Zaktualizowano: <time dateTime={post.updatedAt}>{updated}</time></span>}
          <span>{post.readingMinutes} min czytania</span>
        </p>
        {post.tags.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            {post.tags.map((t) => <TagLink key={t} tag={t} />)}
          </div>
        )}
      </BlogHero>

      <div className="max-w-6xl mx-auto px-5 lg:px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-10 lg:gap-14">
        <aside className="lg:order-first order-first">
          {showToc && (
            <>
              <details className="lg:hidden border border-[rgba(242,237,227,0.15)] p-4">
                <summary className="km-mono-eyebrow text-[#D8FF3D] cursor-pointer">Spis treści</summary>
                <div className="mt-3">{tocList}</div>
              </details>
              <nav aria-label="Spis treści" className="hidden lg:block lg:sticky lg:top-24">
                <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">Spis treści</p>
                {tocList}
              </nav>
            </>
          )}
        </aside>

        <main className="min-w-0 max-w-3xl">
          {post.coverImage && (
            <figure className="mb-10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.coverImage}
                alt={post.coverAlt || post.title}
                width={1200}
                height={630}
                fetchPriority="high"
                decoding="async"
                className="w-full h-auto aspect-[1200/630] object-cover border border-[rgba(242,237,227,0.12)]"
              />
            </figure>
          )}
          <article className="km-prose">{body}</article>

          <p className="mt-10 text-[13px] leading-[1.6] text-[#F2EDE3]/45 border-t border-[rgba(242,237,227,0.10)] pt-5">
            Treści na blogu mają charakter edukacyjny i nie gwarantują wyniku egzaminu. Rozwiązania generowane przez AI
            mogą zawierać błędy — zawsze sprawdzaj je z podręcznikiem lub nauczycielem. KalkMate służy do nauki;
            korzystanie z urządzeń elektronicznych podczas egzaminu maturalnego jest niedozwolone.
          </p>

          <div className="mt-10"><BlogCta /></div>
        </main>
      </div>

      {related.length > 0 && (
        <section className="max-w-6xl mx-auto px-5 lg:px-6 pb-16" aria-labelledby="powiazane">
          <h2 id="powiazane" className="km-display text-[clamp(28px,4vw,44px)] mb-6 text-[#F2EDE3]">
            Czytaj <span className="italic text-[#D8FF3D]">dalej</span>
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((p) => <PostCard key={p.id} post={p} />)}
          </div>
        </section>
      )}

      <Footer lang="pl" />
    </div>
  );
}
