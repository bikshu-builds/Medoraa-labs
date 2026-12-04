"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  X,
  Search,
  Tag,
  FlaskConical,
  ArrowUpDown,
  Filter,
  Check,
  RefreshCw,
  Plus,
  SlidersHorizontal,
  Clock,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveContainerDisplay, hasContainerAlias } from "@/lib/containerAlias";

interface TestPriceListModalProps {
  isOpen: boolean;
  onClose: () => void;
  samples: any[];
  isLoading?: boolean;
  onRefresh?: () => void;
  onSelectTest?: (testId: string) => void;
  selectedTestIds?: string[];
  containerAliases?: Record<string, string>;
}

const formatPrice = (price: any): number => {
  if (typeof price === "number") return price;
  if (!price || price === "-") return 0;
  const num = parseFloat(String(price).replace(/[^0-9.]/g, ""));
  return isNaN(num) ? 0 : num;
};

const getCategoryColor = (cat: string) => {
  const c = (cat || "").toUpperCase().trim();
  if (c.includes("BIOCHEM")) return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
  if (c.includes("HEMAT") || c.includes("CBC")) return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
  if (c.includes("VITAMIN")) return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  if (c.includes("IMMUNO") || c.includes("SERO")) return "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
  if (c.includes("MICRO")) return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
  if (c.includes("URINE") || c.includes("CLINICAL")) return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
};

