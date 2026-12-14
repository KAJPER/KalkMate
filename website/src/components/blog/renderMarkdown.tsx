import type { ReactNode } from "react";
import Link from "next/link";
import Markdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import type { Element, Root, RootContent } from "hast";
import { isSafeImageUrl, slugify } from "@/lib/blog";

// Bezpieczny render Markdown wpisow bloga (komponent serwerowy — zero JS w
// przegladarce). Bezpieczenstwo:
//  - BRAK rehype-raw: surowy HTML z Markdown nie jest renderowany (<script>,
//    <iframe>, onerror=... ladują jako tekst/sa pomijane);
//  - defaultUrlTransform react-markdown odrzuca javascript:/data: w linkach;
//  - obrazki tylko https:// albo /sciezka (isSafeImageUrl);
//  - KaTeX z trust:false (bez \href/\url/\htmlClass).
// Hierarchia naglowkow: tytul wpisu to jedyny <h1>, wiec "# x" w tresci
// schodzi do <h2>; <h2>/<h3> dostaja stabilne id (spis tresci + kotwice).

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

function textOf(node: RootContent | Root): string {
  if (node.type === "text") return node.value;
  if ("children" in node) return (node.children as RootContent[]).map(textOf).join("");
  return "";
}

function rehypeHeadings(opts: { toc: TocItem[] }) {
  return (tree: Root) => {
    const used = new Map<string, number>();
    const walk = (n: Root | Element) => {
      for (const c of n.children) {
        if (c.type !== "element") continue;
        if (c.tagName === "h1") c.tagName = "h2";
        if (c.tagName === "h2" || c.tagName === "h3") {
          const text = textOf(c).replace(/\s+/g, " ").trim();
          const base = slugify(text) || "sekcja";
          const k = used.get(base) ?? 0;
          used.set(base, k + 1);
          const id = k === 0 ? base : `${base}-${k + 1}`;
          c.properties = { ...c.properties, id };
          opts.toc.push({ id, text, level: c.tagName === "h2" ? 2 : 3 });
        }
        walk(c);
      }
    };
    walk(tree);
  };
}

const COMPONENTS: Components = {
  a: ({ node, href, children, ...rest }) => {
    void node;
    const h = href || "";
    if (h.startsWith("/") && !h.startsWith("//")) return <Link href={h}>{children}</Link>;
    if (h.startsWith("#")) return <a href={h}>{children}</a>;
    // Zewnetrzne: bez nofollow (zrodla = wiarygodnosc), ale z noopener.
    return (
      <a {...rest} href={h} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  img: ({ node, src, alt }) => {
    void node;
    const s = typeof src === "string" ? src : "";
    if (!s || !isSafeImageUrl(s)) return null;
    // Wymiary w markdown nieznane — rezerwujemy proporcje 16:9 (bez CLS), CSS: w-full h-auto.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={s} alt={alt || ""} width={1200} height={675} loading="lazy" decoding="async" />;
  },
  table: ({ node, ...props }) => {
    void node;
    return (
      <div className="km-prose-table">
        <table {...props} />
      </div>
    );
  },
};

const REMARK: Options["remarkPlugins"] = [remarkMath, remarkGfm];

export function renderBlogMarkdown(md: string): { body: ReactNode; toc: TocItem[] } {
  const toc: TocItem[] = [];
  // Markdown (react-markdown v10) jest synchroniczne — wolane jako funkcja
  // wypelnia `toc` jeszcze przed renderem spisu tresci nad trescia.
  const body = Markdown({
    children: md,
    remarkPlugins: REMARK,
    rehypePlugins: [
      [rehypeKatex, { strict: false, throwOnError: false, trust: false }],
      [rehypeHeadings, { toc }],
    ],
    components: COMPONENTS,
    skipHtml: true,
  });
  return { body, toc };
}
