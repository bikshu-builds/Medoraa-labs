"use client";
import React, { useState, useEffect } from "react";
import { Download, X, FileText, Check, Printer, ShieldCheck, Receipt, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { getApiUrl } from "@/lib/api";
import { printHtmlDirect } from "@/lib/pdfPrinter";

interface TestResultEntry {
    testId?: any;
    testName: string;
    resultValue: string;
    unit: string;
    referenceRange: string;
    flag?: "Normal" | "Abnormal" | "Critical" | "";
    notes?: string;
    category?: string;
    organ?: string;
    method?: string;
}

interface PatientTestRecord {
    _id: string;
    registrationNumber: string;
    patientName: string;
    age: { value: number; type: string };
    gender: string;
    mobileNumber: string;
    address?: string;
    referredBy: string;
    registrationDate: string;
    registrationTime?: string;
    sampleReceived?: any;
    tests?: any[];
    testResults?: TestResultEntry[];
    authorizationStatus?: "PENDING" | "RESULT_ENTERED" | "PENDING_AUTHORIZATION" | "AUTHORIZED" | "FLAGGED" | "REJECTED" | string;
    authorizedBy?: string;
    authorizedAt?: string;
    notes?: string;
}

interface PathologyReportModalProps {
    record: PatientTestRecord | null;
    isOpen: boolean;
    onClose: () => void;
}

type ModalPreviewMode =
    | "report-with-header"
    | "report-no-header"
    | "receipt-with-header"
    | "receipt-no-header";

export default function PathologyReportModal({ record, isOpen, onClose }: PathologyReportModalProps) {
    const [previewType, setPreviewType] = useState<ModalPreviewMode>("report-with-header");
    const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
    const [printingKey, setPrintingKey] = useState<string | null>(null);

    // Filter tests that have entered results
    const allResults = (record?.testResults && record.testResults.length > 0)
        ? record.testResults
        : ((record?.tests && record.tests.length > 0)
            ? record.tests.map((t: any) => ({
                testId: typeof t === "object" ? t._id : t,
                testName: typeof t === "string" ? t : (t.testName || t.name || "Diagnostic Parameter"),
                resultValue: t.resultValue || "",
                unit: t.unit || "",
                referenceRange: typeof t === "object" ? (t.referenceRange || "-") : "-",
                category: typeof t === "object" ? (t.category || t.organ || "GENERAL PATHOLOGY") : "GENERAL PATHOLOGY",
                method: typeof t === "object" ? (t.method || "") : ""
            }))
            : []
        );

    const enteredResults = allResults.filter(
        (tr: any) => tr.resultValue && String(tr.resultValue).trim() !== "" && String(tr.resultValue).trim() !== "—"
    );

    const isReportAuthorized = record?.authorizationStatus === "AUTHORIZED" && enteredResults.length > 0;

    useEffect(() => {
        if (isOpen && record) {
            setPreviewType(isReportAuthorized ? "report-with-header" : "receipt-with-header");
            setDownloadingKey(null);
            setPrintingKey(null);
        }
    }, [isOpen, record?._id, isReportAuthorized]);

    if (!isOpen || !record) return null;

    // Download PDF (uses backend Puppeteer + letterhead + back.pdf merge when applicable)
    const handleDownload = async (docKind: "report" | "receipt", withHeader: boolean) => {
        if (!record?._id) return;
        if (docKind === "report" && !isReportAuthorized) return;

        const key = `${docKind}-${withHeader ? "header" : "no-header"}`;
        const safeName =
            String(record.patientName || "patient")
                .trim()
                .replace(/\s+/g, "_")
                .replace(/[^a-zA-Z0-9_-]/g, "")
                .replace(/^[_-]+|[_-]+$/g, "") || "patient";
        const regNo = String(record.registrationNumber || "").trim();
        const parts = regNo ? regNo.split("-") : [];
        const totalCount =
            parts.length >= 2 && parts[parts.length - 1]
                ? parts[parts.length - 1]
                : (regNo || String(record._id));
        const downloadName = `${docKind}-${safeName}-${totalCount}${withHeader ? "" : "-letterhead"}.pdf`;

        const endpoint = docKind === "receipt" ? "receipt-pdf" : "pdf";
        const pdfUrl = getApiUrl(`/api/admin/registrations/${record._id}/${endpoint}?header=${withHeader}&download=true`);

        setDownloadingKey(key);
        try {
            const response = await fetch(pdfUrl);
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = blobUrl;
            link.setAttribute("download", downloadName);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
        } catch {
            // Fallback to direct link download if fetch blob fails
            const link = document.createElement("a");
            link.href = pdfUrl;
            link.setAttribute("download", downloadName);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } finally {
            setDownloadingKey(null);
        }
    };

    // Instant HTML print (zero Puppeteer latency)
    const handlePrint = async (docKind: "report" | "receipt", withHeader: boolean) => {
        if (!record?._id) return;
        if (docKind === "report" && !isReportAuthorized) return;

        const key = `${docKind}-${withHeader ? "header" : "no-header"}`;
        const endpoint = docKind === "receipt" ? "receipt-html" : "report-html";
        const htmlUrl = getApiUrl(`/api/admin/registrations/${record._id}/${endpoint}?header=${withHeader}&t=${Date.now()}`);
        setPrintingKey(key);
        try {
            await printHtmlDirect(htmlUrl);
        } finally {
            setPrintingKey(null);
        }
    };

    let sampleTypeText = "Clot-Act, Blood / Urine";
    if (record.sampleReceived) {
        if (typeof record.sampleReceived === "string") {
            sampleTypeText = record.sampleReceived;
        } else if (typeof record.sampleReceived === "object") {
            sampleTypeText = record.sampleReceived.sampleType || record.sampleReceived.transportMethod || "Clot-Act, Blood / Urine";
        }
    }

    const activeDocKind: "report" | "receipt" = previewType.startsWith("receipt") ? "receipt" : "report";
    const currentWithHeader = previewType.endsWith("with-header");
    const activeHtmlEndpoint = activeDocKind === "receipt" ? "receipt-html" : "report-html";
    const activeKey = `${activeDocKind}-${currentWithHeader ? "header" : "no-header"}`;

    return (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-[120] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-white dark:bg-slate-900 text-slate-800 dark:text-white rounded-2xl shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col h-[90vh] max-h-[92vh] border border-slate-200 dark:border-slate-800">
                
                {/* Modal Header */}
                <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white border-b border-slate-800 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                            <FileText className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-sm font-extrabold tracking-wide uppercase">
                                    Official Pathology Report &amp; Receipt
                                </h3>
                                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-slate-800 text-blue-400 border border-slate-700">
                                    {record.registrationNumber}
                                </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5">
                                Patient: <span className="font-bold text-slate-200">{record.patientName}</span>
                                {" • "}{record.age?.value || "N/A"} {record.age?.type || "Y"} / {record.gender}
                                {" • "}Ref: <span className="text-slate-300">{record.referredBy || "Self"}</span>
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        {isReportAuthorized ? (
                            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/80">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Authorized
                            </span>
                        ) : (
                            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-950/80 text-amber-300 border border-amber-800/80">
                                Report Pending Authorization
                            </span>
                        )}

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 hover:bg-slate-800 rounded-lg transition-colors text-slate-400 hover:text-white cursor-pointer"
                            title="Close modal"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* 2-Column Body */}
                <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-slate-100 dark:bg-slate-950">
                    
                    {/* LEFT PANEL: Action Cards & Information */}
                    <div className="w-full md:w-[340px] lg:w-[360px] p-4 sm:p-5 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between overflow-y-auto space-y-4 shrink-0">
                        <div className="space-y-3">
                            <div>
                                <div className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
                                    REPORT DOWNLOAD &amp; PRINT OPTIONS
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                                    Choose report or receipt format below to preview, download, or print
                                </p>
                            </div>

                            {/* Option 1: Official Report (With Header & Footer) */}
                            <div
                                onClick={() => isReportAuthorized && setPreviewType("report-with-header")}
                                className={cn(
                                    "bg-white dark:bg-slate-800 border-2 rounded-xl transition-all shadow-xs overflow-hidden",
                                    !isReportAuthorized
                                        ? "opacity-55 border-slate-200 dark:border-slate-700 cursor-not-allowed"
                                        : previewType === "report-with-header"
                                            ? "border-emerald-500 ring-2 ring-emerald-500/20 cursor-pointer"
                                            : "border-slate-200 dark:border-slate-700 hover:border-emerald-400 cursor-pointer"
                                )}
                            >
                                <div className="p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                                            Official Branded
                                        </span>
                                        {previewType === "report-with-header" && (
                                            <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" /> Active Preview
                                            </span>
                                        )}
                                    </div>

                                    <div>
                                        <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                                            Report (With Header &amp; Footer)
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            Includes Medoraa Labs header banner, footer, watermark, and back page on download.
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            disabled={!isReportAuthorized || downloadingKey === "report-header"}
                                            onClick={() => handleDownload("report", true)}
                                            className="flex-1 py-1.5 px-3 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed active:scale-98 rounded-lg transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                                            title={isReportAuthorized ? "Download official PDF report with header and footer" : "Report available after Pathologist Authorization"}
                                        >
                                            {downloadingKey === "report-header" ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Download className="w-3.5 h-3.5" />
                                            )}
                                            <span>{downloadingKey === "report-header" ? "Preparing..." : "Download PDF"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            disabled={!isReportAuthorized || printingKey === "report-header"}
                                            onClick={() => {
                                                setPreviewType("report-with-header");
                                                handlePrint("report", true);
                                            }}
                                            className="py-1.5 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed active:scale-98 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                                            title={isReportAuthorized ? "Print in-page with header" : "Report available after Pathologist Authorization"}
                                        >
                                            <Printer className="w-3.5 h-3.5" />
                                            <span>Print</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Option 2: Pre-Printed Letterhead Report (No Header) */}
                            <div
                                onClick={() => isReportAuthorized && setPreviewType("report-no-header")}
                                className={cn(
                                    "bg-white dark:bg-slate-800 border-2 rounded-xl transition-all shadow-xs overflow-hidden",
                                    !isReportAuthorized
                                        ? "opacity-55 border-slate-200 dark:border-slate-700 cursor-not-allowed"
                                        : previewType === "report-no-header"
                                            ? "border-blue-500 ring-2 ring-blue-500/20 cursor-pointer"
                                            : "border-slate-200 dark:border-slate-700 hover:border-blue-400 cursor-pointer"
                                )}
                            >
                                <div className="p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400 uppercase tracking-wide">
                                            Letterhead Paper
                                        </span>
                                        {previewType === "report-no-header" && (
                                            <span className="text-[11px] font-bold text-blue-600 flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" /> Active Preview
                                            </span>
                                        )}
                                    </div>

                                    <div>
                                        <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                                            Report (No Header)
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            Leaves exact spacing for pre-printed stationary without header, footer, or back page.
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            disabled={!isReportAuthorized || downloadingKey === "report-no-header"}
                                            onClick={() => handleDownload("report", false)}
                                            className="flex-1 py-1.5 px-3 text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed active:scale-98 rounded-lg transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                                            title={isReportAuthorized ? "Download PDF without header for letterhead paper" : "Report available after Pathologist Authorization"}
                                        >
                                            {downloadingKey === "report-no-header" ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Download className="w-3.5 h-3.5" />
                                            )}
                                            <span>{downloadingKey === "report-no-header" ? "Preparing..." : "Download PDF"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            disabled={!isReportAuthorized || printingKey === "report-no-header"}
                                            onClick={() => {
                                                setPreviewType("report-no-header");
                                                handlePrint("report", false);
                                            }}
                                            className="py-1.5 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed active:scale-98 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                                            title={isReportAuthorized ? "Print in-page for letterhead" : "Report available after Pathologist Authorization"}
                                        >
                                            <Printer className="w-3.5 h-3.5" />
                                            <span>Print</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Divider for Receipt Options */}
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                                <div className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase flex items-center gap-1.5">
                                    <Receipt className="w-3.5 h-3.5 text-indigo-500" />
                                    <span>RECEIPT DOWNLOAD &amp; PRINT OPTIONS</span>
                                </div>
                            </div>

                            {/* Option 3: Receipt (With Header) */}
                            <div
                                onClick={() => setPreviewType("receipt-with-header")}
                                className={cn(
                                    "bg-white dark:bg-slate-800 border-2 rounded-xl transition-all shadow-xs overflow-hidden cursor-pointer",
                                    previewType === "receipt-with-header"
                                        ? "border-indigo-500 ring-2 ring-indigo-500/20"
                                        : "border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                                )}
                            >
                                <div className="p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 uppercase tracking-wide">
                                            Official Receipt
                                        </span>
                                        {previewType === "receipt-with-header" && (
                                            <span className="text-[11px] font-bold text-indigo-600 flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" /> Active Preview
                                            </span>
                                        )}
                                    </div>

                                    <div>
                                        <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                                            Receipt (With Header)
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            Patient payment receipt with Medoraa Labs header banner, footer, and watermark.
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            disabled={downloadingKey === "receipt-header"}
                                            onClick={() => handleDownload("receipt", true)}
                                            className="flex-1 py-1.5 px-3 text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 active:scale-98 rounded-lg transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                                            title="Download receipt PDF with header and footer"
                                        >
                                            {downloadingKey === "receipt-header" ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Download className="w-3.5 h-3.5" />
                                            )}
                                            <span>{downloadingKey === "receipt-header" ? "Preparing..." : "Download PDF"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            disabled={printingKey === "receipt-header"}
                                            onClick={() => {
                                                setPreviewType("receipt-with-header");
                                                handlePrint("receipt", true);
                                            }}
                                            className="py-1.5 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 active:scale-98 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                                            title="Print receipt with header"
                                        >
                                            <Printer className="w-3.5 h-3.5" />
                                            <span>Print</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Option 4: Receipt (No Header) */}
                            <div
                                onClick={() => setPreviewType("receipt-no-header")}
                                className={cn(
                                    "bg-white dark:bg-slate-800 border-2 rounded-xl transition-all shadow-xs overflow-hidden cursor-pointer",
                                    previewType === "receipt-no-header"
                                        ? "border-slate-700 dark:border-slate-400 ring-2 ring-slate-500/20"
                                        : "border-slate-200 dark:border-slate-700 hover:border-slate-400"
                                )}
                            >
                                <div className="p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 uppercase tracking-wide">
                                            Letterhead Receipt
                                        </span>
                                        {previewType === "receipt-no-header" && (
                                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" /> Active Preview
                                            </span>
                                        )}
                                    </div>

                                    <div>
                                        <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                                            Receipt (No Header)
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            Leaves exact header &amp; footer clearance for pre-printed letterhead paper.
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            disabled={downloadingKey === "receipt-no-header"}
                                            onClick={() => handleDownload("receipt", false)}
                                            className="flex-1 py-1.5 px-3 text-xs font-extrabold text-white bg-slate-700 hover:bg-slate-800 disabled:bg-slate-400 active:scale-98 rounded-lg transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                                            title="Download receipt PDF without header (letterhead)"
                                        >
                                            {downloadingKey === "receipt-no-header" ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Download className="w-3.5 h-3.5" />
                                            )}
                                            <span>{downloadingKey === "receipt-no-header" ? "Preparing..." : "Download PDF"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            disabled={printingKey === "receipt-no-header"}
                                            onClick={() => {
                                                setPreviewType("receipt-no-header");
                                                handlePrint("receipt", false);
                                            }}
                                            className="py-1.5 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 active:scale-98 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                                            title="Print receipt without header (letterhead)"
                                        >
                                            <Printer className="w-3.5 h-3.5" />
                                            <span>Print</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Patient & Report Details Footer Box */}
                        <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
                            <div className="flex justify-between font-medium">
                                <span className="text-slate-400">Sample:</span>
                                <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[170px]">{sampleTypeText}</span>
                            </div>
                            <div className="flex justify-between font-medium">
                                <span className="text-slate-400">Entered Tests:</span>
                                <span className="font-bold text-emerald-600">{enteredResults.length} Parameter(s)</span>
                            </div>
                            <div className="flex justify-between font-medium">
                                <span className="text-slate-400">Authorized By:</span>
                                <span className="font-bold text-slate-800 dark:text-slate-200">{record.authorizedBy || "Dr. Ravi Kumar Manyam"}</span>
                            </div>
                            {record.registrationDate && (
                                <div className="flex justify-between font-medium">
                                    <span className="text-slate-400">Date:</span>
                                    <span>{record.registrationDate} {record.registrationTime || ""}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* RIGHT PANEL: Instant HTML Preview */}
                    <div className="flex-1 flex flex-col bg-slate-900 overflow-hidden">
                        
                        {/* Preview Toolbar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-800 border-b border-slate-700 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-slate-400 font-semibold mr-1">Preview:</span>
                                <button
                                    type="button"
                                    disabled={!isReportAuthorized}
                                    onClick={() => setPreviewType("report-with-header")}
                                    className={cn(
                                        "px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed",
                                        previewType === "report-with-header"
                                            ? "bg-emerald-600 text-white shadow-xs"
                                            : "text-slate-300 hover:text-white hover:bg-slate-700"
                                    )}
                                >
                                    {previewType === "report-with-header" && <Check className="w-3 h-3" />}
                                    <span>Report (Header)</span>
                                </button>

                                <button
                                    type="button"
                                    disabled={!isReportAuthorized}
                                    onClick={() => setPreviewType("report-no-header")}
                                    className={cn(
                                        "px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed",
                                        previewType === "report-no-header"
                                            ? "bg-blue-600 text-white shadow-xs"
                                            : "text-slate-300 hover:text-white hover:bg-slate-700"
                                    )}
                                >
                                    {previewType === "report-no-header" && <Check className="w-3 h-3" />}
                                    <span>Report (No Header)</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setPreviewType("receipt-with-header")}
                                    className={cn(
                                        "px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1",
                                        previewType === "receipt-with-header"
                                            ? "bg-indigo-600 text-white shadow-xs"
                                            : "text-slate-300 hover:text-white hover:bg-slate-700"
                                    )}
                                >
                                    {previewType === "receipt-with-header" && <Check className="w-3 h-3" />}
                                    <span>Receipt (Header)</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setPreviewType("receipt-no-header")}
                                    className={cn(
                                        "px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1",
                                        previewType === "receipt-no-header"
                                            ? "bg-slate-600 text-white shadow-xs"
                                            : "text-slate-300 hover:text-white hover:bg-slate-700"
                                    )}
                                >
                                    {previewType === "receipt-no-header" && <Check className="w-3 h-3" />}
                                    <span>Receipt (No Header)</span>
                                </button>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={downloadingKey === activeKey}
                                    onClick={() => handleDownload(activeDocKind, currentWithHeader)}
                                    className="px-3 py-1 text-xs font-bold text-white bg-slate-700 hover:bg-slate-600 disabled:opacity-60 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
                                    title="Download currently previewed PDF"
                                >
                                    {downloadingKey === activeKey ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span className="hidden sm:inline">
                                        {downloadingKey === activeKey ? "Preparing..." : "Download"}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    disabled={printingKey === activeKey}
                                    onClick={() => handlePrint(activeDocKind, currentWithHeader)}
                                    className="px-3 py-1 text-xs font-bold text-white bg-slate-700 hover:bg-slate-600 disabled:opacity-60 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
                                    title="Print currently previewed document"
                                >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Print</span>
                                </button>
                            </div>
                        </div>

                        {/* Instant HTML Preview Iframe */}
                        <div className="flex-1 p-2 sm:p-3 bg-slate-900/95 flex flex-col min-h-0">
                            <iframe
                                key={`report-html-viewer-${previewType}-${record._id}`}
                                src={getApiUrl(`/api/admin/registrations/${record._id}/${activeHtmlEndpoint}?header=${currentWithHeader}&v=${record._id}`)}
                                className="w-full flex-1 rounded-lg border border-slate-700 shadow-md bg-white"
                                title={`Official ${activeDocKind === "receipt" ? "Receipt" : "Pathology Report"} ${record.registrationNumber}`}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
