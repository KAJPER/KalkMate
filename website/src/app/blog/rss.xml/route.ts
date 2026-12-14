import { headers } from "next/headers";
import { allPublished } from "@/lib/blog";
import { siteUrlFromHost } from "@/lib/i18n";

// RSS 2.0 — ostatnie 50 opublikowanych wpisow.
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

export async function GET() {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const posts = (await allPublished()).slice(0, 50);
  const items = posts
    .map((p) => {
      const url = `${siteUrl}/blog/${p.slug}`;
      return `    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(url)}</link>
      <guid isPermaLink="true">${esc(url)}</guid>
      <pubDate>${new Date(p.publishedAt || p.createdAt).toUTCString()}</pubDate>
      <description>${esc(p.description)}</description>
${p.tags.map((t) => `      <category>${esc(t)}</category>\n`).join("")}    </item>`;
    })
    .join("\n");
  const last = posts[0]?.updatedAt ? new Date(posts[0].updatedAt).toUTCString() : new Date().toUTCString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Blog KalkMate</title>
    <link>${siteUrl}/blog</link>
    <description>Poradniki do matury z matematyki, fizyki, chemii i biologii oraz nauka z pomocą AI.</description>
    <language>pl-PL</language>
    <lastBuildDate>${last}</lastBuildDate>
    <atom:link href="${siteUrl}/blog/rss.xml" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=600" },
  });
}
