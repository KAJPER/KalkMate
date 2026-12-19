// Blog (scope blog:write): tylko SZKICE. Publikacja wylacznie w panelu admina.

import { z } from "zod";
import { BLOG_LIMITS, insertPost, uniqueSlug } from "@/lib/blog";
import { parseBlogInput } from "@/lib/blogInput";
import { publicBaseUrl } from "../config";
import { defineTool, ToolError, type McpTool } from "./types";

export const blogTools: McpTool[] = [
  defineTool({
    name: "create_blog_draft",
    title: "Szkic wpisu na blogu",
    description:
      "Tworzy SZKIC wpisu na blogu kalkmate.pl (status draft — niewidoczny publicznie; publikuje właściciel w panelu). " +
      "content w Markdown (nagłówki ##, listy, linki, wzory LaTeX $…$). description = opis meta pod SEO (do ~160 znaków, wymagany do późniejszej publikacji). " +
      "Treść ≥200 znaków. Pisz po polsku, rzetelnie (tematy: matura, nauka, kalkulator KalkMate), bez obietnic, których produkt nie spełnia.",
    scope: "blog:write",
    inputSchema: {
      title: z.string().min(3).max(BLOG_LIMITS.title),
      content: z.string().min(1).max(BLOG_LIMITS.content).describe("Treść w Markdown"),
      description: z.string().max(BLOG_LIMITS.description).describe("Opis meta (SEO)"),
      tags: z.array(z.string().max(BLOG_LIMITS.tag)).max(BLOG_LIMITS.tags).optional(),
      slug: z.string().max(BLOG_LIMITS.slug).optional().describe("Adres wpisu (a-z, 0-9, -); domyślnie z tytułu"),
      coverImage: z.string().max(BLOG_LIMITS.coverUrl).optional().describe("Okładka: https://… albo /ścieżka"),
      coverAlt: z.string().max(BLOG_LIMITS.coverAlt).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async handler(args) {
      const parsed = parseBlogInput({ ...args, status: "draft", publishedAt: null, author: undefined }, null);
      if (!parsed.ok) throw new ToolError(parsed.error);
      const value = { ...parsed.value, status: "draft" as const, publishedAt: null };
      value.slug = await uniqueSlug(value.slug);
      const post = await insertPost(value);
      return {
        summary: `Zapisano szkic „${post.title}” (nieopublikowany). Edycja i publikacja: panel admina → Blog.`,
        data: { id: post.id, slug: post.slug, status: post.status, readingMinutes: post.readingMinutes, tags: post.tags,
          adminUrl: `${publicBaseUrl()}/admin/blog`, futureUrl: `${publicBaseUrl()}/blog/${post.slug}` },
      };
    },
  }),
];
