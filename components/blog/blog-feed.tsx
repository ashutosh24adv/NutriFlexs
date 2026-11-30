"use client";

import React, { useState, useEffect, useCallback, useTransition, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  Clock,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Sparkles,
  Search,
  X,
} from "lucide-react";

export interface ArticleItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverImage: string;
  category: string;
  authorName: string;
  authorRole?: string | null;
  authorAvatar?: string | null;
  readTimeMinutes: number;
  publishedAt: string | Date;
  tags: string[];
}

interface CategoryCount {
  name: string;
  count: number;
}

interface BlogFeedProps {
  initialArticles: ArticleItem[];
  initialTotalCount: number;
  initialCurrentPage: number;
  initialCategory: string;
  initialSearch?: string;
  initialSort?: "newest" | "oldest";
  featuredArticle?: ArticleItem | null;
  categories: CategoryCount[];
  totalAllArticles: number;
  limit?: number;
  sidebar: React.ReactNode;
}

const clientBlogCache = new Map<
  string,
  { articles: ArticleItem[]; totalCount: number; totalPages: number }
>();

function formatDate(date: string | Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
}

export function BlogFeed({
  initialArticles,
  initialTotalCount,
  initialCurrentPage,
  initialCategory,
  initialSearch = "",
  initialSort = "newest",
  featuredArticle = null,
  categories,
  totalAllArticles,
  limit = 6,
  sidebar,
}: BlogFeedProps) {
  const searchParams = useSearchParams();

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory || "All");
  const [currentPage, setCurrentPage] = useState<number>(initialCurrentPage || 1);
  const [searchInput, setSearchInput] = useState<string>(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState<string>(initialSearch);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">(initialSort);
  const [articles, setArticles] = useState<ArticleItem[]>(initialArticles);
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const abortControllerRef = useRef<AbortController | null>(null);
  const isFirstRenderRef = useRef(true);

  // Seed initial cache
  useEffect(() => {
    const key = `${initialCategory || "All"}_q${initialSearch}_s${initialSort}_p${initialCurrentPage || 1}`;
    clientBlogCache.set(key, {
      articles: initialArticles,
      totalCount: initialTotalCount,
      totalPages: Math.ceil(initialTotalCount / limit),
    });
  }, [initialArticles, initialTotalCount, initialCurrentPage, initialCategory, initialSearch, initialSort, limit]);

  // Debounce search input (250ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchArticles = useCallback(
    async (
      category: string,
      page: number,
      search: string,
      sort: "newest" | "oldest",
      updateUrl = true
    ) => {
      const cacheKey = `${category}_q${search}_s${sort}_p${page}`;
      const cached = clientBlogCache.get(cacheKey);

      setSelectedCategory(category);
      setCurrentPage(page);
      setSortOrder(sort);

      if (updateUrl && typeof window !== "undefined") {
        const params = new URLSearchParams();
        if (category !== "All") params.set("category", category);
        if (search) params.set("search", search);
        if (sort !== "newest") params.set("sort", sort);
        if (page > 1) params.set("page", String(page));
        const newUrl = params.toString() ? `/blog?${params.toString()}` : "/blog";
        window.history.pushState(null, "", newUrl);
      }

      if (cached) {
        startTransition(() => {
          setArticles(cached.articles);
          setTotalCount(cached.totalCount);
          setFetchError(null);
          setIsLoading(false);
        });
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setFetchError(null);
      setIsLoading(true);
      try {
        const queryParams = new URLSearchParams();
        if (category !== "All") queryParams.set("category", category);
        if (search) queryParams.set("search", search);
        if (sort !== "newest") queryParams.set("sort", sort);
        queryParams.set("page", String(page));
        queryParams.set("limit", String(limit));

        const res = await fetch(`/api/blog?${queryParams.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error("Unable to load blog articles right now.");
        }
        const data = await res.json();

        if (data.success && Array.isArray(data.articles)) {
          clientBlogCache.set(cacheKey, {
            articles: data.articles,
            totalCount: data.totalCount,
            totalPages: data.totalPages,
          });

          startTransition(() => {
            setArticles(data.articles);
            setTotalCount(data.totalCount);
          });
        } else {
          setFetchError(data.error || "Failed to load blog articles.");
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Failed to load blog articles:", err);
          setFetchError("Unable to load articles. Please check your connection and retry.");
        }
      } finally {
        if (abortControllerRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [limit]
  );

  // Trigger search fetch when debouncedSearch changes (after initial mount)
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    fetchArticles(selectedCategory, 1, debouncedSearch, sortOrder, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Sync with browser URL changes (e.g. sidebar category click or Back/Forward)
  useEffect(() => {
    const urlCategory = searchParams.get("category") || "All";
    const urlSearch = searchParams.get("search") || "";
    const urlSort = searchParams.get("sort") === "oldest" ? "oldest" : "newest";
    const urlPage = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);

    if (
      urlCategory !== selectedCategory ||
      urlSearch !== debouncedSearch ||
      urlSort !== sortOrder ||
      urlPage !== currentPage
    ) {
      setSearchInput(urlSearch);
      setDebouncedSearch(urlSearch);
      fetchArticles(urlCategory, urlPage, urlSearch, urlSort, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleCategorySwitch = (category: string, page = 1) => {
    fetchArticles(category, page, debouncedSearch, sortOrder, true);
  };

  const handleSortChange = (nextSort: "newest" | "oldest") => {
    fetchArticles(selectedCategory, 1, debouncedSearch, nextSort, true);
  };

  const handleResetAll = () => {
    setSearchInput("");
    setDebouncedSearch("");
    fetchArticles("All", 1, "", "newest", true);
  };

  const totalPages = Math.ceil(totalCount / limit);
  const showFeaturedBanner =
    Boolean(featuredArticle) &&
    selectedCategory === "All" &&
    !debouncedSearch &&
    sortOrder === "newest" &&
    currentPage === 1;

  // Avoid duplicating the featured article in the first slot of the grid when banner is shown
  const gridArticles =
    showFeaturedBanner && featuredArticle && articles.length > 1
      ? articles.filter((a) => a.id !== featuredArticle.id)
      : articles;

  return (
    <div className="space-y-8">
      {/* 1. FEATURED ARTICLE SPOTLIGHT */}
      {showFeaturedBanner && featuredArticle && (
        <article className="bg-white rounded-3xl border border-[#E5E7E2] shadow-sm hover:shadow-md transition-shadow overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <Link
              href={`/blog/${featuredArticle.slug}`}
              className="lg:col-span-7 relative min-h-[240px] sm:min-h-[320px] lg:min-h-[360px] bg-[#F3F7EE] overflow-hidden group block"
            >
              <Image
                src={featuredArticle.coverImage}
                alt={featuredArticle.title}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 58vw"
                className="object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute top-4 left-4 z-10 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 bg-[#2F7D16] text-white text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full shadow-xs">
                  <Sparkles className="w-3 h-3 fill-white" /> Featured
                </span>
                <span className="bg-[#EAF4E3] text-[#2F7D16] border border-[#CFE5C3] text-[11px] font-bold px-3 py-1 rounded-full">
                  {featuredArticle.category}
                </span>
              </div>
            </Link>

            <div className="lg:col-span-5 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B7280] font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#2F7D16]" />
                    {formatDate(featuredArticle.publishedAt)}
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#2F7D16]" />
                    {featuredArticle.readTimeMinutes} min read
                  </span>
                </div>

                <Link href={`/blog/${featuredArticle.slug}`} className="block group">
                  <h2 className="text-xl sm:text-2xl lg:text-[26px] font-extrabold font-heading text-[#111111] group-hover:text-[#2F7D16] transition-colors leading-snug">
                    {featuredArticle.title}
                  </h2>
                </Link>

                <p className="text-sm text-[#6B7280] leading-relaxed line-clamp-3">
                  {featuredArticle.excerpt}
                </p>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-[#E5E7E2]">
                <span className="text-xs font-semibold text-[#111111]">
                  By {featuredArticle.authorName}
                </span>
                <Link
                  href={`/blog/${featuredArticle.slug}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2F7D16] hover:bg-[#24630F] text-white text-xs font-bold transition-colors shadow-xs"
                >
                  <span>Read Article</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </article>
      )}

      {/* 2. TOP BROWSING BAR: HORIZONTAL CATEGORIES + SEARCH + SORT */}
      <div className="bg-white rounded-2xl border border-[#E5E7E2] p-3.5 sm:p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        {/* Horizontal Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 lg:flex-wrap scrollbar-none">
          <button
            type="button"
            onClick={() => handleCategorySwitch("All", 1)}
            className={`text-xs font-bold px-3.5 py-2 rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === "All"
                ? "bg-[#2F7D16] text-white shadow-xs"
                : "bg-[#F3F7EE] text-[#111111] border border-[#E5E7E2] hover:border-[#2F7D16]"
            }`}
            aria-pressed={selectedCategory === "All"}
          >
            All Articles ({totalAllArticles})
          </button>

          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => handleCategorySwitch(cat.name, 1)}
                className={`text-xs font-bold px-3.5 py-2 rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? "bg-[#2F7D16] text-white shadow-xs"
                    : "bg-white text-[#111111] border border-[#E5E7E2] hover:border-[#2F7D16] hover:bg-[#F3F7EE]"
                }`}
                aria-pressed={isSelected}
              >
                {cat.name} ({cat.count})
              </button>
            );
          })}
        </div>

        {/* Search & Sort Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search articles..."
              aria-label="Search articles"
              className="w-full bg-[#FCFDFC] border border-[#E5E7E2] rounded-full pl-9 pr-8 py-2 text-xs font-medium text-[#111111] placeholder:text-[#6B7280] focus:outline-none focus:border-[#2F7D16] transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111111] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={sortOrder}
            onChange={(e) => handleSortChange(e.target.value as "newest" | "oldest")}
            aria-label="Sort articles"
            className="bg-[#FCFDFC] border border-[#E5E7E2] rounded-full px-3.5 py-2 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#2F7D16] cursor-pointer"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </div>

      {/* 3. TWO-COLUMN EDITORIAL LAYOUT (70% FEED / 30% SIDEBAR) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Article Feed (~70%: 8 of 12 cols) */}
        <main className="lg:col-span-8 space-y-6">
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl overflow-hidden border border-[#E5E7E2] shadow-xs"
                >
                  <div className="w-full aspect-[16/10] bg-[#F3F7EE]" />
                  <div className="p-5 space-y-3">
                    <div className="h-3.5 bg-gray-100 rounded w-1/3" />
                    <div className="h-5 bg-gray-100 rounded w-4/5" />
                    <div className="h-3.5 bg-gray-100 rounded w-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="bg-white rounded-3xl p-10 text-center border border-[#E5E7E2] space-y-4">
              <BookOpen className="w-10 h-10 text-amber-600 mx-auto" />
              <h3 className="text-lg font-bold font-heading text-[#111111]">
                Articles Momentarily Unavailable
              </h3>
              <p className="text-xs text-[#6B7280]">{fetchError}</p>
              <button
                type="button"
                onClick={() =>
                  fetchArticles(selectedCategory, currentPage, debouncedSearch, sortOrder, false)
                }
                className="inline-flex items-center gap-2 bg-[#2F7D16] text-white px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer hover:bg-[#24630F] transition-colors"
              >
                Retry
              </button>
            </div>
          ) : gridArticles.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-[#E5E7E2] space-y-4">
              <BookOpen className="w-12 h-12 text-[#6B7280]/50 mx-auto" />
              <h3 className="text-xl font-bold font-heading text-[#111111]">
                No matching articles found
              </h3>
              <p className="text-xs text-[#6B7280]">
                Try a different search term or browse all categories in the journal.
              </p>
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-2 bg-[#2F7D16] text-white px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer hover:bg-[#24630F] transition-colors"
              >
                Browse All Articles
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {gridArticles.map((article, index) => (
                <article
                  key={article.id}
                  className="bg-white rounded-2xl overflow-hidden border border-[#E5E7E2] shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col h-full group"
                >
                  <Link
                    href={`/blog/${article.slug}`}
                    className="block relative w-full aspect-[16/10] overflow-hidden bg-[#F3F7EE]"
                  >
                    <Image
                      src={article.coverImage}
                      alt={article.title}
                      fill
                      loading={index < 2 && !showFeaturedBanner ? "eager" : "lazy"}
                      sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-3 left-3 z-10">
                      <span className="bg-[#EAF4E3] text-[#2F7D16] border border-[#CFE5C3] font-bold text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full shadow-2xs">
                        {article.category}
                      </span>
                    </div>
                  </Link>

                  <div className="p-5 flex flex-col flex-1 justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[#6B7280] font-medium">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-[#2F7D16]" />
                          {formatDate(article.publishedAt)}
                        </span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#2F7D16]" />
                          {article.readTimeMinutes} min read
                        </span>
                      </div>

                      <Link href={`/blog/${article.slug}`} className="block">
                        <h3 className="text-base sm:text-lg font-extrabold font-heading text-[#111111] group-hover:text-[#2F7D16] transition-colors leading-snug line-clamp-2">
                          {article.title}
                        </h3>
                      </Link>

                      <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed line-clamp-2">
                        {article.excerpt}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E5E7E2] flex items-center justify-between mt-auto">
                      <span className="text-[11px] font-semibold text-[#6B7280] truncate pr-2">
                        {article.authorName}
                      </span>
                      <Link
                        href={`/blog/${article.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#2F7D16] hover:text-[#24630F] shrink-0 group-hover:translate-x-0.5 transition-transform"
                      >
                        <span>Read Article</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-[#E5E7E2]">
              <button
                type="button"
                onClick={() => {
                  if (currentPage > 1) {
                    handleCategorySwitch(selectedCategory, currentPage - 1);
                  }
                }}
                disabled={currentPage <= 1 || isLoading}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-all ${
                  currentPage > 1 && !isLoading
                    ? "bg-white text-[#111111] border-[#E5E7E2] hover:border-[#2F7D16] hover:text-[#2F7D16] shadow-2xs cursor-pointer"
                    : "bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60"
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <span className="text-xs font-bold text-[#6B7280]">
                Page <span className="text-[#111111]">{currentPage}</span> of{" "}
                <span className="text-[#111111]">{totalPages}</span>
              </span>

              <button
                type="button"
                onClick={() => {
                  if (currentPage < totalPages) {
                    handleCategorySwitch(selectedCategory, currentPage + 1);
                  }
                }}
                disabled={currentPage >= totalPages || isLoading}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-all ${
                  currentPage < totalPages && !isLoading
                    ? "bg-white text-[#111111] border-[#E5E7E2] hover:border-[#2F7D16] hover:text-[#2F7D16] shadow-2xs cursor-pointer"
                    : "bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60"
                }`}
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </main>

        {/* Editorial Sidebar (~30%: 4 of 12 cols) */}
        <aside className="lg:col-span-4 space-y-6">{sidebar}</aside>
      </div>
    </div>
  );
}
