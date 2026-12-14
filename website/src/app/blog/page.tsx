import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { BlogHero, PostCard, TagLink, jsonLd } from "@/components/blog/BlogBits";
import { allPublished, listPublished, tagCounts, tagSlug } from "@/lib/blog";
import { ogImages } from "@/lib/seo";
import { siteUrlFromHost } from "@/lib/i18n";

// Lista wpisow: /blog, /blog?tag=<slug>, /blog?page=N. Renderowanie dynamiczne
// (root layout czyta headers()) — wpisy z SQLite, bez cache'u, wiec publikacja
// z aplikacji admina jest widoczna od razu.

type SP = Promise<{ [k: string]: string | string[] | undefined }>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function params(sp: SP) {
  const s = await sp;
  const tag = (first(s.tag) || "").slice(0, 60);
  const page = Math.max(1, parseInt(first(s.page) || "1", 10) || 1);
  return { tag: tag ? tagSlug(tag) : "", page: Math.min(page, 1000) };
}

function listUrl(siteUrl: string, tag: string, page: number): string {
  const q = new URLSearchParams();
  if (tag) q.set("tag", tag);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return `${siteUrl}/blog${s ? `?${s}` : ""}`;
}

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const { tag, page } = await params(searchParams);
  const data = await listPublished({ tag, page });
  const title = tag
    ? `Wpisy z tagiem „${tag.replace(/-/g, " ")}” — blog KalkMate`
    : "Blog o maturze i nauce: matematyka, fizyka, chemia, biologia | KalkMate";
  const description =
    "Poradniki do matury z matematyki, fizyki, chemii i biologii: jak się uczyć, jak rozwiązywać zadania maturalne i jak mądrze korzystać z AI w nauce.";
  return {
    title,
    description,
    // Pusty blog / nieistniejaca strona -> bez indeksowania.
    robots: data.total === 0 ? { index: false, follow: true } : { index: true, follow: true },
    alternates: {
      canonical: listUrl(siteUrl, tag, data.page),
      types: { "application/rss+xml": `${siteUrl}/blog/rss.xml` },
    },
    openGraph: { images: ogImages, title, description, type: "website", locale: "pl_PL", url: listUrl(siteUrl, tag, data.page), siteName: "KalkMate" },
    twitter: { images: ogImages, card: "summary_large_image", title, description },
  };
}

export default async function BlogIndex({ searchParams }: { searchParams: SP }) {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const { tag, page } = await params(searchParams);
  const [data, all] = await Promise.all([listPublished({ tag, page }), allPublished()]);
  const tags = tagCounts(all);
  const activeTag = tags.find((t) => t.slug === tag);

  const pageHref = (p: number) => listUrl("", tag, p);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        name: "Blog KalkMate",
        url: `${siteUrl}/blog`,
        inLanguage: "pl-PL",
        publisher: { "@type": "Organization", name: "KalkMate", url: siteUrl },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Strona główna", item: `${siteUrl}/` },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${siteUrl}/blog` },
        ],
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      <Navigation lang="pl" switchPath="/blog" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />

      <BlogHero eyebrow="[ blog ] · matura bez stresu">
        <nav aria-label="Okruszki" className="km-mono-eyebrow text-[#F2EDE3]/50 mt-6">
          <Link href="/" className="hover:text-[#D8FF3D]">Strona główna</Link> <span aria-hidden="true">/</span> <span className="text-[#F2EDE3]/80">Blog</span>
        </nav>
        <h1 className="km-display text-[clamp(44px,7vw,104px)] mt-4 leading-[0.95] text-[#F2EDE3] break-words">
          {activeTag ? (
            <>
              {activeTag.tag}<span className="text-[#D8FF3D]">.</span>
            </>
          ) : (
            <>
              Blog o <span className="italic text-[#D8FF3D]">maturze</span> i nauce<span className="text-[#D8FF3D]">.</span>
            </>
          )}
        </h1>
        <p className="mt-6 text-[16px] leading-[1.65] text-[#F2EDE3]/65 max-w-2xl">
          Poradniki do matury z matematyki, fizyki, chemii i biologii: plany nauki, rozbiory zadań i praktyczne
          sposoby, jak uczyć się mądrzej — także z pomocą AI.
        </p>
      </BlogHero>

      <main className="max-w-6xl mx-auto px-5 lg:px-6 py-12 lg:py-16">
        {tags.length > 0 && (
          <nav aria-label="Tagi" className="flex flex-wrap gap-2 mb-10">
            <Link
              href="/blog"
              className={`km-mono-eyebrow px-2.5 py-1 border transition-colors ${
                !tag ? "bg-[#D8FF3D] text-[#0B0B0B] border-[#D8FF3D]" : "text-[#F2EDE3]/65 border-[rgba(242,237,227,0.18)] hover:border-[#D8FF3D]"
              }`}
            >
              Wszystkie
            </Link>
            {tags.map((t) => (
              <TagLink key={t.slug} tag={t.tag} active={t.slug === tag} />
            ))}
          </nav>
        )}

        {data.posts.length === 0 ? (
          <p className="text-[#F2EDE3]/65 text-[16px]">
            {tag ? "Brak wpisów z tym tagiem." : "Pierwsze wpisy już wkrótce."}{" "}
            <Link href="/" className="text-[#D8FF3D] underline underline-offset-4">Wróć na stronę główną</Link>.
          </p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.posts.map((p, i) => (
              <PostCard key={p.id} post={p} priority={i < 3} />
            ))}
          </div>
        )}

        {data.pages > 1 && (
          <nav aria-label="Paginacja" className="mt-12 flex items-center justify-between gap-4 km-mono-eyebrow">
            {data.page > 1 ? (
              <Link rel="prev" href={pageHref(data.page - 1)} className="text-[#F2EDE3]/75 hover:text-[#D8FF3D]">← Nowsze</Link>
            ) : <span />}
            <span className="text-[#F2EDE3]/50">Strona {data.page} z {data.pages}</span>
            {data.page < data.pages ? (
              <Link rel="next" href={pageHref(data.page + 1)} className="text-[#F2EDE3]/75 hover:text-[#D8FF3D]">Starsze →</Link>
            ) : <span />}
          </nav>
        )}
      </main>

      <Footer lang="pl" />
    </div>
  );
}
