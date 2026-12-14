import Link from "next/link";
import type { BlogListItem } from "@/lib/blog";
import { formatPlDate, tagSlug } from "@/lib/blog";

// Drobne, serwerowe klocki wspolne dla /blog i /blog/[slug] (zero JS po stronie klienta).

export function jsonLd(data: unknown): string {
  // "<" -> <, zeby tytul z "</script>" nie zamknal tagu.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function BlogHero({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-[rgba(242,237,227,0.10)] pt-28 lg:pt-32">
      <div className="pointer-events-none absolute -top-32 -left-20 w-[520px] h-[520px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px]" />
      <div className="max-w-6xl mx-auto px-5 lg:px-6 pb-12 lg:pb-16 relative">
        <p className="km-mono-eyebrow text-[#D8FF3D]">{eyebrow}</p>
        {children}
      </div>
    </section>
  );
}

export function TagLink({ tag, active }: { tag: string; active?: boolean }) {
  return (
    <Link
      href={`/blog?tag=${encodeURIComponent(tagSlug(tag))}`}
      className={`km-mono-eyebrow px-2.5 py-1 border transition-colors ${
        active
          ? "bg-[#D8FF3D] text-[#0B0B0B] border-[#D8FF3D]"
          : "text-[#F2EDE3]/65 border-[rgba(242,237,227,0.18)] hover:border-[#D8FF3D] hover:text-[#F2EDE3]"
      }`}
    >
      {tag}
    </Link>
  );
}

export function PostCard({ post, priority }: { post: BlogListItem; priority?: boolean }) {
  return (
    <article className="group flex flex-col border border-[rgba(242,237,227,0.12)] bg-[#111111] hover:border-[#D8FF3D]/60 transition-colors">
      {post.coverImage ? (
        <Link href={`/blog/${post.slug}`} tabIndex={-1} aria-hidden="true" className="block overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.coverImage}
            alt={post.coverAlt || ""}
            width={1200}
            height={630}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            className="w-full h-auto aspect-[1200/630] object-cover"
          />
        </Link>
      ) : (
        <div
          className="aspect-[1200/630] w-full flex items-center justify-center border-b border-[rgba(242,237,227,0.10)] bg-[#141414]"
          aria-hidden="true"
        >
          <span className="km-display text-[40px] text-[#F2EDE3]/25">
            Kalk<span className="italic text-[#D8FF3D]/60">Mate</span>
          </span>
        </div>
      )}
      <div className="flex flex-col flex-1 p-5 lg:p-6">
        <p className="km-mono-eyebrow text-[#F2EDE3]/50">
          <time dateTime={post.publishedAt || undefined}>{formatPlDate(post.publishedAt)}</time> · {post.readingMinutes} min czytania
        </p>
        <h2 className="km-display text-[26px] leading-[1.05] mt-3 text-[#F2EDE3]">
          <Link href={`/blog/${post.slug}`} className="group-hover:text-[#D8FF3D] transition-colors">
            {post.title}
          </Link>
        </h2>
        <p className="mt-3 text-[14.5px] leading-[1.6] text-[#F2EDE3]/65 line-clamp-3">{post.description}</p>
        {post.tags.length > 0 && (
          <p className="mt-auto pt-4 km-mono-eyebrow text-[#D8FF3D]/80">{post.tags.slice(0, 3).join(" · ")}</p>
        )}
      </div>
    </article>
  );
}

// Blok CTA do produktu. Ton: nauka, nie "gwarancja wyniku" (patrz docs/blog-seo.md).
export function BlogCta() {
  return (
    <aside className="border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.05] p-6 lg:p-8" aria-label="KalkMate">
      <p className="km-mono-eyebrow text-[#D8FF3D]">[ KalkMate ]</p>
      <p className="km-display text-[clamp(28px,4vw,40px)] mt-3 text-[#F2EDE3] leading-[1.05]">
        Ucz się szybciej z <span className="italic text-[#D8FF3D]">kalkulatorem AI</span>
      </p>
      <p className="mt-4 text-[15px] leading-[1.65] text-[#F2EDE3]/75 max-w-2xl">
        Zrób zdjęcie zadania z matematyki, fizyki, chemii lub biologii — KalkMate pokaże rozwiązanie krok po kroku
        na ekranie OLED, bez telefonu i rozpraszaczy. To pomoc w nauce i sprawdzaniu własnych rozwiązań, a nie
        urządzenie na egzamin.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/#kup-teraz"
          className="inline-flex items-center px-5 py-3 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow hover:bg-[#F2EDE3] transition-colors"
        >
          Zobacz KalkMate i zamów
        </Link>
        <Link
          href="/#jak-dziala"
          className="inline-flex items-center px-5 py-3 border border-[rgba(242,237,227,0.25)] text-[#F2EDE3] km-mono-eyebrow hover:border-[#D8FF3D] transition-colors"
        >
          Jak to działa
        </Link>
      </div>
    </aside>
  );
}
