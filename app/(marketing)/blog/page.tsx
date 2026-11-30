import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  Clock,
  Sparkles,
  Layers,
  MapPin,
  Utensils,
  BookOpen,
  ArrowRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPrice } from "@/lib/utils";
import { getBlogPosts, getBlogSidebarData } from "@/services/blog.service";
import { BlogFeed } from "@/components/blog/blog-feed";

export const metadata: Metadata = {
  title: "Blog & Nutrition Insights | NutriFlexs",
  description:
    "Explore dietitian-backed fitness nutrition articles, post-workout recovery science, cold-pressed hydration guides, and clean eating habits from NutriFlexs.",
  openGraph: {
    title: "Blog & Nutrition Insights | NutriFlexs",
    description:
      "Explore dietitian-backed fitness nutrition articles, post-workout recovery science, and clean eating habits.",
    url: "https://nutriflexs.com/blog",
    siteName: "NutriFlexs",
    type: "website",
  },
};

interface BlogPageProps {
  searchParams?: {
    page?: string;
    category?: string;
    search?: string;
    sort?: string;
  };
}

export default async function BlogPage({ searchParams }: BlogPageProps) {
  const rawPage = parseInt(searchParams?.page || "1", 10);
  const currentPage = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const selectedCategory = searchParams?.category || "All";
  const initialSearch = (searchParams?.search || "").trim().slice(0, 100);
  const initialSort = searchParams?.sort === "oldest" ? "oldest" : "newest";
  const limit = 6;

  let articles: any[] = [];
  let totalCount = 0;
  let recentArticles: any[] = [];
  let categories: { name: string; count: number }[] = [];
  let featuredProducts: any[] = [];
  let featuredArticle: any | null = null;
  let totalAllArticles = 0;
  let dbError = false;

  try {
    const [postsData, sidebarData] = await Promise.all([
      getBlogPosts({
        category: selectedCategory,
        search: initialSearch || undefined,
        sort: initialSort,
        page: currentPage,
        limit,
      }),
      getBlogSidebarData(),
    ]);

    articles = postsData.articles;
    totalCount = postsData.totalCount;
    recentArticles = sidebarData.recentArticles;
    categories = sidebarData.categories;
    featuredProducts = sidebarData.featuredProducts;
    featuredArticle = sidebarData.featuredArticle || null;
    totalAllArticles = sidebarData.totalAllArticles;
  } catch (err: any) {
    console.error("[BlogPage] Error loading blog from database:", err);
    dbError = true;
  }

  if (dbError) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-16 bg-[#FCFDFC]">
        <div className="max-w-md w-full bg-white border border-[#E5E7E2] rounded-3xl p-8 text-center shadow-xs space-y-4 my-8">
          <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-700 mx-auto flex items-center justify-center">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold font-heading text-[#111111]">
              Journal Insights Momentarily Unavailable
            </h2>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              We were unable to load nutrition insights from our database. This usually resolves in a few moments.
            </p>
          </div>
          <Link
            href="/blog"
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#2F7D16] text-white hover:bg-[#24630F] text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            Refresh Articles
          </Link>
        </div>
      </div>
    );
  }

  function formatDate(date: Date | string) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(date));
  }

  const sidebarContent = (
    <>
      {/* Widget 1: Recent Articles */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E5E7E2] shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E7E2] pb-3">
          <h3 className="font-bold font-heading text-[#111111] text-base flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#2F7D16]" /> Recent Articles
          </h3>
        </div>

        <div className="space-y-3.5 divide-y divide-[#E5E7E2]">
          {recentArticles.map((recent, idx) => (
            <Link
              key={recent.id}
              href={`/blog/${recent.slug}`}
              className={`group flex items-start gap-3 transition-colors cursor-pointer ${
                idx > 0 ? "pt-3.5" : ""
              }`}
            >
              <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-[#F3F7EE] shrink-0 border border-[#E5E7E2]">
                <Image
                  src={recent.coverImage}
                  alt={recent.title}
                  fill
                  loading="lazy"
                  sizes="64px"
                  className="object-cover group-hover:scale-105 transition-transform"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="text-[10px] font-extrabold uppercase text-[#2F7D16] tracking-wider block">
                  {recent.category}
                </span>
                <h4 className="text-xs font-bold text-[#111111] group-hover:text-[#2F7D16] transition-colors line-clamp-2 leading-snug">
                  {recent.title}
                </h4>
                <div className="flex items-center gap-2 text-[10px] text-[#6B7280]">
                  <span>{formatDate(recent.publishedAt)}</span>
                  <span>•</span>
                  <span>{recent.readTimeMinutes} min</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Widget 2: Browse Categories */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E5E7E2] shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[#E5E7E2] pb-3">
          <h3 className="font-bold font-heading text-[#111111] text-base flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#2F7D16]" /> Browse Categories
          </h3>
        </div>

        <div className="space-y-1.5">
          <Link
            href="/blog"
            className={`flex items-center justify-between p-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              selectedCategory === "All"
                ? "bg-[#EAF4E3] text-[#2F7D16] font-bold"
                : "text-[#111111] hover:bg-[#F3F7EE] hover:text-[#2F7D16]"
            }`}
          >
            <span>All Articles</span>
            <span className="text-[11px] font-bold bg-white px-2 py-0.5 rounded-full border border-[#E5E7E2]">
              {totalAllArticles}
            </span>
          </Link>

          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.name;
            return (
              <Link
                key={cat.name}
                href={`/blog?category=${encodeURIComponent(cat.name)}`}
                className={`flex items-center justify-between p-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#EAF4E3] text-[#2F7D16] font-bold"
                    : "text-[#111111] hover:bg-[#F3F7EE] hover:text-[#2F7D16]"
                }`}
              >
                <span className="truncate pr-2">{cat.name}</span>
                <span className="text-[11px] font-bold bg-white px-2 py-0.5 rounded-full border border-[#E5E7E2] shrink-0">
                  {cat.count}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Widget 3: Featured NutriFlexs Products */}
      {featuredProducts.length > 0 && (
        <div className="bg-[#F3F7EE] rounded-2xl p-5 sm:p-6 border border-[#E5E7E2] shadow-xs space-y-4">
          <div className="border-b border-[#E5E7E2] pb-3">
            <h3 className="font-bold font-heading text-[#111111] text-base flex items-center gap-1.5">
              <Utensils className="w-4 h-4 text-[#2F7D16]" /> Featured Fuel
            </h3>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              Order fresh at your partner gym kiosk
            </p>
          </div>

          <div className="space-y-3">
            {featuredProducts.map((prod) => (
              <div
                key={prod.id}
                className="bg-white rounded-xl p-3 border border-[#E5E7E2] flex items-center gap-3 shadow-2xs"
              >
                <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-[#E5E7E2] bg-[#F3F7EE]">
                  <Image
                    src={prod.imageUrl}
                    alt={prod.name}
                    fill
                    loading="lazy"
                    sizes="48px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-extrabold text-[#111111] truncate">
                    {prod.name}
                  </h4>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] font-bold text-[#2F7D16] bg-[#EAF4E3] px-1.5 py-0.5 rounded">
                      {prod.protein}g Protein
                    </span>
                    <span className="text-xs font-black text-[#111111]">
                      {formatPrice(prod.price)}
                    </span>
                  </div>
                </div>
              </div>
            ))}

            <Link
              href="/menu"
              className="block w-full py-2.5 text-center text-xs font-bold bg-[#2F7D16] hover:bg-[#24630F] text-white rounded-full transition-colors shadow-xs"
            >
              Explore Full Menu →
            </Link>
          </div>
        </div>
      )}

      {/* Widget 4: Kiosk Pickup Guarantee Card */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-xs border border-[#E5E7E2] space-y-3">
        <div className="w-9 h-9 rounded-full bg-[#EAF4E3] flex items-center justify-center text-[#2F7D16]">
          <MapPin className="w-4 h-4" />
        </div>
        <h4 className="font-heading font-extrabold text-sm text-[#111111]">
          5-Min Kiosk Pickup
        </h4>
        <p className="text-xs text-[#6B7280] leading-relaxed">
          NutriFlexs express kiosks are positioned 50–100m outside partner gyms for instant,
          sweat-free post-workout refuels.
        </p>
        <Link
          href="/gyms"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2F7D16] hover:text-[#24630F] pt-1 transition-colors"
        >
          <span>Find Nearby Gyms</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#FCFDFC] pb-20">
      {/* HERO SECTION */}
      <section className="bg-gradient-to-b from-[#F3F7EE] to-[#FCFDFC] border-b border-[#E5E7E2] py-8 sm:py-11">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-3 text-center">
          <Badge
            variant="gold"
            className="bg-[#EAF4E3] text-[#2F7D16] border-[#CFE5C3] font-extrabold text-xs px-3.5 py-1 inline-flex items-center gap-1.5 shadow-2xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#2F7D16] shrink-0" />
            NUTRIFLEXS JOURNAL
          </Badge>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold font-heading text-[#111111] tracking-tight">
            Fuel for Thought. Science for Sweat.
          </h1>

          <p className="text-sm sm:text-base text-[#6B7280] max-w-2xl mx-auto leading-relaxed">
            Dietitian-backed insights on post-workout recovery, clean hydration, and everyday nutrition
            habits designed to support your active lifestyle.
          </p>
        </div>
      </section>

      {/* MAIN EDITORIAL CONTAINER (1280px) */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <BlogFeed
          initialArticles={articles}
          initialTotalCount={totalCount}
          initialCurrentPage={currentPage}
          initialCategory={selectedCategory}
          initialSearch={initialSearch}
          initialSort={initialSort}
          featuredArticle={featuredArticle}
          categories={categories}
          totalAllArticles={totalAllArticles}
          limit={limit}
          sidebar={sidebarContent}
        />
      </div>
    </div>
  );
}
