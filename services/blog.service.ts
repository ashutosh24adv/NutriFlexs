import { prisma, withDbRetry } from "@/lib/prisma";
import { getCached, setCached, invalidateCacheByTag } from "@/lib/cache";
import { unstable_cache } from "next/cache";

export const BLOG_CARD_SELECT = {
  id: true,
  title: true,
  slug: true,
  excerpt: true,
  coverImage: true,
  category: true,
  authorName: true,
  authorRole: true,
  authorAvatar: true,
  readTimeMinutes: true,
  isFeatured: true,
  isPublished: true,
  publishedAt: true,
  tags: true,
} as const;

export interface GetBlogPostsParams {
  category?: string;
  tag?: string;
  search?: string;
  sort?: "newest" | "oldest";
  page?: number;
  limit?: number;
}

const fetchBlogPostsFromDb = unstable_cache(
  async (paramsJson: string) => {
    const parsed = JSON.parse(paramsJson || "{}");
    const page = Math.max(1, parsed.page || 1);
    const limit = Math.min(50, Math.max(1, parsed.limit || 6));
    const category = parsed.category;
    const tag = parsed.tag;
    const search = typeof parsed.search === "string" ? parsed.search.trim() : "";
    const sort = parsed.sort === "oldest" ? "asc" : "desc";

    const whereClause: any = {
      isPublished: true,
    };

    if (category && category !== "All") {
      whereClause.category = category;
    }

    if (tag) {
      whereClause.tags = {
        has: tag,
      };
    }

    if (search) {
      whereClause.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { excerpt: { contains: search, mode: "insensitive" } },
        { category: { contains: search, mode: "insensitive" } },
      ];
    }

    const skip = (page - 1) * limit;

    const [articles, totalCount] = await withDbRetry(() =>
      Promise.all([
        prisma.blogPost.findMany({
          where: whereClause,
          orderBy: { publishedAt: sort },
          skip,
          take: limit,
          select: BLOG_CARD_SELECT,
        }),
        prisma.blogPost.count({
          where: whereClause,
        }),
      ])
    );

    const totalPages = Math.ceil(totalCount / limit);
    return {
      articles,
      totalCount,
      totalPages,
      currentPage: page,
      limit,
    };
  },
  ["nutriflexs-blog-posts"],
  { revalidate: 300, tags: ["blog"] }
);

export async function getBlogPosts(params?: GetBlogPostsParams) {
  const page = Math.max(1, params?.page || 1);
  const limit = Math.min(50, Math.max(1, params?.limit || 6));
  const category = params?.category;
  const tag = params?.tag;
  const search = params?.search?.trim() || "";
  const sort = params?.sort === "oldest" ? "oldest" : "newest";

  const cacheKey = `blog_list_${category || "all"}_${tag || "none"}_${search || "q0"}_${sort}_p${page}_l${limit}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    return cached;
  }

  const result = await fetchBlogPostsFromDb(
    JSON.stringify({ category, tag, search, sort, page, limit })
  );

  setCached(cacheKey, result, 180, ["blog"]);
  return result;
}

const fetchBlogSidebarFromDb = unstable_cache(
  async () => {
    const [recentArticles, allCategoriesRaw, featuredProducts, featuredArticle] = await withDbRetry(() =>
      Promise.all([
        prisma.blogPost.findMany({
          where: { isPublished: true },
          orderBy: { publishedAt: "desc" },
          take: 4,
          select: {
            id: true,
            title: true,
            slug: true,
            coverImage: true,
            publishedAt: true,
            category: true,
            readTimeMinutes: true,
          },
        }),
        prisma.blogPost.groupBy({
          by: ["category"],
          where: { isPublished: true },
          _count: {
            id: true,
          },
        }),
        prisma.product.findMany({
          where: {
            isAvailable: true,
            isFeatured: true,
          },
          take: 3,
          select: {
            id: true,
            name: true,
            slug: true,
            price: true,
            calories: true,
            protein: true,
            imageUrl: true,
            category: {
              select: {
                name: true,
                slug: true,
              },
            },
          },
          orderBy: { price: "asc" },
        }),
        prisma.blogPost.findFirst({
          where: { isPublished: true },
          orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }],
          select: BLOG_CARD_SELECT,
        }),
      ])
    );

    const categories = allCategoriesRaw.map((c) => ({
      name: c.category,
      count: c._count.id,
    }));

    const totalAllArticles = allCategoriesRaw.reduce((acc, c) => acc + c._count.id, 0);

    return {
      recentArticles,
      categories,
      featuredProducts,
      featuredArticle,
      totalAllArticles,
    };
  },
  ["nutriflexs-blog-sidebar"],
  { revalidate: 300, tags: ["blog"] }
);

export async function getBlogSidebarData() {
  const cacheKey = "blog_sidebar_data";
  const cached = getCached<any>(cacheKey);
  if (cached) {
    return cached;
  }

  const result = await fetchBlogSidebarFromDb();

  setCached(cacheKey, result, 300, ["blog"]);
  return result;
}

const fetchBlogPostBySlugFromDb = unstable_cache(
  async (slug: string) => {
    return await withDbRetry(() =>
      prisma.blogPost.findFirst({
        where: { slug, isPublished: true },
      })
    );
  },
  ["nutriflexs-blog-slug"],
  { revalidate: 300, tags: ["blog"] }
);

export async function getBlogPostBySlug(slug: string) {
  const cacheKey = `blog_post_${slug}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    return cached;
  }

  const article = await fetchBlogPostBySlugFromDb(slug);

  if (article) {
    setCached(cacheKey, article, 300, ["blog"]);
  }

  return article;
}

export function invalidateBlogCache() {
  invalidateCacheByTag("blog");
}
