import { NextResponse } from "next/server";
import { z } from "zod";
import { getBlogPosts, getBlogSidebarData } from "@/services/blog.service";

export const dynamic = "force-dynamic";

const blogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(6),
  category: z.string().trim().max(80).optional(),
  tag: z.string().trim().max(80).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  includeSidebar: z.enum(["true", "false"]).optional(),
});

export async function GET(request: Request) {
  const startMs = Date.now();
  try {
    const { searchParams } = new URL(request.url);
    const parsed = blogQuerySchema.safeParse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      tag: searchParams.get("tag") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
      includeSidebar: searchParams.get("includeSidebar") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid blog filter parameters" },
        { status: 400 }
      );
    }

    const { page, limit, category, tag, search, sort, includeSidebar } = parsed.data;

    const [postsData, sidebarData] = await Promise.all([
      getBlogPosts({ category, tag, search, sort, page, limit }),
      includeSidebar === "true" ? getBlogSidebarData() : Promise.resolve(null),
    ]);

    const durationMs = Date.now() - startMs;
    if (durationMs > 500) {
      console.warn(`[API /api/blog] Slow response: ${durationMs}ms`);
    }

    return NextResponse.json(
      {
        success: true,
        ...postsData,
        ...(sidebarData || {}),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching blog articles from database:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load blog posts" },
      { status: 500 }
    );
  }
}
