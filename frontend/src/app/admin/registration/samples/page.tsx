"use client";
import React, { useEffect, useState, useRef, useMemo } from "react";
import { getApiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
    Plus,
    Search,
    Edit,
    Trash2,
    Loader2,
    X,
    Download,
    Upload,
    FileSpreadsheet,
    Database,
    RefreshCw,
    AlertCircle,
    CheckCircle2,
    SlidersHorizontal,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    Filter,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    Tag
} from "lucide-react";
import * as XLSX from "xlsx";
import ManageInputFieldsModal from "@/app/admin/components/ManageInputFieldsModal";
import ReportNotePointsEditor from "@/app/admin/components/ReportNotePointsEditor";
import { normalizeContainerKey, resolveContainerDisplay, hasContainerAlias } from "@/lib/containerAlias";
import {
    parseDoctorPricingWorkbook,
    computeDoctorPricingUpdates,
    DoctorPricingParseResult
} from "@/lib/doctorPricingExcel";

interface DoctorPricingItem {
    doctorId: string;
    labPrice?: string;
    patientPrice?: string;
}

interface DoctorItem {
    _id: string;
    doctorName: string;
    doctorCode?: string;
    isActive?: boolean;
}

interface SampleItem {
    _id: string;
    slno: string;
    organ: string;
    category: string;
    testName: string;
    method: string;
    container: string;
    sampleUsedForTest: string;
    reportTime: string;
    units: string;
    referenceRange: string;
    reportNote?: string;
    specialNote?: string;
    labPrice: string;
    patientPrice: string;
    doctorPricing?: DoctorPricingItem[];
    createdBy?: {
        name: string;
        email: string;
    };
    createdAt?: string;
}