export default function TestPriceListModal({
  isOpen,
  onClose,
  samples = [],
  isLoading = false,
  onRefresh,
  onSelectTest,
  selectedTestIds = [],
  containerAliases = {},
}: TestPriceListModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [sortBy, setSortBy] = useState<"NAME_ASC" | "NAME_DESC" | "PRICE_ASC" | "PRICE_DESC">("NAME_ASC");

  // Keyboard shortcut: Escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Extract unique categories
  const categories = useMemo(() => {
    const catMap = new Map<string, number>();
    samples.forEach((s) => {
      const c = (s.category || "General").trim();
      if (c && c !== "-") {
        catMap.set(c, (catMap.get(c) || 0) + 1);
      }
    });
    return Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
  }, [samples]);

  // Filter and sort samples
  const filteredSamples = useMemo(() => {
    let list = [...samples];

    // Filter by search query
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => {
        const name = (s.testName || s.sampleName || "").toLowerCase();
        const cat = (s.category || "").toLowerCase();
        const organ = (s.organ || "").toLowerCase();
        const method = (s.method || "").toLowerCase();
        const container = (s.container || "").toLowerCase();
        const containerDisplay = resolveContainerDisplay(s.container, containerAliases).toLowerCase();
        const specimen = (s.sampleUsedForTest || "").toLowerCase();
        return (
          name.includes(q) ||
          cat.includes(q) ||
          organ.includes(q) ||
          method.includes(q) ||
          container.includes(q) ||
          containerDisplay.includes(q) ||
          specimen.includes(q)
        );
      });
    }

    // Filter by category
    if (selectedCategory !== "ALL") {
      list = list.filter((s) => (s.category || "General").trim().toUpperCase() === selectedCategory.toUpperCase());
    }

    // Sort
    list.sort((a, b) => {
      const nameA = (a.testName || a.sampleName || "").toLowerCase();
      const nameB = (b.testName || b.sampleName || "").toLowerCase();
      const priceA = formatPrice(a.patientPrice);
      const priceB = formatPrice(b.patientPrice);

      switch (sortBy) {
        case "NAME_ASC":
          return nameA.localeCompare(nameB);
        case "NAME_DESC":
          return nameB.localeCompare(nameA);
        case "PRICE_ASC":
          return priceA - priceB;
        case "PRICE_DESC":
          return priceB - priceA;
        default:
          return 0;
      }
    });

    return list;
  }, [samples, searchQuery, selectedCategory, sortBy]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200">
      <div
        className="relative bg-white dark:bg-slate-900 w-full max-w-5xl h-[88vh] rounded-2xl shadow-2xl flex flex-col border border-slate-200 dark:border-slate-800 overflow-hidden font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0 shadow-xs">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Diagnostic Tests & Pricing Directory
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-black border border-emerald-300 dark:border-emerald-800">
                  {samples.length} Tests Available
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                Browse official laboratory test catalog, patient pricing, container specifications, and sample types
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                title="Refresh Test Directory"
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className={cn("w-4 h-4", isLoading && "animate-spin text-emerald-600")} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 shrink-0 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search Bar */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Search test by name, category, organ, specimen type, container..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
                className="w-full pl-10 pr-9 py-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort Dropdown */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <ArrowUpDown className="w-3 h-3" />
                Sort:
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer"
              >
                <option value="NAME_ASC">Name (A → Z)</option>
                <option value="NAME_DESC">Name (Z → A)</option>
                <option value="PRICE_ASC">Price (Low → High)</option>
                <option value="PRICE_DESC">Price (High → Low)</option>
              </select>
            </div>
          </div>

          {/* Category Chips Horizontal Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={cn(
                "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap shrink-0 border cursor-pointer",
                selectedCategory === "ALL"
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                  : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
              )}
            >
              All Categories ({samples.length})
            </button>
            {categories.map(([cat, count]) => {
              const isSelected = selectedCategory.toUpperCase() === cat.toUpperCase();
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 border flex items-center gap-1 cursor-pointer",
                    isSelected
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs font-black"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  )}
                >
                  <span>{cat}</span>
                  <span className={cn(
                    "text-[9px] px-1 py-0.2 rounded-full",
                    isSelected ? "bg-white/20 text-white" : "bg-slate-200/70 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                  )}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Test List Table */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          {isLoading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-slate-400">
              <RefreshCw className="w-8 h-8 animate-spin text-emerald-500" />
              <p className="text-xs font-bold uppercase tracking-wider">Loading lab test pricing...</p>
            </div>
          ) : filteredSamples.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-center text-slate-400 p-6">
              <FlaskConical className="w-12 h-12 text-slate-300 dark:text-slate-700 stroke-1" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                No tests found matching &quot;{searchQuery}&quot;
              </p>
              <p className="text-xs text-slate-400">
                Try searching with a different test keyword or clear the category filter.
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("ALL");
                  }}
                  className="mt-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Clear Search Filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-hidden border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200/80 dark:border-slate-700/80 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 w-12 text-center">#</th>
                    <th className="py-3 px-4">Test Name & Details</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Container & Specimen</th>
                    <th className="py-3 px-4 text-right">Patient Price</th>
                    {onSelectTest && <th className="py-3 px-4 text-center w-24">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredSamples.map((sample, idx) => {
                    const price = formatPrice(sample.patientPrice);
                    const labPrice = formatPrice(sample.labPrice);
                    const isSelected = selectedTestIds.includes(sample._id);

                    return (
                      <tr
                        key={sample._id || idx}
                        className={cn(
                          "transition-colors",
                          isSelected
                            ? "bg-emerald-50/30 dark:bg-emerald-950/20"
                            : "hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                        )}
                      >
                        {/* Serial Number */}
                        <td className="py-3 px-4 text-center text-slate-400 font-mono text-[10px] font-bold align-middle">
                          {idx + 1}
                        </td>

                        {/* Test Name & Organ */}
                        <td className="py-3 px-4 align-middle">
                          <div className="space-y-0.5">
                            <div className="font-extrabold text-slate-900 dark:text-white uppercase tracking-tight text-xs">
                              {sample.testName || sample.sampleName || "Diagnostic Test"}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 font-medium">
                              {sample.organ && sample.organ !== "-" && (
                                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                                  Organ: {sample.organ}
                                </span>
                              )}
                              {sample.method && sample.method !== "-" && (
                                <>
                                  <span>•</span>
                                  <span>Method: {sample.method}</span>
                                </>
                              )}
                              {sample.reportTime && sample.reportTime !== "-" && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1 text-slate-500">
                                    <Clock className="w-2.5 h-2.5" />
                                    {sample.reportTime}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Category Badge */}
                        <td className="py-3 px-4 align-middle">
                          <span
                            className={cn(
                              "inline-block px-2.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border",
                              getCategoryColor(sample.category)
                            )}
                          >
                            {sample.category || "General"}
                          </span>
                        </td>

                        {/* Container & Specimen */}
                        <td className="py-3 px-4 align-middle">
                          <div className="space-y-0.5">
                            <div
                              className="text-[11px] font-bold text-slate-700 dark:text-slate-200"
                              title={hasContainerAlias(sample.container, containerAliases) ? `Backend: ${sample.container}` : undefined}
                            >
                              {sample.container && sample.container !== "-"
                                ? resolveContainerDisplay(sample.container, containerAliases)
                                : "Standard Vial"}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Specimen: {sample.sampleUsedForTest && sample.sampleUsedForTest !== "-" ? sample.sampleUsedForTest : "Blood / Serum"}
                            </div>
                          </div>
                        </td>

                        {/* Price Column */}
                        <td className="py-3 px-4 text-right align-middle">
                          <div className="inline-flex flex-col items-end">
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-sm border border-emerald-200 dark:border-emerald-800 shadow-xs">
                              ₹{price.toFixed(2)}
                            </span>
                            {labPrice > 0 && labPrice !== price && (
                              <span className="text-[9px] text-slate-400 font-semibold mt-0.5">
                                Base: ₹{labPrice.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Action Column (if selectable) */}
                        {onSelectTest && (
                          <td className="py-3 px-4 text-center align-middle">
                            <button
                              type="button"
                              onClick={() => onSelectTest(sample._id)}
                              className={cn(
                                "px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1",
                                isSelected
                                  ? "bg-emerald-600 text-white shadow-xs"
                                  : "border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 text-slate-600 dark:text-slate-300"
                              )}
                            >
                              {isSelected ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Selected
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  Add
                                </>
                              )}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between shrink-0 text-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-[11px] font-semibold">
            <span>Showing <strong className="text-slate-800 dark:text-slate-200">{filteredSamples.length}</strong> of {samples.length} lab tests</span>
            {searchQuery && (
              <span className="text-slate-400">
                (filtered by &quot;{searchQuery}&quot;)
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white dark:bg-slate-700 dark:hover:bg-slate-600 font-bold rounded-xl text-xs transition-all active:scale-95 shadow-sm cursor-pointer"
          >
            Close Catalog
          </button>
        </div>
      </div>
    </div>
  );
}
