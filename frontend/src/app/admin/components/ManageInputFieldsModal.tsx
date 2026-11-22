"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Search,
  Loader2,
  AlertCircle,
  RefreshCw,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Database,
  Info
} from "lucide-react";
import { getApiUrl } from "@/lib/api";

interface SampleInputItem {
  _id: string;
  testName: string;
}

interface ManageInputFieldsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ManageInputFieldsModal({
  isOpen,
  onClose,
}: ManageInputFieldsModalProps) {
  const router = useRouter();
  const [samples, setSamples] = useState<SampleInputItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  const fetchSampleInputs = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl("/api/sample-inputs/samples"), {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || `Failed to fetch samples (Status: ${res.status})`);
      }

      setSamples(data.samples || []);
      setTotalCount(data.count ?? (data.samples ? data.samples.length : 0));
    } catch (err: any) {
      console.error("Error fetching samples for input fields:", err);
      setError(err.message || "An unexpected error occurred while loading samples.");
    } finally {
      setLoading(false);
    }
  };

  // Only fetch when modal opens
  useEffect(() => {
    if (isOpen) {
      fetchSampleInputs();
      setSearchQuery("");
      setCurrentPage(1);
      setInfoMessage(null);
    } else {
      // Clear data on close to satisfy "Do not fetch samples before the admin opens this page"
      setSamples([]);
      setError(null);
    }
  }, [isOpen]);

  // Filter samples by test name
  const filteredSamples = useMemo(() => {
    if (!searchQuery.trim()) return samples;
    const q = searchQuery.toLowerCase().trim();
    return samples.filter((s) => s.testName.toLowerCase().includes(q));
  }, [samples, searchQuery]);

  // Reset to first page when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredSamples.length / pageSize));
  const paginatedSamples = useMemo(() => {
    if (pageSize === -1) return filteredSamples;
    const start = (currentPage - 1) * pageSize;
    return filteredSamples.slice(start, start + pageSize);
  }, [filteredSamples, currentPage, pageSize]);

  const handleManageClick = (sample: SampleInputItem) => {
    onClose();
    router.push(`/admin/registration/samples/${sample._id}`);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh] z-10 animate-in fade-in zoom-in-95 duration-200 font-sans">
        
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-xl">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                  Manage Input Fields
                </h2>
                {!loading && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                    {totalCount} Samples
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                Select a sample to configure parameters and report input fields
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Notification */}
        {infoMessage && (
          <div className="mx-6 mt-4 p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 rounded-xl flex items-center gap-2 text-xs font-bold text-blue-800 dark:text-blue-300 animate-in fade-in duration-200">
            <Info className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>{infoMessage}</span>
          </div>
        )}

        {/* Toolbar: Search and Page Controls */}
        <div className="p-4 sm:p-5 border-b border-slate-200/60 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search sample by test name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              disabled={loading}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none transition-all text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-bold"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 justify-between sm:justify-end">
            <button
              onClick={fetchSampleInputs}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-650 dark:text-slate-300 font-bold rounded-xl text-xs transition-colors cursor-pointer disabled:opacity-50"
              title="Refresh list from server"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
              <span>Refresh</span>
            </button>

            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
              <span>Show</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={-1}>All</option>
              </select>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <div className="text-center">
                <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                  Fetching samples from database...
                </p>
                <p className="text-xs text-slate-400 font-medium mt-0.5">
                  Loading test catalog IDs and names
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="py-16 px-6 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/50 flex items-center justify-center text-rose-600 dark:text-rose-400 mb-3">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-200">
                Failed to Load Samples
              </h3>
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1 max-w-md font-semibold">
                {error}
              </p>
              <button
                onClick={fetchSampleInputs}
                className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-600/20 cursor-pointer"
              >
                Try Again
              </button>
            </div>
          ) : filteredSamples.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-center px-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
                <Database className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-200">
                {searchQuery ? "No Matching Samples Found" : "No Samples in Database"}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mt-1 font-medium">
                {searchQuery
                  ? `No samples matched the search term "${searchQuery}". Try a different keyword.`
                  : "The samples collection is currently empty."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[550px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200/70 dark:border-slate-800 sticky top-0 z-10 backdrop-blur">
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-16 text-center">
                      S.No
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Sample Name
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest text-center w-36">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedSamples.map((sample, index) => {
                    const serialNumber =
                      pageSize === -1
                        ? index + 1
                        : (currentPage - 1) * pageSize + index + 1;

                    return (
                      <tr
                        key={sample._id}
                        className="hover:bg-blue-50/40 dark:hover:bg-slate-800/30 transition-colors group"
                      >
                        {/* S.No */}
                        <td className="py-3.5 px-4 text-xs font-bold text-slate-500 dark:text-slate-400 text-center">
                          {serialNumber}
                        </td>

                        {/* Sample Name */}
                        <td className="py-3.5 px-4 text-xs font-black text-slate-900 dark:text-white">
                          {sample.testName}
                        </td>

                        {/* Action */}
                        <td className="py-3.5 px-4 text-xs text-center">
                          <button
                            onClick={() => handleManageClick(sample)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 font-bold rounded-lg text-xs transition-all active:scale-95 cursor-pointer shadow-2xs"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Manage Inputs
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
            {filteredSamples.length > 0 && (
              <>
                Showing{" "}
                <span className="text-slate-900 dark:text-white font-extrabold">
                  {pageSize === -1
                    ? `1-${filteredSamples.length}`
                    : `${(currentPage - 1) * pageSize + 1}-${Math.min(
                        currentPage * pageSize,
                        filteredSamples.length
                      )}`}
                </span>{" "}
                of{" "}
                <span className="text-slate-900 dark:text-white font-extrabold">
                  {filteredSamples.length}
                </span>{" "}
                {searchQuery ? "filtered samples" : "total samples"}
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Pagination buttons */}
            {pageSize !== -1 && totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title="Previous Page"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2.5 text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {currentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title="Next Page"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold text-xs transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