export default function SamplesDirectoryPage() {
    const [samples, setSamples] = useState<SampleItem[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isManageInputsOpen, setIsManageInputsOpen] = useState(false);
    const [editingSample, setEditingSample] = useState<SampleItem | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Staging and Excel Import States
    const [stagedSamples, setStagedSamples] = useState<any[]>([]);
    const [isImportMode, setIsImportMode] = useState(false);
    const [editingStagedIndex, setEditingStagedIndex] = useState<number | null>(null);
    
    // User role state
    const [userRole, setUserRole] = useState<string>("registration");
    const [doctors, setDoctors] = useState<DoctorItem[]>([]);
    const [doctorPricingForm, setDoctorPricingForm] = useState<{ [doctorId: string]: { labPrice: string; patientPrice: string } }>({});

    // Filtering & sorting states for Samples Module
    const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
    const [selectedOrgan, setSelectedOrgan] = useState<string>("ALL");
    const [selectedContainer, setSelectedContainer] = useState<string>("ALL");
    const [selectedUnits, setSelectedUnits] = useState<string>("ALL");
    const [snoSortOrder, setSnoSortOrder] = useState<"DEFAULT" | "ASC" | "DESC">("DEFAULT");
    const [selectedPricingStatus, setSelectedPricingStatus] = useState<"ALL" | "WITH_DOCTOR_RATES" | "STANDARD_ONLY">("ALL");

    // Global Container Display Nicknames (aliases) state
    const [containerAliases, setContainerAliases] = useState<Record<string, string>>({});
    const [isContainerAliasModalOpen, setIsContainerAliasModalOpen] = useState(false);
    const [aliasDraft, setAliasDraft] = useState<Record<string, string>>({});
    const [aliasSearch, setAliasSearch] = useState("");
    const [savingAliases, setSavingAliases] = useState(false);

    // Global Default Report Heading (for tests without a test-group name on reports)
    const [defaultReportHeading, setDefaultReportHeading] = useState("Blood Test");
    const [savingReportHeading, setSavingReportHeading] = useState(false);

    // Doctor Column Accordion: exclusively one doctor column open at a time (or null if all closed)
    const [selectedDoctorColumnId, setSelectedDoctorColumnId] = useState<string | null>(null);

    // Doctor Pricing Excel Download / Upload states
    const doctorPriceFileInputRef = useRef<HTMLInputElement>(null);
    const [downloadingDoctorExcel, setDownloadingDoctorExcel] = useState(false);
    const [uploadingDoctorExcel, setUploadingDoctorExcel] = useState(false);
    const [savingDoctorExcel, setSavingDoctorExcel] = useState(false);
    const [doctorPriceParseResult, setDoctorPriceParseResult] = useState<DoctorPricingParseResult | null>(null);
    const [clearBlankDoctorCells, setClearBlankDoctorCells] = useState(false);
    const [doctorPreviewSearch, setDoctorPreviewSearch] = useState("");

    // Form inputs state
    const [slno, setSlno] = useState("");
    const [organ, setOrgan] = useState("");
    const [category, setCategory] = useState("");
    const [testName, setTestName] = useState("");
    const [method, setMethod] = useState("");
    const [container, setContainer] = useState("");
    const [sampleUsedForTest, setSampleUsedForTest] = useState("");
    const [reportTime, setReportTime] = useState("");
    const [units, setUnits] = useState("");
    const [referenceRange, setReferenceRange] = useState("");
    const [reportNote, setReportNote] = useState("");
    const [specialNote, setSpecialNote] = useState("");
    const [labPrice, setLabPrice] = useState("");
    const [patientPrice, setPatientPrice] = useState("");

    // Message notifications
    const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);

    const showToast = (type: "success" | "error", msg: string) => {
        setToast({ type, msg });
        setTimeout(() => setToast(null), 4000);
    };

    const loadDoctors = async () => {
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/doctors"), {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success && Array.isArray(data.data)) {
                setDoctors(data.data.filter((d: any) => d.isActive !== false));
            }
        } catch (err) {
            console.error("Error loading doctors:", err);
        }
    };

    const handleUpdateDoctorPricing = async (
        sampleId: string,
        doctorId: string,
        labPriceVal: string,
        patientPriceVal: string
    ) => {
        setSamples((prev) =>
            prev.map((s) => {
                if (s._id !== sampleId) return s;
                const currentPricing = Array.isArray(s.doctorPricing) ? [...s.doctorPricing] : [];
                const idx = currentPricing.findIndex((dp) => String(dp.doctorId) === String(doctorId));
                const entry = {
                    doctorId,
                    labPrice: labPriceVal.trim() || "-",
                    patientPrice: patientPriceVal.trim() || "-"
                };
                if (idx > -1) {
                    currentPricing[idx] = entry;
                } else {
                    currentPricing.push(entry);
                }
                return { ...s, doctorPricing: currentPricing };
            })
        );

        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl(`/api/admin/samples/${sampleId}/doctor-pricing`), {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({
                    doctorId,
                    labPrice: labPriceVal.trim(),
                    patientPrice: patientPriceVal.trim()
                })
            });
            const data = await res.json();
            if (!data.success) {
                showToast("error", data.message || "Failed to save doctor pricing");
            }
        } catch (err) {
            console.error("Error saving doctor pricing:", err);
            showToast("error", "Error saving doctor pricing");
        }
    };

    const loadSamples = async () => {
        setLoading(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/samples"), {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                setSamples(data.data);
            } else {
                showToast("error", data.message || "Failed to fetch samples");
            }
            loadDoctors();
        } catch (err: any) {
            console.error("Error loading samples:", err);
            showToast("error", "Error connecting to server");
        } finally {
            setLoading(false);
        }
    };

    const loadContainerAliases = async () => {
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/settings"), {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success && data.data?.containerAliases && typeof data.data.containerAliases === "object") {
                setContainerAliases(data.data.containerAliases);
            }
            if (data.success && data.data?.defaultReportHeading) {
                setDefaultReportHeading(data.data.defaultReportHeading);
            }
        } catch (err) {
            console.error("Error loading container aliases:", err);
        }
    };

    const handleSaveDefaultReportHeading = async () => {
        const trimmed = defaultReportHeading.trim();
        if (!trimmed) {
            showToast("error", "Default report heading cannot be empty");
            return;
        }
        setSavingReportHeading(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/settings/default-report-heading"), {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ defaultReportHeading: trimmed })
            });
            const data = await res.json();
            if (data.success) {
                setDefaultReportHeading(data.data?.defaultReportHeading || trimmed);
                showToast("success", "Default report heading saved!");
            } else {
                showToast("error", data.message || "Failed to save default report heading");
            }
        } catch (err) {
            console.error("Error saving default report heading:", err);
            showToast("error", "Error saving default report heading");
        } finally {
            setSavingReportHeading(false);
        }
    };

    const handleOpenContainerAliasModal = () => {
        setAliasDraft({ ...containerAliases });
        setAliasSearch("");
        setIsContainerAliasModalOpen(true);
    };

    const handleSaveContainerAliases = async () => {
        setSavingAliases(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/settings/container-aliases"), {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ containerAliases: aliasDraft })
            });
            const data = await res.json();
            if (data.success) {
                setContainerAliases(data.data || {});
                setIsContainerAliasModalOpen(false);
                showToast("success", "Container display nicknames saved successfully!");
            } else {
                showToast("error", data.message || "Failed to save container nicknames");
            }
        } catch (err) {
            console.error("Error saving container aliases:", err);
            showToast("error", "Error saving container nicknames");
        } finally {
            setSavingAliases(false);
        }
    };

    useEffect(() => {
        loadSamples();
        loadDoctors();
        loadContainerAliases();
        
        // Fetch user role
        const storedUser = localStorage.getItem("adminUser");
        if (storedUser) {
            try {
                const parsed = JSON.parse(storedUser);
                setUserRole(parsed.role || "admin");
            } catch (e) {
                console.error(e);
            }
        }
    }, []);

    const resetForm = () => {
        setEditingSample(null);
        setEditingStagedIndex(null);
        setSlno("");
        setOrgan("");
        setCategory("");
        setTestName("");
        setMethod("");
        setContainer("");
        setSampleUsedForTest("");
        setReportTime("");
        setUnits("");
        setReferenceRange("");
        setReportNote("");
        setSpecialNote("");
        setLabPrice("");
        setPatientPrice("");
        setDoctorPricingForm({});
    };

    const handleOpenAdd = () => {
        resetForm();
        setIsFormOpen(true);
    };

    const handleOpenEdit = (sample: SampleItem) => {
        setEditingSample(sample);
        setEditingStagedIndex(null);
        setSlno(sample.slno || "");
        setOrgan(sample.organ || "");
        setCategory(sample.category || "");
        setTestName(sample.testName || "");
        setMethod(sample.method || "");
        setContainer(sample.container || "");
        setSampleUsedForTest(sample.sampleUsedForTest || "");
        setReportTime(sample.reportTime || "");
        setUnits(sample.units || "");
        setReferenceRange(sample.referenceRange || "");
        setReportNote(sample.reportNote || "");
        setSpecialNote(sample.specialNote || "");
        setLabPrice(sample.labPrice || "");
        setPatientPrice(sample.patientPrice || "");
        const initDocPricing: { [doctorId: string]: { labPrice: string; patientPrice: string } } = {};
        (sample.doctorPricing || []).forEach((dp) => {
            const docId = typeof dp.doctorId === "object" ? (dp.doctorId as any)._id : dp.doctorId;
            if (docId) {
                initDocPricing[docId] = {
                    labPrice: dp.labPrice && dp.labPrice !== "-" ? dp.labPrice : "",
                    patientPrice: dp.patientPrice && dp.patientPrice !== "-" ? dp.patientPrice : ""
                };
            }
        });
        setDoctorPricingForm(initDocPricing);
        setIsFormOpen(true);
    };

    const handleOpenEditStaged = (index: number, sample: any) => {
        setEditingStagedIndex(index);
        setEditingSample(null);
        setSlno(sample["Sl No"] || "");
        setOrgan(sample["Organ"] || "");
        setCategory(sample["Category"] || "");
        setTestName(sample["Test Name"] || "");
        setMethod(sample["Method"] || "");
        setContainer(sample["Container"] || "");
        setSampleUsedForTest(sample["Sample Used for test"] || "");
        setReportTime(sample["Report Time"] || "");
        setUnits(sample["Units"] || sample["Unit"] || "");
        setReferenceRange(sample["Reference Range"] || "");
        setLabPrice(sample["Lab Price"] || "");
        setPatientPrice(sample["Patient Price"] || "");
        setIsFormOpen(true);
    };

    const handleDeleteStaged = (index: number) => {
        if (!window.confirm("Are you sure you want to remove this staged record?")) return;
        setStagedSamples(prev => prev.filter((_, idx) => idx !== index));
        showToast("success", "Staged sample removed from preview");
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!testName.trim()) {
            showToast("error", "Test Name is required");
            return;
        }

        if (editingStagedIndex !== null) {
            const updatedStaged = [...stagedSamples];
            updatedStaged[editingStagedIndex] = {
                "Sl No": slno,
                "Organ": organ,
                "Category": category,
                "Test Name": testName,
                "Method": method,
                "Container": container,
                "Sample Used for test": sampleUsedForTest,
                "Report Time": reportTime,
                "Units": units,
                "Reference Range": referenceRange,
                "Lab Price": labPrice,
                "Patient Price": patientPrice
            };
            setStagedSamples(updatedStaged);
            setIsFormOpen(false);
            resetForm();
            showToast("success", "Staged sample updated successfully");
            return;
        }

        setActionLoading(true);
        try {
            const token = localStorage.getItem("adminToken");
            const url = editingSample
                ? getApiUrl(`/api/admin/samples/${editingSample._id}`)
                : getApiUrl("/api/admin/samples");

            const methodType = editingSample ? "PUT" : "POST";

            const res = await fetch(url, {
                method: methodType,
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({
                    slno,
                    organ,
                    category,
                    testName,
                    method,
                    container,
                    sampleUsedForTest,
                    reportTime,
                    units,
                    referenceRange,
                    reportNote: reportNote
                        .split(/\r\n|\r|\n/)
                        .map((l) => l.trim())
                        .filter(Boolean)
                        .join("\n"),
                    specialNote: specialNote.trim(),
                    labPrice,
                    patientPrice,
                    doctorPricing: doctors.map((d) => ({
                        doctorId: d._id,
                        labPrice: doctorPricingForm[d._id]?.labPrice?.trim() || "-",
                        patientPrice: doctorPricingForm[d._id]?.patientPrice?.trim() || "-"
                    }))
                })
            });

            const data = await res.json();
            if (data.success) {
                showToast("success", editingSample ? "Sample updated successfully" : "Sample added successfully");
                setIsFormOpen(false);
                resetForm();
                loadSamples();
            } else {
                showToast("error", data.message || "Failed to save sample");
            }
        } catch (err) {
            console.error("Failed saving sample:", err);
            showToast("error", "Failed to save sample due to network issue");
        } finally {
            setActionLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!window.confirm("Are you sure you want to delete this sample entry?")) return;
        setActionLoading(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl(`/api/admin/samples/${id}`), {
                method: "DELETE",
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                showToast("success", "Sample deleted successfully");
                loadSamples();
            } else {
                showToast("error", data.message || "Failed to delete sample");
            }
        } catch (err) {
            console.error("Failed deleting sample:", err);
            showToast("error", "Network error when deleting sample");
        } finally {
            setActionLoading(false);
        }
    };

    const handleDeleteAll = async () => {
        if (samples.length === 0) {
            showToast("error", "No sample records available to delete");
            return;
        }

        const confirmDelete = window.confirm(
            `⚠️ DANGER: Are you sure you want to PERMANENTLY DELETE ALL ${samples.length} samples from the catalog directory?\n\nThis action cannot be undone.`
        );
        if (!confirmDelete) return;

        setActionLoading(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/samples"), {
                method: "DELETE",
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                showToast("success", data.message || "Successfully deleted all samples");
                setSamples([]);
                loadSamples();
            } else {
                showToast("error", data.message || "Failed to delete all samples");
            }
        } catch (err) {
            console.error("Failed deleting all samples:", err);
            showToast("error", "Network error when deleting all samples");
        } finally {
            setActionLoading(false);
        }
    };

    // Download XLS template
    const handleDownloadTemplate = () => {
        const templateHeaders = [
            {
                "Sl No": "1",
                "Organ": "Liver",
                "Category": "LFT",
                "Test Name": "Bilirubin Total",
                "Method": "Photometry",
                "Container": "SST (Yellow)",
                "Sample Used for test": "Serum",
                "Report Time": "Same Day",
                "Units": "mg/dL",
                "Reference Range": "0.2 - 1.2",
                "Lab Price": "150",
                "Patient Price": "200"
            },
            {
                "Sl No": "2",
                "Organ": "Kidney",
                "Category": "RFT",
                "Test Name": "Serum Creatinine",
                "Method": "Jaffe",
                "Container": "Red Cap",
                "Sample Used for test": "Serum",
                "Report Time": "Same Day",
                "Units": "mg/dL",
                "Reference Range": "0.6 - 1.2",
                "Lab Price": "120",
                "Patient Price": "180"
            }
        ];

        const worksheet = XLSX.utils.json_to_sheet(templateHeaders);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "SamplesTemplate");
        
        // Write to browser
        XLSX.writeFile(workbook, "samples_template.xlsx");
        showToast("success", "Template download initiated");
    };

    // Export Samples to Excel
    const handleExportExcel = () => {
        if (filteredSamples.length === 0) {
            showToast("error", "No sample records match the search query to export");
            return;
        }

        // Map samples to match the headers nicely
        const exportData = filteredSamples.map(sample => ({
            "Sl No": sample.slno || "",
            "Organ": sample.organ || "",
            "Category": sample.category || "",
            "Test Name": sample.testName || "",
            "Method": sample.method || "",
            "Container": sample.container || "",
            "Sample Used for test": sample.sampleUsedForTest || "",
            "Report Time": sample.reportTime || "",
            "Units": sample.units || "",
            "Reference Range": sample.referenceRange || "",
            "Lab Price": sample.labPrice || "",
            "Patient Price": sample.patientPrice || ""
        }));

        const worksheet = XLSX.utils.json_to_sheet(exportData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "SamplesCatalog");
        
        // Write to browser
        XLSX.writeFile(workbook, "samples_catalog.xlsx");
        showToast("success", "Samples catalog export initiated");
    };

    // Download dynamic Doctor Pricing Excel sheet (All tests + standard prices + one column group per active doctor)
    const handleDownloadDoctorPricingExcel = async () => {
        setDownloadingDoctorExcel(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/samples/doctor-pricing/export"), {
                headers: { "Authorization": `Bearer ${token}` }
            });
            if (!res.ok) {
                const errText = await res.text();
                throw new Error(errText || "Failed to download doctor pricing Excel sheet");
            }
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "samples_doctor_pricing.xlsx";
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            loadDoctors();
            showToast("success", "Doctor prices Excel sheet downloaded");
        } catch (err: any) {
            console.error("Doctor pricing export error:", err);
            showToast("error", err?.message || "Failed to export doctor pricing Excel");
        } finally {
            setDownloadingDoctorExcel(false);
        }
    };

    // Parse uploaded Doctor Prices Excel sheet and open preview modal
    const handleDoctorPriceExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const file = files[0];
        setUploadingDoctorExcel(true);
        try {
            const buffer = await file.arrayBuffer();

            // Fetch freshest active doctors so newly added doctors are always recognized on upload
            let latestDoctors = doctors;
            try {
                const token = localStorage.getItem("adminToken");
                const docRes = await fetch(getApiUrl("/api/admin/doctors"), {
                    headers: { "Authorization": `Bearer ${token}` }
                });
                const docJson = await docRes.json();
                if (docJson.success && Array.isArray(docJson.data)) {
                    latestDoctors = docJson.data.filter((d: any) => d.isActive !== false);
                    setDoctors(latestDoctors);
                }
            } catch (docErr) {
                console.warn("Could not refresh doctors before Excel parse, using cached list:", docErr);
            }

            const result = parseDoctorPricingWorkbook(buffer, samples, latestDoctors);
            setDoctorPriceParseResult(result);
            setClearBlankDoctorCells(false);
            setDoctorPreviewSearch("");
        } catch (err: any) {
            console.error("Doctor pricing Excel parse error:", err);
            showToast("error", err?.message || "Failed to parse doctor pricing Excel file");
        } finally {
            setUploadingDoctorExcel(false);
            if (doctorPriceFileInputRef.current) {
                doctorPriceFileInputRef.current.value = "";
            }
        }
    };

    const computedDoctorPricingDiff = useMemo(() => {
        if (!doctorPriceParseResult) {
            return { updates: [], totalChangedRates: 0 };
        }
        return computeDoctorPricingUpdates(doctorPriceParseResult, samples, clearBlankDoctorCells);
    }, [doctorPriceParseResult, samples, clearBlankDoctorCells]);

    const handleApplyDoctorPricingExcel = async () => {
        if (computedDoctorPricingDiff.updates.length === 0) {
            showToast("error", "No doctor price changes detected to apply");
            return;
        }

        setSavingDoctorExcel(true);
        try {
            const token = localStorage.getItem("adminToken");
            const payload = computedDoctorPricingDiff.updates.map((u) => ({
                sampleId: u.sampleId,
                rates: u.ratesPayload
            }));

            const res = await fetch(getApiUrl("/api/admin/samples/doctor-pricing/bulk"), {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ updates: payload })
            });
            const data = await res.json();
            if (!data.success) {
                showToast("error", data.message || "Failed to update doctor pricing");
                return;
            }

            setDoctorPriceParseResult(null);
            await loadSamples();
            showToast(
                "success",
                data.message ||
                    `Updated ${computedDoctorPricingDiff.totalChangedRates} doctor rate(s)`
            );
        } catch (err: any) {
            console.error("Bulk update doctor pricing failed:", err);
            showToast("error", err?.message || "Failed to save doctor prices");
        } finally {
            setSavingDoctorExcel(false);
        }
    };

    // Handle Upload Excel
    const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const file = files[0];
        const reader = new FileReader();

        reader.onload = async (evt) => {
            try {
                const data = evt.target?.result;
                if (!data) return;

                const workbook = XLSX.read(data, { type: "array" });
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];

                // Parse to json, empty cell -> undefined
                const rawRows: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: "-" });
                console.log("Excel Raw Rows parsed:", rawRows);

                if (rawRows.length === 0) {
                    showToast("error", "No data rows found in excel file");
                    return;
                }

                // Process rows with flexible column matching strategy
                const cleanedRows = rawRows.map((row, index) => {
                    const findValue = (termsList: string[][]) => {
                        const keys = Object.keys(row);
                        for (const terms of termsList) {
                            for (const key of keys) {
                                const normalizedKey = key.toLowerCase().replace(/[\s_\.\-\/]/g, "");
                                const match = terms.every(term => normalizedKey.includes(term));
                                if (match) {
                                    return row[key];
                                }
                            }
                        }
                        return undefined;
                    };

                    const slnoVal = findValue([["sl", "no"], ["s", "no"], ["sno"], ["serial"], ["slno"]]);
                    const organVal = findValue([["organ"]]);
                    const categoryVal = findValue([["category"], ["cat"]]);
                    
                    // Match Test Name or test or name
                    let testNameVal = findValue([["test", "name"], ["testname"]]);
                    if (testNameVal === undefined) {
                        testNameVal = findValue([["test"]]);
                    }
                    if (testNameVal === undefined) {
                        testNameVal = findValue([["name"]]);
                    }

                    const methodVal = findValue([["method"]]);
                    const containerVal = findValue([["container"], ["tube"], ["cap"]]);
                    const sampleUsedForTestVal = findValue([["sample", "used"], ["sampleused"], ["sample"], ["specimen"]]);
                    const reportTimeVal = findValue([["report", "time"], ["reporttime"], ["tat"], ["reporting"]]);
                    const unitsVal = findValue([["units"], ["unit"]]);
                    const referenceRangeVal = findValue([["reference", "range"], ["referencerange"], ["ref", "range"], ["reference"], ["range"]]);
                    const labPriceVal = findValue([["lab", "price"], ["labprice"], ["b2b"]]);
                    const patientPriceVal = findValue([["patient", "price"], ["patientprice"], ["mrp"], ["patient"]]);

                    const clean = (val: any) => {
                        if (val === null || val === undefined) return "-";
                        const s = String(val).trim();
                        return s === "" ? "-" : s;
                    };

                    return {
                        "Sl No": clean(slnoVal),
                        "Organ": clean(organVal),
                        "Category": clean(categoryVal),
                        "Test Name": clean(testNameVal),
                        "Method": clean(methodVal),
                        "Container": clean(containerVal),
                        "Sample Used for test": clean(sampleUsedForTestVal),
                        "Report Time": clean(reportTimeVal),
                        "Units": clean(unitsVal),
                        "Reference Range": clean(referenceRangeVal),
                        "Lab Price": clean(labPriceVal),
                        "Patient Price": clean(patientPriceVal)
                    };
                });

                console.log("Processed Cleaned Rows:", cleanedRows);

                // Filter out rows where Test Name is completely missing or "-"
                const validRows = cleanedRows.filter(r => r["Test Name"] !== "-");
                console.log("Valid Rows to send:", validRows);

                if (validRows.length === 0) {
                    showToast("error", "No rows with a valid Test Name column matched in excel file");
                    return;
                }

                setStagedSamples(validRows);
                setIsImportMode(true);
                showToast("success", `Staged ${validRows.length} samples for review`);
            } catch (err: any) {
                console.error("Excel processing failed:", err);
                showToast("error", "Failed to parse excel file");
            } finally {
                if (fileInputRef.current) fileInputRef.current.value = "";
            }
        };

        reader.readAsArrayBuffer(file);
    };

    const handleSaveAllImported = async () => {
        if (stagedSamples.length === 0) {
            showToast("error", "No staged samples to import");
            return;
        }

        setActionLoading(true);
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/samples/import"), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ samples: stagedSamples })
            });

            const resData = await res.json();
            if (resData.success) {
                showToast("success", `Successfully imported ${resData.count} samples`);
                setStagedSamples([]);
                setIsImportMode(false);
                loadSamples();
            } else {
                showToast("error", resData.message || "Failed to import samples");
            }
        } catch (err) {
            console.error("Failed saving staged samples:", err);
            showToast("error", "Failed to save samples due to network issue");
        } finally {
            setActionLoading(false);
        }
    };

    const handleImportClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    // Dynamic lists of unique filter options
    const categoriesList = useMemo(() => {
        const set = new Set<string>();
        samples.forEach(s => {
            if (s.category && s.category !== "-") set.add(s.category.trim());
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [samples]);

    const organsList = useMemo(() => {
        const set = new Set<string>();
        samples.forEach(s => {
            if (s.organ && s.organ !== "-") set.add(s.organ.trim());
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [samples]);

    const containersList = useMemo(() => {
        const set = new Set<string>();
        samples.forEach(s => {
            if (s.container && s.container !== "-") set.add(s.container.trim());
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [samples]);

    const containerCountsList = useMemo(() => {
        const map = new Map<string, { normKey: string; rawLabel: string; count: number }>();
        samples.forEach(s => {
            const raw = (s.container || "").trim();
            if (!raw || raw === "-" || raw.toLowerCase() === "none") return;
            const normKey = normalizeContainerKey(raw);
            if (!normKey) return;
            const existing = map.get(normKey);
            if (existing) {
                existing.count += 1;
            } else {
                map.set(normKey, { normKey, rawLabel: raw, count: 1 });
            }
        });
        return Array.from(map.values()).sort((a, b) => a.rawLabel.localeCompare(b.rawLabel));
    }, [samples]);

    const unitsList = useMemo(() => {
        const set = new Set<string>();
        samples.forEach(s => {
            const unitVal = (s.units || "").trim();
            if (unitVal && unitVal !== "-") set.add(unitVal);
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [samples]);

    const hasEmptyUnits = useMemo(() => {
        return samples.some(s => {
            const unitVal = (s.units || "").trim();
            return !unitVal || unitVal === "-";
        });
    }, [samples]);

    const toggleSnoSort = () => {
        setSnoSortOrder(prev => prev === "DEFAULT" ? "ASC" : prev === "ASC" ? "DESC" : "DEFAULT");
    };

    const filteredSamples = useMemo(() => {
        const filtered = samples.filter(sample => {
            const q = searchQuery.trim().toLowerCase();
            const matchesSearch = !q || (
                (sample.testName || "").toLowerCase().includes(q) ||
                (sample.organ || "").toLowerCase().includes(q) ||
                (sample.category || "").toLowerCase().includes(q) ||
                (sample.method || "").toLowerCase().includes(q) ||
                (sample.container || "").toLowerCase().includes(q) ||
                resolveContainerDisplay(sample.container, containerAliases).toLowerCase().includes(q) ||
                (sample.sampleUsedForTest || "").toLowerCase().includes(q) ||
                (sample.units || "").toLowerCase().includes(q) ||
                (sample.slno || "").toLowerCase().includes(q)
            );

            const matchesCategory = selectedCategory === "ALL" ||
                (sample.category || "").toLowerCase().trim() === selectedCategory.toLowerCase().trim();

            const matchesOrgan = selectedOrgan === "ALL" ||
                (sample.organ || "").toLowerCase().trim() === selectedOrgan.toLowerCase().trim();

            const matchesContainer = selectedContainer === "ALL" ||
                (sample.container || "").toLowerCase().trim() === selectedContainer.toLowerCase().trim();

            const sampleUnit = (sample.units || "").trim();
            const matchesUnits = selectedUnits === "ALL" ||
                (selectedUnits === "NO_UNIT"
                    ? (!sampleUnit || sampleUnit === "-")
                    : sampleUnit.toLowerCase() === selectedUnits.toLowerCase().trim());

            const hasDoctorRates = Array.isArray(sample.doctorPricing) && sample.doctorPricing.some(dp => 
                (dp.labPrice && dp.labPrice !== "-") || (dp.patientPrice && dp.patientPrice !== "-")
            );

            const matchesPricingStatus = selectedPricingStatus === "ALL" ||
                (selectedPricingStatus === "WITH_DOCTOR_RATES" && hasDoctorRates) ||
                (selectedPricingStatus === "STANDARD_ONLY" && !hasDoctorRates);

            return matchesSearch && matchesCategory && matchesOrgan && matchesContainer && matchesUnits && matchesPricingStatus;
        });

        if (snoSortOrder === "DEFAULT") {
            return filtered;
        }

        return [...filtered].sort((a, b) => {
            const aVal = (a.slno || "").trim();
            const bVal = (b.slno || "").trim();
            const aEmpty = !aVal || aVal === "-";
            const bEmpty = !bVal || bVal === "-";
            if (aEmpty && bEmpty) return 0;
            if (aEmpty) return 1;
            if (bEmpty) return -1;
            const cmp = aVal.localeCompare(bVal, undefined, { numeric: true, sensitivity: "base" });
            return snoSortOrder === "ASC" ? cmp : -cmp;
        });
    }, [samples, searchQuery, selectedCategory, selectedOrgan, selectedContainer, selectedUnits, selectedPricingStatus, snoSortOrder, containerAliases]);

    const hasActiveFilters = searchQuery.trim() !== "" ||
        selectedCategory !== "ALL" ||
        selectedOrgan !== "ALL" ||
        selectedContainer !== "ALL" ||
        selectedUnits !== "ALL" ||
        selectedPricingStatus !== "ALL" ||
        snoSortOrder !== "DEFAULT";

    const resetFilters = () => {
        setSearchQuery("");
        setSelectedCategory("ALL");
        setSelectedOrgan("ALL");
        setSelectedContainer("ALL");
        setSelectedUnits("ALL");
        setSelectedPricingStatus("ALL");
        setSnoSortOrder("DEFAULT");
    };

    // Staging Preview UI
    if (isImportMode) {
        return (
            <div className="space-y-6 animate-in fade-in duration-500">
                {/* Toast Alerts */}
                {toast && (
                    <div className={`fixed bottom-5 right-5 z-50 p-4 rounded-xl shadow-xl flex items-center gap-3 border animate-in slide-in-from-bottom-5 duration-300 ${
                        toast.type === "success" 
                            ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 text-emerald-800 dark:text-emerald-300"
                            : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 text-rose-800 dark:text-rose-300"
                    }`}>
                        {toast.type === "success" ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                        <span className="text-xs font-bold">{toast.msg}</span>
                    </div>
                )}

                {/* Staging Header */}
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-amber-50/60 dark:bg-amber-955/10 border border-amber-200/60 dark:border-amber-900/30 p-5 rounded-2xl shadow-sm">
                    <div>
                        <h1 className="text-xl font-black text-amber-900 dark:text-amber-400 tracking-tight flex items-center gap-2">
                            <span className="p-2 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-350 rounded-lg">
                                <FileSpreadsheet className="w-5 h-5" />
                            </span>
                            Excel Import Staging &amp; Review
                        </h1>
                        <p className="text-amber-800 dark:text-amber-350 text-xs mt-1.5 font-semibold">
                            Review, edit, or delete staged records parsed from Excel. Click "Save &amp; Import All" to commit all {stagedSamples.length} samples to the catalog.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            onClick={() => {
                                if (window.confirm("Are you sure you want to cancel the import? All staged progress will be lost.")) {
                                    setStagedSamples([]);
                                    setIsImportMode(false);
                                }
                            }}
                            className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold rounded-xl text-xs text-slate-650 dark:text-slate-350 transition-all active:scale-95 cursor-pointer shadow-sm"
                        >
                            <X className="w-3.5 h-3.5" />
                            Cancel Import
                        </button>
                        <button
                            onClick={handleSaveAllImported}
                            disabled={actionLoading}
                            className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-md shadow-amber-900/5"
                        >
                            {actionLoading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            Save &amp; Import All ({stagedSamples.length})
                        </button>
                    </div>
                </div>

                {/* Staged Table Grid */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[1000px]">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200/60 dark:border-slate-800">
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-16">Sl No</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Test Name</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Organ</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Category</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Method</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Container</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Sample Used</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Report Time</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Units</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Reference Range</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Lab Price</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Patient Price</th>
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest text-center w-24">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {stagedSamples.length > 0 ? (
                                    stagedSamples.map((sample, index) => (
                                        <tr key={index} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                                            <td className="py-3.5 px-4 text-xs font-bold text-slate-700 dark:text-slate-350">{sample["Sl No"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-black text-slate-900 dark:text-white">{sample["Test Name"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample["Organ"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-650 dark:text-slate-400">
                                                <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200/50 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-md text-[10px] font-extrabold uppercase">
                                                    {sample["Category"]}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample["Method"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample["Container"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample["Sample Used for test"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample["Report Time"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-bold text-blue-600 dark:text-blue-400">{sample["Units"] || sample["Unit"] || "-"}</td>
                                            <td className="py-3.5 px-4 text-xs font-mono text-slate-550 dark:text-slate-450">{sample["Reference Range"]}</td>
                                            <td className="py-3.5 px-4 text-xs font-extrabold text-blue-600 dark:text-blue-400">
                                                {sample["Lab Price"] !== "-" ? `₹${sample["Lab Price"]}` : "-"}
                                            </td>
                                            <td className="py-3.5 px-4 text-xs font-black text-slate-800 dark:text-slate-300">
                                                {sample["Patient Price"] !== "-" ? `₹${sample["Patient Price"]}` : "-"}
                                            </td>
                                            <td className="py-3.5 px-4 text-xs text-center">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button
                                                        onClick={() => handleOpenEditStaged(index, sample)}
                                                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                                                        title="Edit Staged Entry"
                                                    >
                                                        <Edit className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteStaged(index)}
                                                        className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg text-slate-400 hover:text-rose-650 transition-colors cursor-pointer"
                                                        title="Remove Staged Entry"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={13} className="py-16 text-center">
                                            <div className="flex flex-col items-center justify-center gap-3">
                                                <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-955/20 flex items-center justify-center text-amber-505">
                                                    <FileSpreadsheet className="w-6 h-6" />
                                                </div>
                                                <h3 className="text-sm font-black text-slate-850 dark:text-slate-200">No Staged Samples Left</h3>
                                                <p className="text-slate-500 text-xs max-w-xs mx-auto font-medium">
                                                    All items have been removed. Click "Cancel Import" to return to the catalog directory.
                                                </p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Staging Modal Form Drawer */}
                {isFormOpen && (
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-2xl w-full rounded-2xl shadow-2xl relative my-auto animate-in scale-in duration-200">
                            
                            {/* Modal Header */}
                            <div className="flex items-center justify-between p-5 border-b border-slate-150 dark:border-slate-800">
                                <div>
                                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                                        Update Staged Sample Details
                                    </h3>
                                    <p className="text-[10px] text-slate-450 dark:text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                                        Modify Staged Entry parameters before committing to Database
                                    </p>
                                </div>
                                <button
                                    onClick={() => {
                                        setIsFormOpen(false);
                                        resetForm();
                                    }}
                                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-350 transition-colors p-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Modal Body / Form */}
                            <form onSubmit={handleSubmit}>
                                <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                                    
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Sl No</label>
                                            <input
                                                type="text"
                                                value={slno}
                                                onChange={(e) => setSlno(e.target.value)}
                                                placeholder="e.g. 1"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Test Name *</label>
                                            <input
                                                type="text"
                                                required
                                                value={testName}
                                                onChange={(e) => setTestName(e.target.value)}
                                                placeholder="e.g. Fasting Blood Glucose"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Organ Group</label>
                                            <input
                                                type="text"
                                                value={organ}
                                                onChange={(e) => setOrgan(e.target.value)}
                                                placeholder="e.g. Liver / Kidney"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Category</label>
                                            <input
                                                type="text"
                                                value={category}
                                                onChange={(e) => setCategory(e.target.value)}
                                                placeholder="e.g. LFT / RFT / Lipid"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Method Used</label>
                                            <input
                                                type="text"
                                                value={method}
                                                onChange={(e) => setMethod(e.target.value)}
                                                placeholder="e.g. ELISA / CLIA"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Container / Cap Color</label>
                                            <input
                                                type="text"
                                                value={container}
                                                onChange={(e) => setContainer(e.target.value)}
                                                placeholder="e.g. SST Yellow / Lavender EDTA"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Sample Used for Test</label>
                                            <input
                                                type="text"
                                                value={sampleUsedForTest}
                                                onChange={(e) => setSampleUsedForTest(e.target.value)}
                                                placeholder="e.g. Serum / Plasma / Urine"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Report TAT / Time</label>
                                            <input
                                                type="text"
                                                value={reportTime}
                                                onChange={(e) => setReportTime(e.target.value)}
                                                placeholder="e.g. Same Day / 24 Hours"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Units / Unit of Measure</label>
                                            <input
                                                type="text"
                                                value={units}
                                                onChange={(e) => setUnits(e.target.value)}
                                                placeholder="e.g. mg/dL, g/dL, U/L, %"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Biological Reference Range</label>
                                            <input
                                                type="text"
                                                value={referenceRange}
                                                onChange={(e) => setReferenceRange(e.target.value)}
                                                placeholder="e.g. 70 - 110"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Lab B2B Price (₹)</label>
                                            <input
                                                type="text"
                                                value={labPrice}
                                                onChange={(e) => setLabPrice(e.target.value)}
                                                placeholder="e.g. 150"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Patient Price (₹)</label>
                                            <input
                                                type="text"
                                                value={patientPrice}
                                                onChange={(e) => setPatientPrice(e.target.value)}
                                                placeholder="e.g. 250"
                                                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                            />
                                        </div>
                                    </div>

                                </div>

                                {/* Modal Actions */}
                                <div className="p-5 border-t border-slate-150 dark:border-slate-800 flex justify-end gap-3 bg-slate-50 dark:bg-slate-800/30 rounded-b-2xl">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsFormOpen(false);
                                            resetForm();
                                        }}
                                        className="px-4 py-2 border border-slate-200 dark:border-slate-750 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-650 dark:text-slate-400 rounded-xl font-bold text-xs transition-all cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-5 py-2 bg-slate-900 dark:bg-blue-650 hover:bg-slate-850 dark:hover:bg-blue-700 text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                                    >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Save Changes
                                    </button>
                                </div>
                            </form>

                        </div>
                    </div>
                )}
            </div>
        );
    }

    // Default Directory View
    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Toast Alerts */}
            {toast && (
                <div className={`fixed bottom-5 right-5 z-50 p-4 rounded-xl shadow-xl flex items-center gap-3 border animate-in slide-in-from-bottom-5 duration-300 ${
                    toast.type === "success" 
                        ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 text-emerald-800 dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 text-rose-800 dark:text-rose-300"
                }`}>
                    {toast.type === "success" ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                    <span className="text-xs font-bold">{toast.msg}</span>
                </div>
            )}

            {/* Header section */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800/80 p-5 rounded-2xl shadow-sm space-y-4">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-850 dark:text-white tracking-tight flex items-center gap-2">
                            <span className="p-2 bg-blue-50 dark:bg-blue-900/20 text-blue-600 rounded-lg">
                                <Database className="w-5 h-5" />
                            </span>
                            Samples &amp; Tests Directory
                        </h1>
                        <p className="text-slate-500 text-xs mt-1.5 font-semibold">
                            Manage test menus, organ groupings, reference ranges, and laboratory pricing catalog.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <div
                            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xs"
                            title="Default centered heading in reports for single tests without a test-group name"
                        >
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                Report Heading:
                            </span>
                            <input
                                type="text"
                                value={defaultReportHeading}
                                onChange={(e) => setDefaultReportHeading(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleSaveDefaultReportHeading();
                                    }
                                }}
                                placeholder="Blood Test"
                                disabled={userRole !== "admin"}
                                className="w-28 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                            />
                            {userRole === "admin" && (
                                <button
                                    type="button"
                                    onClick={handleSaveDefaultReportHeading}
                                    disabled={savingReportHeading}
                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-[11px] transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                                >
                                    {savingReportHeading ? "Saving..." : "Save"}
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={handleOpenContainerAliasModal}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-sm"
                            title="Assign short display nicknames for long container names across reports, receipts, and UI without modifying backend values"
                        >
                            <Tag className="w-3.5 h-3.5" />
                            Container Nicknames
                            {Object.keys(containerAliases).length > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-600 text-white">
                                    {Object.keys(containerAliases).length}
                                </span>
                            )}
                        </button>
                        {userRole === "admin" && (
                            <>
                                <button
                                    onClick={() => setIsManageInputsOpen(true)}
                                    className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-sm shadow-blue-600/20"
                                >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                    Manage Input Fields
                                </button>
                                <button
                                    onClick={handleDownloadTemplate}
                                    className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold rounded-xl text-xs text-slate-650 dark:text-slate-350 transition-all active:scale-95 cursor-pointer shadow-sm"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    Download Template
                                </button>
                                <button
                                    onClick={handleImportClick}
                                    className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold rounded-xl text-xs text-slate-650 dark:text-slate-350 transition-all active:scale-95 cursor-pointer shadow-sm"
                                >
                                    <Upload className="w-3.5 h-3.5" />
                                    Import Excel
                                </button>
                                <button
                                    onClick={handleExportExcel}
                                    className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold rounded-xl text-xs text-slate-650 dark:text-slate-350 transition-all active:scale-95 cursor-pointer shadow-sm"
                                >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                    Export Excel
                                </button>
                                <button
                                    onClick={handleDeleteAll}
                                    disabled={actionLoading || samples.length === 0}
                                    className="flex items-center gap-1.5 px-3.5 py-2 border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 hover:bg-rose-100 dark:bg-rose-955/20 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-400 font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    title="Permanently delete all samples from catalog"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete All
                                </button>
                                <input 
                                    type="file" 
                                    ref={fileInputRef} 
                                    onChange={handleExcelImport} 
                                    accept=".xlsx, .xls" 
                                    className="hidden" 
                                />
                                <button
                                    onClick={handleOpenAdd}
                                    className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 dark:bg-blue-650 hover:bg-slate-850 dark:hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-md shadow-slate-900/5"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    Add New Sample
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Doctor Pricing Excel Sync Strip: Download on left, Upload on right */}
                <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={handleDownloadDoctorPricingExcel}
                            disabled={downloadingDoctorExcel || samples.length === 0}
                            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-sm shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Download Excel sheet with all tests, standard Lab & Patient prices, and dynamic columns for every active doctor"
                        >
                            {downloadingDoctorExcel ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <Download className="w-3.5 h-3.5" />
                            )}
                            Download Doctor Prices Excel
                        </button>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Dynamic sheet: <strong className="text-slate-800 dark:text-slate-200">{samples.length}</strong> tests &amp;{" "}
                            <strong className="text-blue-600 dark:text-blue-400">{doctors.length}</strong> doctor column{doctors.length === 1 ? "" : "s"}
                        </span>
                    </div>

                    {userRole === "admin" && (
                        <div className="flex items-center gap-2">
                            <input
                                type="file"
                                ref={doctorPriceFileInputRef}
                                onChange={handleDoctorPriceExcelUpload}
                                accept=".xlsx, .xls, .csv"
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => doctorPriceFileInputRef.current?.click()}
                                disabled={uploadingDoctorExcel}
                                className="flex items-center gap-1.5 px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-sm shadow-violet-600/20 disabled:opacity-50"
                                title="Upload Doctor Prices Excel sheet to fetch and update doctor rates across the Samples module"
                            >
                                {uploadingDoctorExcel ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <Upload className="w-3.5 h-3.5" />
                                )}
                                Upload Excel Doctor Prices
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Toolbar: Search, Filters & Doctor Column Selector */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-sm space-y-2.5">
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
                    {/* Search bar - Never shrinks below comfortable width */}
                    <div className="relative w-full md:w-80 lg:w-96 shrink-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Search tests, organ, method, container..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-9 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all shadow-xs"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded cursor-pointer"
                                title="Clear search"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* Filter Pills Group */}
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Category Dropdown Pill */}
                        <div className="relative">
                            <select
                                value={selectedCategory}
                                onChange={(e) => setSelectedCategory(e.target.value)}
                                className={cn(
                                    "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                                    selectedCategory !== "ALL"
                                        ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-extrabold"
                                        : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                )}
                            >
                                <option value="ALL">Category: All ({samples.length})</option>
                                {categoriesList.map(cat => (
                                    <option key={cat} value={cat}>Category: {cat}</option>
                                ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {/* Organ Dropdown Pill */}
                        <div className="relative">
                            <select
                                value={selectedOrgan}
                                onChange={(e) => setSelectedOrgan(e.target.value)}
                                className={cn(
                                    "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                                    selectedOrgan !== "ALL"
                                        ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-extrabold"
                                        : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                )}
                            >
                                <option value="ALL">Organ: All</option>
                                {organsList.map(org => (
                                    <option key={org} value={org}>Organ: {org}</option>
                                ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {/* Container Dropdown Pill */}
                        {containersList.length > 0 && (
                            <div className="relative hidden xl:block">
                                <select
                                    value={selectedContainer}
                                    onChange={(e) => setSelectedContainer(e.target.value)}
                                    className={cn(
                                        "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                                        selectedContainer !== "ALL"
                                            ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-extrabold"
                                            : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    )}
                                >
                                    <option value="ALL">Container: All</option>
                                    {containersList.map(cnt => {
                                        const displayCnt = resolveContainerDisplay(cnt, containerAliases);
                                        const isAliased = hasContainerAlias(cnt, containerAliases);
                                        return (
                                            <option key={cnt} value={cnt}>
                                                Container: {isAliased ? `${displayCnt} (${cnt})` : cnt}
                                            </option>
                                        );
                                    })}
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                        )}

                        {/* Units Filter Dropdown Pill */}
                        {(unitsList.length > 0 || hasEmptyUnits) && (
                            <div className="relative">
                                <select
                                    value={selectedUnits}
                                    onChange={(e) => setSelectedUnits(e.target.value)}
                                    className={cn(
                                        "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                                        selectedUnits !== "ALL"
                                            ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-extrabold"
                                            : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    )}
                                >
                                    <option value="ALL">Units: All</option>
                                    {unitsList.map(unit => (
                                        <option key={unit} value={unit}>Units: {unit}</option>
                                    ))}
                                    {hasEmptyUnits && (
                                        <option value="NO_UNIT">Units: None (-)</option>
                                    )}
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                        )}

                        {/* Sl No Sort Dropdown Pill */}
                        <div className="relative">
                            <select
                                value={snoSortOrder}
                                onChange={(e) => setSnoSortOrder(e.target.value as "DEFAULT" | "ASC" | "DESC")}
                                className={cn(
                                    "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                                    snoSortOrder !== "DEFAULT"
                                        ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-extrabold"
                                        : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                )}
                            >
                                <option value="DEFAULT">Sort S.No: Default</option>
                                <option value="ASC">Sort S.No: 1 → 9 (Asc)</option>
                                <option value="DESC">Sort S.No: 9 → 1 (Desc)</option>
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {/* Doctor Column Quick Selector Pill */}
                        {doctors.length > 0 && (
                            <div className="relative">
                                <select
                                    value={selectedDoctorColumnId || ""}
                                    onChange={(e) => setSelectedDoctorColumnId(e.target.value || null)}
                                    className={cn(
                                        "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                                        selectedDoctorColumnId
                                            ? "bg-blue-600 text-white border-blue-600 shadow-sm font-extrabold"
                                            : "bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100/70"
                                    )}
                                >
                                    <option value="">Doctor Column: Collapsed</option>
                                    {doctors.map(d => (
                                        <option key={d._id} value={d._id}>
                                            Doctor: {d.doctorName} {d.doctorCode ? `(${d.doctorCode})` : ""}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className={cn(
                                    "w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none",
                                    selectedDoctorColumnId ? "text-white" : "text-blue-500"
                                )} />
                            </div>
                        )}

                        {/* Refresh Button */}
                        <button
                            type="button"
                            onClick={loadSamples}
                            className="p-2 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
                            title="Refresh Samples Catalog"
                        >
                            <RefreshCw className={cn("w-4 h-4", loading ? "animate-spin text-blue-600" : "")} />
                        </button>
                    </div>
                </div>

                {/* Sub-bar: Results summary & Active Filters */}
                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            Showing <strong className="text-slate-900 dark:text-white font-extrabold">{filteredSamples.length}</strong> of {samples.length} catalog tests
                        </span>

                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={resetFilters}
                                className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-600 hover:text-rose-700 dark:text-rose-400 hover:underline cursor-pointer ml-1"
                            >
                                <X className="w-3 h-3" />
                                Clear Filters
                            </button>
                        )}
                    </div>

                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium hidden md:inline">
                        Tip: Click &apos;&lt;&apos; on any doctor column header in the table to open its rates
                    </span>
                </div>
            </div>

            {/* List Table container */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[1000px]">
                        <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200/60 dark:border-slate-800">
                                <th
                                    onClick={toggleSnoSort}
                                    className={cn(
                                        "py-3 px-4 text-[10px] font-black uppercase tracking-widest w-20 cursor-pointer select-none transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/80",
                                        snoSortOrder !== "DEFAULT"
                                            ? "text-blue-600 dark:text-blue-400"
                                            : "text-slate-500 dark:text-slate-400"
                                    )}
                                    title="Click to sort by Sl No (Default → Ascending → Descending)"
                                >
                                    <div className="inline-flex items-center gap-1">
                                        <span>Sl No</span>
                                        {snoSortOrder === "ASC" ? (
                                            <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                        ) : snoSortOrder === "DESC" ? (
                                            <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                        ) : (
                                            <ArrowUpDown className="w-3 h-3 opacity-60" />
                                        )}
                                    </div>
                                </th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Test Name</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Organ</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Category</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Method</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Container</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Sample Used</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Report Time</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Units</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Reference Range</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Lab Price</th>
                                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Patient Price</th>
                                {doctors.map((doc) => {
                                    const isSelected = selectedDoctorColumnId === doc._id;

                                    if (isSelected) {
                                        return (
                                            <th
                                                key={doc._id}
                                                className="py-2.5 px-3 text-[10px] font-black uppercase tracking-wider text-center min-w-[220px] border-l-2 border-r-2 border-blue-500 bg-blue-50/95 dark:bg-blue-950/70 shadow-sm align-top"
                                            >
                                                <div className="flex items-center justify-between gap-1 mb-1.5 pb-1 border-b border-blue-200/80 dark:border-blue-800">
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedDoctorColumnId(null)}
                                                        className="p-1 px-1.5 rounded-md bg-blue-100 hover:bg-blue-200 dark:bg-blue-900/60 dark:hover:bg-blue-800 text-blue-700 dark:text-blue-200 transition-colors cursor-pointer flex items-center gap-1 text-[9px] font-black"
                                                        title="Click to collapse this doctor column"
                                                    >
                                                        <ChevronLeft className="w-3.5 h-3.5" />
                                                        <span>Close</span>
                                                    </button>
                                                    <span className="px-1.5 py-0.5 bg-blue-600 text-white text-[8px] font-black rounded uppercase tracking-wider">
                                                        Active Doctor
                                                    </span>
                                                </div>
                                                <div className="flex items-center justify-center gap-1.5 text-blue-800 dark:text-blue-300 font-extrabold truncate max-w-[200px] mx-auto text-xs" title={doc.doctorName}>
                                                    <span className="truncate">{doc.doctorName}</span>
                                                    {doc.doctorCode && (
                                                        <span className="text-[8px] font-mono px-1 py-0.2 bg-blue-200 dark:bg-blue-900 text-blue-900 dark:text-blue-200 rounded shrink-0">
                                                            {doc.doctorCode}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="grid grid-cols-2 gap-1 mt-1.5 text-[8.5px] font-black text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/60 py-1 rounded border border-blue-200/50 dark:border-blue-900/50">
                                                    <span className="text-right pr-2">Lab Price (₹)</span>
                                                    <span className="text-left pl-2 border-l border-slate-300 dark:border-slate-700">Patient Cost (₹)</span>
                                                </div>
                                            </th>
                                        );
                                    }

                                    return (
                                        <th
                                            key={doc._id}
                                            className="py-2.5 px-1 text-[9px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider text-center w-14 min-w-[56px] max-w-[56px] border-l border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-800/40 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 transition-colors align-top"
                                        >
                                            <div className="flex flex-col items-center justify-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedDoctorColumnId(doc._id)}
                                                    className="w-7 h-7 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs transition-all cursor-pointer group"
                                                    title={`Click '<' to open & update pricing for ${doc.doctorName}`}
                                                >
                                                    <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                                                </button>
                                                <div className="text-[8px] font-black text-slate-600 dark:text-slate-400 truncate max-w-[50px] text-center" title={doc.doctorName}>
                                                    {doc.doctorCode || doc.doctorName.replace("Dr. ", "").substring(0, 5)}
                                                </div>
                                            </div>
                                        </th>
                                    );
                                })}
                                {userRole === "admin" && (
                                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest text-center w-24">Actions</th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {loading ? (
                                <tr>
                                    <td colSpan={(userRole === "admin" ? 13 : 12) + doctors.length} className="py-12 text-center">
                                        <div className="flex flex-col items-center justify-center gap-3">
                                            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                                            <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Loading Samples Catalog...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredSamples.length > 0 ? (
                                filteredSamples.map((sample) => (
                                    <tr key={sample._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                                        <td className="py-3.5 px-4 text-xs font-bold text-slate-700 dark:text-slate-350">{sample.slno}</td>
                                        <td className="py-3.5 px-4 text-xs font-black text-slate-900 dark:text-white">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span>{sample.testName}</span>
                                                {sample.reportNote && sample.reportNote.trim() !== "" && (
                                                    <span
                                                        className="px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 rounded text-[9px] font-extrabold uppercase"
                                                        title="Has report clinical note"
                                                    >
                                                        Note
                                                    </span>
                                                )}
                                                {sample.specialNote && sample.specialNote.trim() !== "" && (
                                                    <span
                                                        className="px-1.5 py-0.5 bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 rounded text-[9px] font-extrabold uppercase"
                                                        title={`Special Note: ${sample.specialNote}`}
                                                    >
                                                        Special Note
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample.organ}</td>
                                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-650 dark:text-slate-400">
                                            <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200/50 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-md text-[10px] font-extrabold uppercase">
                                                {sample.category}
                                            </span>
                                        </td>
                                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample.method}</td>
                                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-650 dark:text-slate-400">
                                            {hasContainerAlias(sample.container, containerAliases) ? (
                                                <div className="flex flex-col gap-0.5" title={`Stored in backend as: ${sample.container}`}>
                                                    <span className="font-bold text-indigo-700 dark:text-indigo-300">
                                                        {resolveContainerDisplay(sample.container, containerAliases)}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 font-medium truncate max-w-[160px]">
                                                        {sample.container}
                                                    </span>
                                                </div>
                                            ) : (
                                                sample.container
                                            )}
                                        </td>
                                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample.sampleUsedForTest}</td>
                                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 dark:text-slate-400">{sample.reportTime}</td>
                                        <td className="py-3.5 px-4 text-xs font-bold text-blue-600 dark:text-blue-400">{sample.units || "-"}</td>
                                        <td className="py-3.5 px-4 text-xs font-mono text-slate-550 dark:text-slate-450">{sample.referenceRange}</td>
                                        <td className="py-3.5 px-4 text-xs font-extrabold text-blue-600 dark:text-blue-400">
                                            {sample.slno !== "-" ? `₹${sample.labPrice}` : "-"}
                                        </td>
                                        <td className="py-3.5 px-4 text-xs font-black text-slate-800 dark:text-slate-300">
                                            {sample.patientPrice !== "-" ? `₹${sample.patientPrice}` : "-"}
                                        </td>
                                        {doctors.map((doc) => {
                                            const isSelected = selectedDoctorColumnId === doc._id;
                                            const pricing = (sample.doctorPricing || []).find((dp) => {
                                                const docId = typeof dp.doctorId === "object" ? (dp.doctorId as any)._id : dp.doctorId;
                                                return String(docId) === String(doc._id);
                                            });
                                            const hasPricing = Boolean((pricing?.labPrice && pricing.labPrice !== "-") || (pricing?.patientPrice && pricing.patientPrice !== "-"));

                                            if (isSelected) {
                                                return (
                                                    <td
                                                        key={doc._id}
                                                        className="py-2.5 px-3 text-xs border-l-2 border-r-2 border-blue-400 bg-blue-50/20 dark:bg-blue-950/20"
                                                    >
                                                        <DoctorPriceInputs
                                                            sampleId={sample._id}
                                                            doctorId={doc._id}
                                                            initialLabPrice={pricing?.labPrice && pricing.labPrice !== "-" ? pricing.labPrice : ""}
                                                            initialPatientPrice={pricing?.patientPrice && pricing.patientPrice !== "-" ? pricing.patientPrice : ""}
                                                            onSave={handleUpdateDoctorPricing}
                                                            disabled={userRole !== "admin"}
                                                        />
                                                    </td>
                                                );
                                            }

                                            return (
                                                <td
                                                    key={doc._id}
                                                    onClick={() => userRole === "admin" && setSelectedDoctorColumnId(doc._id)}
                                                    className="py-2 px-1 text-center border-l border-slate-100 dark:border-slate-800/80 w-14 min-w-[56px] max-w-[56px] cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition-colors"
                                                    title={userRole === "admin" ? `Click to open pricing for ${doc.doctorName}` : undefined}
                                                >
                                                    {hasPricing ? (
                                                        <div className="flex flex-col items-center text-[10px] font-black leading-tight">
                                                            <span className="text-slate-700 dark:text-slate-300">₹{pricing?.labPrice || "-"}</span>
                                                            <span className="text-[9px] text-blue-600 dark:text-blue-400 font-extrabold">₹{pricing?.patientPrice || "-"}</span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-300 dark:text-slate-600 text-xs font-bold">—</span>
                                                    )}
                                                </td>
                                            );
                                        })}
                                        {userRole === "admin" && (
                                            <td className="py-3.5 px-4 text-xs text-center">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button
                                                        onClick={() => handleOpenEdit(sample)}
                                                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                                                        title="Edit Entry"
                                                    >
                                                        <Edit className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(sample._id)}
                                                        className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg text-slate-400 hover:text-rose-650 transition-colors cursor-pointer"
                                                        title="Delete Entry"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={(userRole === "admin" ? 13 : 12) + doctors.length} className="py-16 text-center">
                                        <div className="flex flex-col items-center justify-center gap-3">
                                            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                                                <FileSpreadsheet className="w-6 h-6" />
                                            </div>
                                            <h3 className="text-sm font-black text-slate-800 dark:text-slate-200">No Samples Found</h3>
                                            <p className="text-slate-500 text-xs max-w-xs mx-auto font-medium">
                                                Search query didn't match any records. Try adjusting query or click "Add New Sample" to manually create one.
                                            </p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal Drawer Form */}
            {isFormOpen && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-2xl w-full rounded-2xl shadow-2xl relative my-auto animate-in scale-in duration-200">
                        
                        {/* Modal Header */}
                        <div className="flex items-center justify-between p-5 border-b border-slate-150 dark:border-slate-800">
                            <div>
                                <h3 className="text-base font-black text-slate-900 dark:text-white">
                                    {editingSample ? "Update Sample & Test Details" : "Add New Sample & Test"}
                                </h3>
                                <p className="text-[10px] text-slate-450 dark:text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                                    Configure Catalog Parameters and Pricing Info
                                </p>
                            </div>
                            <button
                                onClick={() => setIsFormOpen(false)}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-350 transition-colors p-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Modal Body / Form */}
                        <form onSubmit={handleSubmit}>
                            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                                
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Sl No</label>
                                        <input
                                            type="text"
                                            value={slno}
                                            onChange={(e) => setSlno(e.target.value)}
                                            placeholder="e.g. 1"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Test Name *</label>
                                        <input
                                            type="text"
                                            required
                                            value={testName}
                                            onChange={(e) => setTestName(e.target.value)}
                                            placeholder="e.g. Fasting Blood Glucose"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Organ Group</label>
                                        <input
                                            type="text"
                                            value={organ}
                                            onChange={(e) => setOrgan(e.target.value)}
                                            placeholder="e.g. Liver / Kidney"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Category</label>
                                        <input
                                            type="text"
                                            value={category}
                                            onChange={(e) => setCategory(e.target.value)}
                                            placeholder="e.g. LFT / RFT / Lipid"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Method Used</label>
                                        <input
                                            type="text"
                                            value={method}
                                            onChange={(e) => setMethod(e.target.value)}
                                            placeholder="e.g. ELISA / CLIA"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Container / Cap Color</label>
                                        <input
                                            type="text"
                                            value={container}
                                            onChange={(e) => setContainer(e.target.value)}
                                            placeholder="e.g. SST Yellow / Lavender EDTA"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Sample Used for Test</label>
                                        <input
                                            type="text"
                                            value={sampleUsedForTest}
                                            onChange={(e) => setSampleUsedForTest(e.target.value)}
                                            placeholder="e.g. Serum / Plasma / Urine"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Report TAT / Time</label>
                                        <input
                                            type="text"
                                            value={reportTime}
                                            onChange={(e) => setReportTime(e.target.value)}
                                            placeholder="e.g. Same Day / 24 Hours"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Units / Unit of Measure</label>
                                        <input
                                            type="text"
                                            value={units}
                                            onChange={(e) => setUnits(e.target.value)}
                                            placeholder="e.g. mg/dL, g/dL, U/L, %"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Biological Reference Range</label>
                                        <input
                                            type="text"
                                            value={referenceRange}
                                            onChange={(e) => setReferenceRange(e.target.value)}
                                            placeholder="e.g. 70 - 110"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Lab B2B Price (₹)</label>
                                        <input
                                            type="text"
                                            value={labPrice}
                                            onChange={(e) => setLabPrice(e.target.value)}
                                            placeholder="e.g. 150"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">Patient Price (₹)</label>
                                        <input
                                            type="text"
                                            value={patientPrice}
                                            onChange={(e) => setPatientPrice(e.target.value)}
                                            placeholder="e.g. 250"
                                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-205"
                                        />
                                    </div>
                                </div>

                                <ReportNotePointsEditor
                                    value={reportNote}
                                    onChange={setReportNote}
                                />

                                <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] font-bold text-slate-550 dark:text-slate-450 uppercase">
                                            Special Note (Optional)
                                        </label>
                                        <span className="text-[9.5px] font-semibold text-slate-400">
                                            Displayed under Test Method in Report only if filled
                                        </span>
                                    </div>
                                    <textarea
                                        rows={2}
                                        value={specialNote}
                                        onChange={(e) => setSpecialNote(e.target.value)}
                                        placeholder="Enter special note to display below Test Method in the report (leave blank to omit)..."
                                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-200 resize-y"
                                    />
                                </div>

                                {doctors.length > 0 && (
                                    <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                                Doctor Specific Rates (Referral Module)
                                            </label>
                                            <span className="text-[9px] text-slate-400 font-semibold">
                                                Overrides standard price for patients referred by this doctor
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto p-1 custom-scrollbar">
                                            {doctors.map((doc) => (
                                                <div key={doc._id} className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 flex flex-col gap-1.5">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-xs font-black text-slate-850 dark:text-white truncate" title={doc.doctorName}>
                                                            {doc.doctorName}
                                                        </span>
                                                        {doc.doctorCode && (
                                                            <span className="text-[8px] font-mono font-bold text-blue-600 dark:text-blue-400 px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/30 rounded">
                                                                {doc.doctorCode}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <div>
                                                            <span className="text-[9px] text-slate-400 font-bold block mb-0.5">Lab Price (₹)</span>
                                                            <input
                                                                type="text"
                                                                placeholder="e.g. 150"
                                                                value={doctorPricingForm[doc._id]?.labPrice || ""}
                                                                onChange={(e) => setDoctorPricingForm((prev) => ({
                                                                    ...prev,
                                                                    [doc._id]: {
                                                                        labPrice: e.target.value,
                                                                        patientPrice: prev[doc._id]?.patientPrice || ""
                                                                    }
                                                                }))}
                                                                className="w-full px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-blue-500 outline-none"
                                                            />
                                                        </div>
                                                        <div>
                                                            <span className="text-[9px] text-slate-400 font-bold block mb-0.5">Patient Cost (₹)</span>
                                                            <input
                                                                type="text"
                                                                placeholder="e.g. 200"
                                                                value={doctorPricingForm[doc._id]?.patientPrice || ""}
                                                                onChange={(e) => setDoctorPricingForm((prev) => ({
                                                                    ...prev,
                                                                    [doc._id]: {
                                                                        labPrice: prev[doc._id]?.labPrice || "",
                                                                        patientPrice: e.target.value
                                                                    }
                                                                }))}
                                                                className="w-full px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-blue-600 dark:text-blue-400 focus:ring-1 focus:ring-blue-500 outline-none"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                            </div>

                            {/* Modal Actions */}
                            <div className="p-5 border-t border-slate-150 dark:border-slate-800 flex justify-end gap-3 bg-slate-50 dark:bg-slate-800/30 rounded-b-2xl">
                                <button
                                    type="button"
                                    onClick={() => setIsFormOpen(false)}
                                    className="px-4 py-2 border border-slate-200 dark:border-slate-750 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-650 dark:text-slate-400 rounded-xl font-bold text-xs transition-all cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={actionLoading}
                                    className="px-5 py-2 bg-slate-900 dark:bg-blue-650 hover:bg-slate-850 dark:hover:bg-blue-700 text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                                >
                                    {actionLoading ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                    )}
                                    {editingSample ? "Save Changes" : "Create Sample"}
                                </button>
                            </div>
                        </form>

                    </div>
                </div>
            )}

            {/* Manage Input Fields Modal */}
            <ManageInputFieldsModal
                isOpen={isManageInputsOpen}
                onClose={() => setIsManageInputsOpen(false)}
            />

            {/* Global Container Display Nicknames Modal */}
            {isContainerAliasModalOpen && (
                <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
                        {/* Header */}
                        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                                    <Tag className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide">
                                        Container Display Nicknames
                                    </h3>
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                                        Condense long container names for Reports, Receipts &amp; UI while keeping backend container values untouched.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsContainerAliasModalOpen(false)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Search Bar */}
                        <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
                            <div className="relative flex-1">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={aliasSearch}
                                    onChange={(e) => setAliasSearch(e.target.value)}
                                    placeholder="Search container names or nicknames..."
                                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <span className="text-[11px] font-bold text-slate-500 shrink-0">
                                {containerCountsList.length} Unique Container{containerCountsList.length !== 1 ? "s" : ""}
                            </span>
                        </div>

                        {/* Container List */}
                        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                            {containerCountsList.length === 0 ? (
                                <div className="p-8 text-center text-xs font-bold text-slate-400">
                                    No container names configured on samples yet.
                                </div>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            <th className="py-2.5 px-3">Stored Backend Container</th>
                                            <th className="py-2.5 px-3 text-center w-20">Tests</th>
                                            <th className="py-2.5 px-3 w-72">Display Nickname (Reports &amp; UI)</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {containerCountsList
                                            .filter((c) => {
                                                const q = aliasSearch.trim().toLowerCase();
                                                if (!q) return true;
                                                const draftVal = (aliasDraft[c.normKey] || "").toLowerCase();
                                                return c.rawLabel.toLowerCase().includes(q) || draftVal.includes(q);
                                            })
                                            .map((item) => {
                                                const currentNick = aliasDraft[item.normKey] || "";
                                                return (
                                                    <tr key={item.normKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                                        <td className="py-3 px-3">
                                                            <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200/70 dark:border-slate-700">
                                                                {item.rawLabel}
                                                            </span>
                                                        </td>
                                                        <td className="py-3 px-3 text-center">
                                                            <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[10px] font-black">
                                                                {item.count}
                                                            </span>
                                                        </td>
                                                        <td className="py-3 px-3">
                                                            <div className="flex items-center gap-1.5">
                                                                <input
                                                                    type="text"
                                                                    value={currentNick}
                                                                    onChange={(e) =>
                                                                        setAliasDraft((prev) => ({
                                                                            ...prev,
                                                                            [item.normKey]: e.target.value,
                                                                        }))
                                                                    }
                                                                    placeholder={item.rawLabel}
                                                                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-slate-400 placeholder:font-normal"
                                                                />
                                                                {currentNick.trim() !== "" && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setAliasDraft((prev) => {
                                                                                const next = { ...prev };
                                                                                delete next[item.normKey];
                                                                                return next;
                                                                            })
                                                                        }
                                                                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer shrink-0"
                                                                        title="Reset to original backend container name"
                                                                    >
                                                                        <X className="w-3.5 h-3.5" />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Leave blank to display the original stored container name.
                            </span>
                            <div className="flex items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setIsContainerAliasModalOpen(false)}
                                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-xs transition-all cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSaveContainerAliases}
                                    disabled={savingAliases}
                                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
                                >
                                    {savingAliases ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                    )}
                                    Save Nicknames
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Doctor Pricing Excel Upload Review & Apply Modal */}
            {doctorPriceParseResult && (
                <div className="fixed inset-0 z-[230] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
                        {/* Header */}
                        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400">
                                    <FileSpreadsheet className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide">
                                        Review &amp; Apply Doctor Prices from Excel
                                    </h3>
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                                        Standard Lab &amp; Patient prices remain unchanged; only matched doctor-specific rates will update.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDoctorPriceParseResult(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Summary Metrics */}
                        <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Tests Matched</div>
                                    <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                                        {doctorPriceParseResult.parsedRows.length}
                                        <span className="text-xs font-bold text-slate-400 ml-1">/ {doctorPriceParseResult.totalRowsScanned}</span>
                                    </div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/60">
                                    <div className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">Doctors Matched</div>
                                    <div className="text-base font-black text-blue-700 dark:text-blue-300 mt-0.5">
                                        {doctorPriceParseResult.detectedDoctors.length}
                                    </div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60">
                                    <div className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Tests To Update</div>
                                    <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                                        {computedDoctorPricingDiff.updates.length}
                                    </div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/60">
                                    <div className="text-[10px] font-black uppercase tracking-wider text-violet-600 dark:text-violet-400">Doctor Rates Changed</div>
                                    <div className="text-base font-black text-violet-700 dark:text-violet-300 mt-0.5">
                                        {computedDoctorPricingDiff.totalChangedRates}
                                    </div>
                                </div>
                            </div>

                            {/* Warnings for unmatched columns or tests */}
                            {(doctorPriceParseResult.unmatchedDoctorHeaders.length > 0 ||
                                doctorPriceParseResult.unmatchedTestNames.length > 0) && (
                                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                                    {doctorPriceParseResult.unmatchedDoctorHeaders.length > 0 && (
                                        <div>
                                            <strong className="font-black">Unmatched doctor column(s): </strong>
                                            <span>{doctorPriceParseResult.unmatchedDoctorHeaders.join(", ")}</span>
                                        </div>
                                    )}
                                    {doctorPriceParseResult.unmatchedTestNames.length > 0 && (
                                        <div>
                                            <strong className="font-black">Unmatched test(s) ({doctorPriceParseResult.unmatchedTestNames.length}): </strong>
                                            <span>
                                                {doctorPriceParseResult.unmatchedTestNames.slice(0, 6).join(", ")}
                                                {doctorPriceParseResult.unmatchedTestNames.length > 6
                                                    ? ` and ${doctorPriceParseResult.unmatchedTestNames.length - 6} more`
                                                    : ""}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Filter + blank handling option */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="relative flex-1 max-w-sm">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={doctorPreviewSearch}
                                        onChange={(e) => setDoctorPreviewSearch(e.target.value)}
                                        placeholder="Filter changed tests or doctor name..."
                                        className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-violet-500"
                                    />
                                </div>
                                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={clearBlankDoctorCells}
                                        onChange={(e) => setClearBlankDoctorCells(e.target.checked)}
                                        className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                                    />
                                    Clear existing rate if Excel cell is blank
                                </label>
                            </div>
                        </div>

                        {/* Diff Preview List */}
                        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                            {computedDoctorPricingDiff.updates.length === 0 ? (
                                <div className="p-10 text-center space-y-2">
                                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                                    <p className="text-sm font-black text-slate-800 dark:text-slate-200">
                                        No price changes detected
                                    </p>
                                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                        All matched doctor rates in the uploaded Excel match the current catalog values.
                                    </p>
                                </div>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            <th className="py-2 px-3 w-16">Sl No</th>
                                            <th className="py-2 px-3">Test Name</th>
                                            <th className="py-2 px-3">Doctor Rate Updates</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {computedDoctorPricingDiff.updates
                                            .filter((u) => {
                                                const q = doctorPreviewSearch.trim().toLowerCase();
                                                if (!q) return true;
                                                return (
                                                    u.testName.toLowerCase().includes(q) ||
                                                    u.slno.toLowerCase().includes(q) ||
                                                    u.diffs.some((d) =>
                                                        d.doctorName.toLowerCase().includes(q) ||
                                                        (d.doctorCode || "").toLowerCase().includes(q)
                                                    )
                                                );
                                            })
                                            .map((item) => (
                                                <tr key={item.sampleId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                                                    <td className="py-3 px-3 text-xs font-bold text-slate-500">{item.slno}</td>
                                                    <td className="py-3 px-3 text-xs font-black text-slate-900 dark:text-white">{item.testName}</td>
                                                    <td className="py-3 px-3">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {item.diffs.map((d) => (
                                                                <span
                                                                    key={d.doctorId}
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/60 text-[11px] font-bold text-slate-800 dark:text-slate-200"
                                                                >
                                                                    <span className="font-black text-violet-700 dark:text-violet-300">
                                                                        {d.doctorName}
                                                                        {d.doctorCode ? ` (${d.doctorCode})` : ""}:
                                                                    </span>
                                                                    <span>
                                                                        Lab{" "}
                                                                        <span className="text-slate-400 line-through">{d.prevLab}</span>
                                                                        {" -> "}
                                                                        <strong className="text-emerald-700 dark:text-emerald-400">
                                                                            {d.nextLab === "-" ? "-" : `₹${d.nextLab}`}
                                                                        </strong>
                                                                    </span>
                                                                    <span className="text-slate-300 dark:text-slate-600">|</span>
                                                                    <span>
                                                                        Patient{" "}
                                                                        <span className="text-slate-400 line-through">{d.prevPatient}</span>
                                                                        {" -> "}
                                                                        <strong className="text-blue-700 dark:text-blue-400">
                                                                            {d.nextPatient === "-" ? "-" : `₹${d.nextPatient}`}
                                                                        </strong>
                                                                    </span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Matched doctors:{" "}
                                {doctorPriceParseResult.detectedDoctors
                                    .slice(0, 4)
                                    .map((d) => d.doctorName)
                                    .join(", ")}
                                {doctorPriceParseResult.detectedDoctors.length > 4
                                    ? ` +${doctorPriceParseResult.detectedDoctors.length - 4} more`
                                    : ""}
                            </span>
                            <div className="flex items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setDoctorPriceParseResult(null)}
                                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-xs transition-all cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleApplyDoctorPricingExcel}
                                    disabled={savingDoctorExcel || computedDoctorPricingDiff.updates.length === 0}
                                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {savingDoctorExcel ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                    )}
                                    Apply {computedDoctorPricingDiff.totalChangedRates} Rate Update{computedDoctorPricingDiff.totalChangedRates === 1 ? "" : "s"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}


function DoctorPriceInputs({
    sampleId,
    doctorId,
    initialLabPrice,
    initialPatientPrice,
    onSave,
    disabled
}: {
    sampleId: string;
    doctorId: string;
    initialLabPrice: string;
    initialPatientPrice: string;
    onSave: (sampleId: string, doctorId: string, lab: string, patient: string) => Promise<void>;
    disabled?: boolean;
}) {
    const [lab, setLab] = useState(initialLabPrice);
    const [patient, setPatient] = useState(initialPatientPrice);
    const [isSaved, setIsSaved] = useState(false);

    useEffect(() => {
        setLab(initialLabPrice);
        setPatient(initialPatientPrice);
    }, [initialLabPrice, initialPatientPrice]);

    const handleBlur = () => {
        if (lab !== initialLabPrice || patient !== initialPatientPrice) {
            onSave(sampleId, doctorId, lab, patient);
            setIsSaved(true);
            setTimeout(() => setIsSaved(false), 2000);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
            (e.target as HTMLInputElement).blur();
        }
    };

    if (disabled) {
        return (
            <div className="grid grid-cols-2 gap-1 text-[11px] font-semibold text-center text-slate-650 dark:text-slate-350">
                <span>{lab ? `₹${lab}` : "-"}</span>
                <span className="border-l border-slate-200 dark:border-slate-700">{patient ? `₹${patient}` : "-"}</span>
            </div>
        );
    }

    return (
        <div className="flex items-center gap-1.5 justify-center relative">
            <input
                type="text"
                placeholder="Lab ₹"
                value={lab}
                onChange={(e) => setLab(e.target.value)}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                className="w-16 px-1.5 py-1 text-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-[11px] font-bold text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-[9.5px] placeholder:font-normal placeholder:text-slate-400"
                title="Lab Price for this doctor"
            />
            <span className="text-slate-300 dark:text-slate-700 font-bold">|</span>
            <input
                type="text"
                placeholder="Patient ₹"
                value={patient}
                onChange={(e) => setPatient(e.target.value)}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                className="w-16 px-1.5 py-1 text-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-[11px] font-black text-blue-600 dark:text-blue-400 focus:ring-1 focus:ring-blue-500 outline-none transition-all placeholder:text-[9.5px] placeholder:font-normal placeholder:text-slate-400"
                title="Patient Cost for this doctor"
            />
            {isSaved && (
                <span className="absolute -top-3.5 right-0 text-[8.5px] font-black text-emerald-600 bg-emerald-50 dark:bg-emerald-950/80 px-1 py-0.2 rounded border border-emerald-200/50 shadow-sm animate-in fade-in">
                    Saved
                </span>
            )}
        </div>
    );
}
