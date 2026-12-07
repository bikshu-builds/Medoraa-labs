"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Layers,
  Plus,
  Search,
  Edit,
  Trash2,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronDown,
  Check,
  AlertCircle,
  Loader2,
  Tag,
  Activity,
  FileSpreadsheet,
  CheckCircle2,
  ShieldAlert,
  Download,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getApiUrl } from "@/lib/api";
import {
  parseProfileDoctorPricingWorkbook,
  computeProfilePricingUpdates,
  ProfilePricingParseResult,
} from "@/lib/doctorPricingExcel";

interface DoctorPricingItem {
  doctorId: string | { _id: string; doctorName: string; doctorCode?: string };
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
  slno?: string;
  organ?: string;
  category?: string;
  testName: string;
  method?: string;
  container?: string;
  patientPrice?: string;
  labPrice?: string;
}

interface ProfileItem {
  _id: string;
  profileName: string;
  code?: string;
  description?: string;
  tests: SampleItem[];
  labPrice: string;
  patientPrice: string;
  doctorPricing?: DoctorPricingItem[];
  isActive?: boolean;
  createdAt?: string;
}

export default function ProfilesManagementPage() {
  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPricingStatus, setSelectedPricingStatus] = useState<"ALL" | "WITH_DOCTOR_RATES" | "STANDARD_ONLY">("ALL");

  // Accordion for doctor columns: exactly one open at a time or null
  const [selectedDoctorColumnId, setSelectedDoctorColumnId] = useState<string | null>(null);

  // Per-profile Excel Download / Upload states
  const profileExcelInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetProfileRef = useRef<ProfileItem | null>(null);
  const [downloadingProfileId, setDownloadingProfileId] = useState<string | null>(null);
  const [parsingProfileExcel, setParsingProfileExcel] = useState(false);
  const [savingProfileExcel, setSavingProfileExcel] = useState(false);
  const [profileParseResult, setProfileParseResult] = useState<ProfilePricingParseResult | null>(null);
  const [clearBlankProfileCells, setClearBlankProfileCells] = useState(false);
  const [includeStdProfilePrices, setIncludeStdProfilePrices] = useState(true);

  // Modal form states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ProfileItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [userRole, setUserRole] = useState<string>("admin");

  // Form fields
  const [profileName, setProfileName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [labPrice, setLabPrice] = useState("");
  const [patientPrice, setPatientPrice] = useState("");
  const [doctorPricingForm, setDoctorPricingForm] = useState<{
    [doctorId: string]: { labPrice: string; patientPrice: string };
  }>({});

  // Search inside modal test selector
  const [testSearchQuery, setTestSearchQuery] = useState("");
  const [testCategoryFilter, setTestCategoryFilter] = useState("ALL");
  const [expandedProfileTests, setExpandedProfileTests] = useState<{ [profileId: string]: boolean }>({});

  // Toast notifications
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const showToast = (type: "success" | "error", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const role = localStorage.getItem("adminRole");
    if (role) setUserRole(role);
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    await Promise.all([loadProfiles(), loadSamples(), loadDoctors()]);
    setLoading(false);
  };

  const loadProfiles = async () => {
    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl("/api/admin/profiles"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setProfiles(data.data);
      }
    } catch (err) {
      console.error("Error loading profiles:", err);
      showToast("error", "Failed to load profiles catalog");
    }
  };

  const loadSamples = async () => {
    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl("/api/admin/samples"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setSamples(data.data);
      }
    } catch (err) {
      console.error("Error loading samples:", err);
    }
  };

  const loadDoctors = async () => {
    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl("/api/admin/doctors"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setDoctors(data.data.filter((d: any) => d.isActive !== false));
      }
    } catch (err) {
      console.error("Error loading doctors:", err);
    }
  };

  // Inline Doctor Price update for a profile
  const handleUpdateDoctorPricing = async (
    profileId: string,
    doctorId: string,
    labPriceVal: string,
    patientPriceVal: string
  ) => {
    setProfiles((prev) =>
      prev.map((p) => {
        if (p._id !== profileId) return p;
        const currentPricing = Array.isArray(p.doctorPricing) ? [...p.doctorPricing] : [];
        const idx = currentPricing.findIndex((dp) => {
          const docId = typeof dp.doctorId === "object" ? dp.doctorId?._id : dp.doctorId;
          return String(docId) === String(doctorId);
        });
        const cleanLab = labPriceVal.trim() === "" ? "-" : labPriceVal.trim();
        const cleanPatient = patientPriceVal.trim() === "" ? "-" : patientPriceVal.trim();

        if (idx > -1) {
          currentPricing[idx] = { ...currentPricing[idx], labPrice: cleanLab, patientPrice: cleanPatient };
        } else {
          currentPricing.push({ doctorId, labPrice: cleanLab, patientPrice: cleanPatient });
        }
        return { ...p, doctorPricing: currentPricing };
      })
    );

    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl(`/api/admin/profiles/${profileId}/doctor-pricing`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          doctorId,
          labPrice: labPriceVal,
          patientPrice: patientPriceVal,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        showToast("error", data.message || "Failed to update doctor rate");
        loadProfiles();
      }
    } catch (err: any) {
      showToast("error", err.message || "Error updating doctor pricing");
      loadProfiles();
    }
  };

  // Download individual Profile's Excel sheet (Standard prices, included tests & all active doctors)
  const handleDownloadProfileExcel = async (profile: ProfileItem) => {
    setDownloadingProfileId(profile._id);
    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl(`/api/admin/profiles/${profile._id}/doctor-pricing/export`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || "Failed to download profile Excel sheet");
      }
      const blob = await res.blob();
      const safeName = (profile.profileName || "profile")
        .replace(/[\\/?*\[\]:]/g, " ")
        .trim()
        .replace(/\s+/g, "_");
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}_doctor_pricing.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      loadDoctors();
      showToast("success", `Downloaded Excel sheet for ${profile.profileName}`);
    } catch (err: any) {
      console.error("Profile Excel download error:", err);
      showToast("error", err?.message || "Failed to download profile Excel");
    } finally {
      setDownloadingProfileId(null);
    }
  };

  // Trigger hidden file picker for an individual profile
  const handleTriggerProfileUpload = (profile: ProfileItem) => {
    uploadTargetProfileRef.current = profile;
    if (profileExcelInputRef.current) {
      profileExcelInputRef.current.click();
    }
  };

  // Parse uploaded Excel for the target profile and open preview modal
  const handleProfileExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    const targetProfile = uploadTargetProfileRef.current;
    if (!files || files.length === 0 || !targetProfile) return;

    const file = files[0];
    setParsingProfileExcel(true);
    try {
      const buffer = await file.arrayBuffer();

      // Refresh active doctors so newly created doctors are matched immediately
      let latestDoctors = doctors;
      try {
        const token = localStorage.getItem("adminToken");
        const docRes = await fetch(getApiUrl("/api/admin/doctors"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const docJson = await docRes.json();
        if (docJson.success && Array.isArray(docJson.data)) {
          latestDoctors = docJson.data.filter((d: any) => d.isActive !== false);
          setDoctors(latestDoctors);
        }
      } catch (docErr) {
        console.warn("Could not refresh doctors before Excel parse, using cached list:", docErr);
      }

      const parsed = parseProfileDoctorPricingWorkbook(buffer, targetProfile, latestDoctors);
      setProfileParseResult(parsed);
      setClearBlankProfileCells(false);
      setIncludeStdProfilePrices(true);
    } catch (err: any) {
      console.error("Profile Excel parse error:", err);
      showToast("error", err?.message || "Failed to parse profile Excel file");
    } finally {
      setParsingProfileExcel(false);
      if (profileExcelInputRef.current) {
        profileExcelInputRef.current.value = "";
      }
    }
  };

  const targetProfileForModal = useMemo(() => {
    if (!profileParseResult) return null;
    return profiles.find((p) => p._id === profileParseResult.profileId) || null;
  }, [profileParseResult, profiles]);

  const computedProfileDiff = useMemo(() => {
    if (!profileParseResult || !targetProfileForModal) return null;
    return computeProfilePricingUpdates(
      profileParseResult,
      targetProfileForModal,
      clearBlankProfileCells,
      includeStdProfilePrices
    );
  }, [profileParseResult, targetProfileForModal, clearBlankProfileCells, includeStdProfilePrices]);

  const handleApplyProfileExcel = async () => {
    if (!profileParseResult || !computedProfileDiff || computedProfileDiff.totalChangedCount === 0) {
      showToast("error", "No price changes detected to apply");
      return;
    }

    setSavingProfileExcel(true);
    try {
      const token = localStorage.getItem("adminToken");
      const body: Record<string, any> = {
        rates: computedProfileDiff.ratesPayload,
      };
      if (computedProfileDiff.stdChanged) {
        body.labPrice = computedProfileDiff.nextStdLab;
        body.patientPrice = computedProfileDiff.nextStdPatient;
      }

      const res = await fetch(
        getApiUrl(`/api/admin/profiles/${profileParseResult.profileId}/doctor-pricing/bulk`),
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        }
      );
      const data = await res.json();
      if (!data.success) {
        showToast("error", data.message || "Failed to update profile pricing");
        return;
      }

      if (data.data) {
        setProfiles((prev) => prev.map((p) => (p._id === data.data._id ? data.data : p)));
      } else {
        await loadProfiles();
      }
      setProfileParseResult(null);
      showToast("success", data.message || "Profile pricing updated from Excel");
    } catch (err: any) {
      console.error("Bulk update profile pricing failed:", err);
      showToast("error", err?.message || "Failed to save profile prices");
    } finally {
      setSavingProfileExcel(false);
    }
  };

  // Open Add Modal
  const handleOpenAdd = () => {
    setEditingProfile(null);
    setProfileName("");
    setCode("");
    setDescription("");
    setSelectedTestIds([]);
    setLabPrice("");
    setPatientPrice("");
    setDoctorPricingForm({});
    setTestSearchQuery("");
    setTestCategoryFilter("ALL");
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (profile: ProfileItem) => {
    setEditingProfile(profile);
    setProfileName(profile.profileName || "");
    setCode(profile.code || "");
    setDescription(profile.description || "");
    setSelectedTestIds(
      Array.isArray(profile.tests)
        ? profile.tests.map((t) => (typeof t === "object" ? t._id : t)).filter(Boolean)
        : []
    );
    setLabPrice(profile.labPrice && profile.labPrice !== "-" ? profile.labPrice : "");
    setPatientPrice(profile.patientPrice && profile.patientPrice !== "-" ? profile.patientPrice : "");

    const formPricing: { [docId: string]: { labPrice: string; patientPrice: string } } = {};
    if (Array.isArray(profile.doctorPricing)) {
      profile.doctorPricing.forEach((dp) => {
        const dId = typeof dp.doctorId === "object" ? dp.doctorId?._id : dp.doctorId;
        if (dId) {
          formPricing[String(dId)] = {
            labPrice: dp.labPrice && dp.labPrice !== "-" ? dp.labPrice : "",
            patientPrice: dp.patientPrice && dp.patientPrice !== "-" ? dp.patientPrice : "",
          };
        }
      });
    }
    setDoctorPricingForm(formPricing);
    setTestSearchQuery("");
    setTestCategoryFilter("ALL");
    setIsModalOpen(true);
  };

  // Delete Profile
  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete profile "${name}"? This action cannot be undone.`)) {
      return;
    }

    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl(`/api/admin/profiles/${id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        showToast("success", "Profile deleted successfully");
        setProfiles((prev) => prev.filter((p) => p._id !== id));
      } else {
        showToast("error", data.message || "Failed to delete profile");
      }
    } catch (err: any) {
      showToast("error", err.message || "Error deleting profile");
    }
  };

  // Handle Form Submit
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) {
      showToast("error", "Profile Name is required");
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem("adminToken");
      const formattedDoctorPricing = doctors
        .map((d) => {
          const entry = doctorPricingForm[d._id];
          return {
            doctorId: d._id,
            labPrice: entry?.labPrice?.trim() || "-",
            patientPrice: entry?.patientPrice?.trim() || "-",
          };
        })
        .filter((dp) => dp.labPrice !== "-" || dp.patientPrice !== "-");

      const payload = {
        profileName: profileName.trim(),
        code: code.trim(),
        description: description.trim(),
        tests: selectedTestIds,
        labPrice: labPrice.trim() || "-",
        patientPrice: patientPrice.trim() || "-",
        doctorPricing: formattedDoctorPricing,
      };

      const url = editingProfile
        ? getApiUrl(`/api/admin/profiles/${editingProfile._id}`)
        : getApiUrl("/api/admin/profiles");
      const method = editingProfile ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        showToast("success", editingProfile ? "Profile updated successfully" : "Profile created successfully");
        setIsModalOpen(false);
        loadProfiles();
      } else {
        showToast("error", data.message || "Failed to save profile");
      }
    } catch (err: any) {
      showToast("error", err.message || "An error occurred while saving profile");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle test selection in modal
  const toggleTestInModal = (testId: string) => {
    setSelectedTestIds((prev) =>
      prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId]
    );
  };

  // Filtered profiles for list table
  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const nameMatch = (p.profileName || "").toLowerCase().includes(q);
      const codeMatch = (p.code || "").toLowerCase().includes(q);
      const descMatch = (p.description || "").toLowerCase().includes(q);
      const testMatch = Array.isArray(p.tests)
        ? p.tests.some((t) => (t.testName || "").toLowerCase().includes(q))
        : false;

      const matchesSearch = !q || nameMatch || codeMatch || descMatch || testMatch;

      let matchesPricing = true;
      if (selectedPricingStatus === "WITH_DOCTOR_RATES") {
        matchesPricing =
          Array.isArray(p.doctorPricing) &&
          p.doctorPricing.some(
            (dp) =>
              (dp.labPrice && dp.labPrice !== "-") ||
              (dp.patientPrice && dp.patientPrice !== "-")
          );
      } else if (selectedPricingStatus === "STANDARD_ONLY") {
        matchesPricing =
          !Array.isArray(p.doctorPricing) ||
          !p.doctorPricing.some(
            (dp) =>
              (dp.labPrice && dp.labPrice !== "-") ||
              (dp.patientPrice && dp.patientPrice !== "-")
          );
      }

      return matchesSearch && matchesPricing;
    });
  }, [profiles, searchQuery, selectedPricingStatus]);

  // Available categories for test selector
  const testCategories = useMemo(() => {
    const set = new Set<string>();
    samples.forEach((s) => {
      if (s.category && s.category !== "-") set.add(s.category);
    });
    return Array.from(set).sort();
  }, [samples]);

  // Filtered samples inside modal test picker
  const filteredModalSamples = useMemo(() => {
    return samples.filter((s) => {
      const q = testSearchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (s.testName || "").toLowerCase().includes(q) ||
        (s.category || "").toLowerCase().includes(q) ||
        (s.organ || "").toLowerCase().includes(q);
      const matchesCategory =
        testCategoryFilter === "ALL" || (s.category || "") === testCategoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [samples, testSearchQuery, testCategoryFilter]);

  return (
    <div className="space-y-6 max-w-full pb-16">
      {/* Toast Notification */}
      {toast && (
        <div
          className={cn(
            "fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold transition-all animate-in slide-in-from-bottom duration-300",
            toast.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200"
          )}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                Profiles & Health Packages
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-extrabold">
                  {profiles.length}
                </span>
              </h1>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Create composite test packages with standard pricing and doctor-specific custom rates
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadAllData}
            className="p-2.5 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title="Refresh Profiles Catalog"
          >
            <RefreshCw className={cn("w-4 h-4", loading ? "animate-spin text-blue-600" : "")} />
          </button>

          {userRole === "admin" && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Profile</span>
            </button>
          )}
          <input
            type="file"
            ref={profileExcelInputRef}
            onChange={handleProfileExcelUpload}
            accept=".xlsx, .xls, .csv"
            className="hidden"
          />
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by profile name, code, description, or test name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 outline-none transition-all"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Rates Filter Pill */}
            <div className="relative">
              <select
                value={selectedPricingStatus}
                onChange={(e) => setSelectedPricingStatus(e.target.value as any)}
                className={cn(
                  "pl-3 pr-7 py-2 text-xs font-bold rounded-xl border transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-blue-500",
                  selectedPricingStatus !== "ALL"
                    ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-extrabold"
                    : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                )}
              >
                <option value="ALL">All Pricing Rates</option>
                <option value="WITH_DOCTOR_RATES">With Doctor Overrides</option>
                <option value="STANDARD_ONLY">Standard Rates Only</option>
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
                  {doctors.map((d) => (
                    <option key={d._id} value={d._id}>
                      Doctor: {d.doctorName} {d.doctorCode ? `(${d.doctorCode})` : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className={cn(
                    "w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none",
                    selectedDoctorColumnId ? "text-white" : "text-blue-500"
                  )}
                />
              </div>
            )}
          </div>
        </div>

        {/* Results summary bar */}
        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              Showing <strong className="text-slate-900 dark:text-white font-extrabold">{filteredProfiles.length}</strong> of {profiles.length} profiles
            </span>
            {(searchQuery || selectedPricingStatus !== "ALL" || selectedDoctorColumnId) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedPricingStatus("ALL");
                  setSelectedDoctorColumnId(null);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-600 hover:text-rose-700 dark:text-rose-400 hover:underline cursor-pointer ml-1"
              >
                <X className="w-3 h-3" />
                Clear Filters
              </button>
            )}
          </div>

          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium hidden md:inline">
            Tip: Click &apos;&lt;&apos; on any doctor column header to open and edit rates for that doctor
          </span>
        </div>
      </div>

      {/* Profiles Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[950px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200/80 dark:border-slate-800">
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest min-w-[200px]">
                  Profile Name & Code
                </th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest min-w-[220px]">
                  Included Tests / Investigations
                </th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-28 text-center">
                  Standard Lab Price
                </th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-28 text-center">
                  Standard Patient Price
                </th>

                {/* Doctor Columns */}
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
                          <span className="text-[9px] font-extrabold text-blue-800 dark:text-blue-300 truncate max-w-[130px]">
                            {doc.doctorName}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1 text-[8.5px] font-black text-slate-600 dark:text-slate-400">
                          <span>Lab Price (₹)</span>
                          <span className="text-blue-600 dark:text-blue-400">Patient Cost (₹)</span>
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
                        <div
                          className="text-[8px] font-black text-slate-600 dark:text-slate-400 truncate max-w-[50px] text-center"
                          title={doc.doctorName}
                        >
                          {doc.doctorCode || doc.doctorName.replace("Dr. ", "").substring(0, 5)}
                        </div>
                      </div>
                    </th>
                  );
                })}

                {userRole === "admin" && (
                  <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest text-center w-24">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5 + doctors.length} className="py-12 text-center">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                      <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">
                        Loading Profiles Catalog...
                      </span>
                    </div>
                  </td>
                </tr>
              ) : filteredProfiles.length > 0 ? (
                filteredProfiles.map((profile) => {
                  const testsCount = Array.isArray(profile.tests) ? profile.tests.length : 0;
                  const isTestsExpanded = expandedProfileTests[profile._id];

                  return (
                    <tr
                      key={profile._id}
                      className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors"
                    >
                      {/* Profile Name, Code & Per-Profile Excel Actions */}
                      <td className="py-3.5 px-4 text-xs">
                        <div className="space-y-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-black text-slate-900 dark:text-white uppercase tracking-tight">
                                {profile.profileName}
                              </span>
                              {profile.code && (
                                <span className="px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 text-[9px] font-black rounded uppercase">
                                  {profile.code}
                                </span>
                              )}
                            </div>
                            {profile.description && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                                {profile.description}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadProfileExcel(profile)}
                              disabled={downloadingProfileId === profile._id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-[10px] transition-all active:scale-95 cursor-pointer shadow-xs disabled:opacity-50"
                              title={`Download Excel sheet for ${profile.profileName} (standard prices, included tests & all active doctors)`}
                            >
                              {downloadingProfileId === profile._id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                              <span>Download Excel</span>
                            </button>
                            {userRole === "admin" && (
                              <button
                                type="button"
                                onClick={() => handleTriggerProfileUpload(profile)}
                                disabled={parsingProfileExcel}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-[10px] transition-all active:scale-95 cursor-pointer shadow-xs disabled:opacity-50"
                                title={`Upload Excel sheet to update prices for ${profile.profileName}`}
                              >
                                <Upload className="w-3 h-3" />
                                <span>Upload Excel</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Included Tests */}
                      <td className="py-3.5 px-4 text-xs">
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedProfileTests((prev) => ({
                                ...prev,
                                [profile._id]: !prev[profile._id],
                              }))
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 rounded-lg text-slate-700 dark:text-slate-200 font-extrabold text-[11px] transition-colors cursor-pointer"
                          >
                            <Activity className="w-3.5 h-3.5 text-blue-600" />
                            <span>{testsCount} {testsCount === 1 ? "Test" : "Tests"} Included</span>
                            <ChevronDown
                              className={cn(
                                "w-3 h-3 text-slate-400 transition-transform",
                                isTestsExpanded ? "rotate-180" : ""
                              )}
                            />
                          </button>

                          {isTestsExpanded && Array.isArray(profile.tests) && profile.tests.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-1 max-w-md animate-in fade-in duration-200">
                              {profile.tests.map((t, idx) => (
                                <span
                                  key={t._id || idx}
                                  className="px-1.5 py-0.5 bg-blue-50/80 dark:bg-blue-950/50 border border-blue-200/50 dark:border-blue-800 text-[9.5px] font-bold text-blue-800 dark:text-blue-200 rounded"
                                >
                                  {t.testName}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Standard Lab Price */}
                      <td className="py-3.5 px-4 text-xs font-black text-center text-blue-600 dark:text-blue-400">
                        {profile.labPrice && profile.labPrice !== "-" ? `₹${profile.labPrice}` : "-"}
                      </td>

                      {/* Standard Patient Price */}
                      <td className="py-3.5 px-4 text-xs font-black text-center text-slate-900 dark:text-white">
                        {profile.patientPrice && profile.patientPrice !== "-" ? `₹${profile.patientPrice}` : "-"}
                      </td>

                      {/* Doctor Columns */}
                      {doctors.map((doc) => {
                        const isSelected = selectedDoctorColumnId === doc._id;
                        const pricing = (profile.doctorPricing || []).find((dp) => {
                          const docId = typeof dp.doctorId === "object" ? (dp.doctorId as any)._id : dp.doctorId;
                          return String(docId) === String(doc._id);
                        });
                        const hasPricing = Boolean(
                          (pricing?.labPrice && pricing.labPrice !== "-") ||
                          (pricing?.patientPrice && pricing.patientPrice !== "-")
                        );

                        if (isSelected) {
                          return (
                            <td
                              key={doc._id}
                              className="py-2.5 px-3 text-xs border-l-2 border-r-2 border-blue-400 bg-blue-50/20 dark:bg-blue-950/20"
                            >
                              <ProfileDoctorPriceInputs
                                profileId={profile._id}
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
                                <span className="text-slate-700 dark:text-slate-300">
                                  ₹{pricing?.labPrice || "-"}
                                </span>
                                <span className="text-[9px] text-blue-600 dark:text-blue-400 font-extrabold">
                                  ₹{pricing?.patientPrice || "-"}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 text-xs font-bold">—</span>
                            )}
                          </td>
                        );
                      })}

                      {/* Actions */}
                      {userRole === "admin" && (
                        <td className="py-3.5 px-4 text-xs text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(profile)}
                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                              title="Edit Profile"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(profile._id, profile.profileName)}
                              className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                              title="Delete Profile"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5 + doctors.length} className="py-16 text-center">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                        <FileSpreadsheet className="w-6 h-6" />
                      </div>
                      <h3 className="text-sm font-black text-slate-800 dark:text-slate-200">
                        No Profiles Found
                      </h3>
                      <p className="text-slate-500 text-xs max-w-xs mx-auto font-medium">
                        Search query didn&apos;t match any profiles. Click &quot;Create Profile&quot; to build a new package.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Profile Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-3xl w-full rounded-3xl shadow-2xl relative my-auto animate-in scale-in duration-200 max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-slate-150 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {editingProfile ? "Edit Profile / Package" : "Create New Profile / Package"}
                  </h3>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                    Configure profile tests bundle, standard prices & doctor rate overrides
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-350 transition-colors p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Section 1: Basic Information */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-blue-600" />
                  1. Profile Details
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Profile Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Full Body Health Checkup, Lipid Profile"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Profile Code
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. PR-FBC"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all uppercase"
                    />
                  </div>

                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Description / Clinical Indication (Optional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Comprehensive preventive health screen covering liver, kidney, sugar and lipid parameters."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Tests Picker */}
              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-blue-600" />
                    2. Select Tests Included in this Profile
                  </h4>
                  <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400">
                    {selectedTestIds.length} Tests Selected
                  </span>
                </div>

                {/* Selected Tests Chips */}
                {selectedTestIds.length > 0 && (
                  <div className="p-3 bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/50 dark:border-blue-900/50 rounded-2xl flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {selectedTestIds.map((testId) => {
                      const sample = samples.find((s) => s._id === testId);
                      return (
                        <span
                          key={testId}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-800 border border-blue-300/80 dark:border-blue-700 text-blue-700 dark:text-blue-200 rounded-lg text-[10px] font-black shadow-2xs"
                        >
                          {sample?.testName || testId}
                          <button
                            type="button"
                            onClick={() => toggleTestInModal(testId)}
                            className="hover:text-rose-500 transition-colors p-0.5 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Test Search & Filters */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search tests catalog..."
                      value={testSearchQuery}
                      onChange={(e) => setTestSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 outline-none"
                    />
                  </div>
                  {testCategories.length > 0 && (
                    <select
                      value={testCategoryFilter}
                      onChange={(e) => setTestCategoryFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
                    >
                      <option value="ALL">All Categories</option>
                      {testCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Tests List Scrollbox */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40">
                  {filteredModalSamples.length > 0 ? (
                    filteredModalSamples.map((s) => {
                      const isSelected = selectedTestIds.includes(s._id);
                      return (
                        <div
                          key={s._id}
                          onClick={() => toggleTestInModal(s._id)}
                          className={cn(
                            "px-3 py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors select-none",
                            isSelected ? "bg-blue-50/60 dark:bg-blue-950/40" : ""
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={cn(
                                "w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors",
                                isSelected
                                  ? "bg-blue-600 border-blue-600 text-white"
                                  : "border-slate-300 dark:border-slate-600"
                              )}
                            >
                              {isSelected && <Check className="w-3 h-3" />}
                            </div>
                            <div className="truncate">
                              <span className="font-bold text-slate-800 dark:text-slate-100 truncate block">
                                {s.testName}
                              </span>
                              <div className="flex items-center gap-2 text-[9px] text-slate-400 font-bold uppercase tracking-wide">
                                <span>{s.category || "General"}</span>
                                {s.organ && s.organ !== "-" && (
                                  <>
                                    <span>•</span>
                                    <span>{s.organ}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 text-[10px] font-black text-slate-700 dark:text-slate-300">
                            {s.patientPrice && s.patientPrice !== "-" ? `₹${s.patientPrice}` : "-"}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No tests found matching search criteria.
                    </div>
                  )}
                </div>
              </div>

              {/* Section 3: Standard Pricing */}
              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-blue-600" />
                  3. Standard Pricing (Default / Direct Walk-in)
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Default Lab Price (₹)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 500"
                      value={labPrice}
                      onChange={(e) => setLabPrice(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                    />
                    <p className="text-[9.5px] text-slate-400 font-medium">B2B baseline cost for this package</p>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Default Patient Price (₹) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 1200"
                      value={patientPrice}
                      onChange={(e) => setPatientPrice(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                    />
                    <p className="text-[9.5px] text-slate-400 font-medium">Retail billing price for direct walk-ins</p>
                  </div>
                </div>
              </div>

              {/* Section 4: Doctor-Specific Custom Rates */}
              {doctors.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-blue-600" />
                      4. Doctor-Specific Pricing Overrides (Optional)
                    </h4>
                    <span className="text-[10px] text-slate-400 font-bold">
                      Leave blank or &quot;-&quot; to fall back to Standard Price
                    </span>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100/70 dark:bg-slate-800/50 sticky top-0 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2 px-3 text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Doctor</th>
                          <th className="py-2 px-3 text-[10px] font-black uppercase text-slate-600 dark:text-slate-400 w-32 text-center">Lab Price (₹)</th>
                          <th className="py-2 px-3 text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 w-32 text-center">Patient Cost (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {doctors.map((d) => {
                          const currentLab = doctorPricingForm[d._id]?.labPrice || "";
                          const currentPatient = doctorPricingForm[d._id]?.patientPrice || "";

                          return (
                            <tr key={d._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                              <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">
                                {d.doctorName} {d.doctorCode ? `(${d.doctorCode})` : ""}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="text"
                                  placeholder="Standard"
                                  value={currentLab}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDoctorPricingForm((prev) => ({
                                      ...prev,
                                      [d._id]: { ...(prev[d._id] || { patientPrice: "" }), labPrice: val },
                                    }));
                                  }}
                                  className="w-24 px-2 py-1 text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500"
                                />
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="text"
                                  placeholder="Standard"
                                  value={currentPatient}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDoctorPricingForm((prev) => ({
                                      ...prev,
                                      [d._id]: { ...(prev[d._id] || { labPrice: "" }), patientPrice: val },
                                    }));
                                  }}
                                  className="w-24 px-2 py-1 text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-black text-blue-600 dark:text-blue-400 outline-none focus:ring-1 focus:ring-blue-500"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-150 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingProfile ? "Update Profile" : "Save Profile"}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Individual Profile Excel Upload Review & Apply Modal */}
      {profileParseResult && computedProfileDiff && (
        <div className="fixed inset-0 z-[230] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide">
                    Review Excel Price Updates: {profileParseResult.targetProfileName}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                    Matched {profileParseResult.detectedDoctors.length} active doctor column{profileParseResult.detectedDoctors.length === 1 ? "" : "s"} from sheet
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileParseResult(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary & Warnings */}
            <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              {profileParseResult.profileNameMismatch && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <strong className="font-black">Profile Name Mismatch: </strong>
                    The uploaded Excel sheet lists &ldquo;{profileParseResult.excelProfileName}&rdquo;, while you selected &ldquo;{profileParseResult.targetProfileName}&rdquo;. Verify before applying.
                  </div>
                </div>
              )}

              {profileParseResult.unmatchedDoctorHeaders.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
                  <strong className="font-black">Unmatched doctor column(s): </strong>
                  <span>{profileParseResult.unmatchedDoctorHeaders.join(", ")}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeStdProfilePrices}
                    onChange={(e) => setIncludeStdProfilePrices(e.target.checked)}
                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  Update Standard Lab / Patient Price if changed in Excel
                </label>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={clearBlankProfileCells}
                    onChange={(e) => setClearBlankProfileCells(e.target.checked)}
                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  Clear existing rate if Excel cell is blank
                </label>
              </div>
            </div>

            {/* Diffs List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {computedProfileDiff.totalChangedCount === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                  <p className="text-sm font-black text-slate-800 dark:text-slate-200">
                    No price changes detected
                  </p>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    The prices in the uploaded Excel match the current rates for {profileParseResult.targetProfileName}.
                  </p>
                </div>
              ) : (
                <>
                  {computedProfileDiff.stdChanged && (
                    <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-black text-blue-900 dark:text-blue-200 uppercase tracking-wider">
                        Standard Profile Price Update
                      </span>
                      <div className="flex items-center gap-4 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <span>
                          Lab:{" "}
                          <span className="text-slate-400 line-through">{computedProfileDiff.prevStdLab}</span>
                          {" -> "}
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            {computedProfileDiff.nextStdLab === "-" ? "-" : `₹${computedProfileDiff.nextStdLab}`}
                          </strong>
                        </span>
                        <span>
                          Patient:{" "}
                          <span className="text-slate-400 line-through">{computedProfileDiff.prevStdPatient}</span>
                          {" -> "}
                          <strong className="text-blue-700 dark:text-blue-400">
                            {computedProfileDiff.nextStdPatient === "-" ? "-" : `₹${computedProfileDiff.nextStdPatient}`}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {computedProfileDiff.diffs.length > 0 && (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-2 px-3">Doctor</th>
                          <th className="py-2 px-3 text-center">Lab Price</th>
                          <th className="py-2 px-3 text-center">Patient Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {computedProfileDiff.diffs.map((d) => (
                          <tr key={d.doctorId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 px-3 text-xs font-black text-slate-900 dark:text-white">
                              {d.doctorName}
                              {d.doctorCode && (
                                <span className="ml-1.5 text-[10px] font-mono text-blue-600 dark:text-blue-400">
                                  ({d.doctorCode})
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-xs font-bold text-center">
                              <span className="text-slate-400 line-through">{d.prevLab}</span>
                              {" -> "}
                              <strong className="text-emerald-700 dark:text-emerald-400">
                                {d.nextLab === "-" ? "-" : `₹${d.nextLab}`}
                              </strong>
                            </td>
                            <td className="py-2.5 px-3 text-xs font-bold text-center">
                              <span className="text-slate-400 line-through">{d.prevPatient}</span>
                              {" -> "}
                              <strong className="text-blue-700 dark:text-blue-400">
                                {d.nextPatient === "-" ? "-" : `₹${d.nextPatient}`}
                              </strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {computedProfileDiff.totalChangedCount} total price update{computedProfileDiff.totalChangedCount === 1 ? "" : "s"} ready
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setProfileParseResult(null)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-xs transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyProfileExcel}
                  disabled={savingProfileExcel || computedProfileDiff.totalChangedCount === 0}
                  className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {savingProfileExcel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Apply Updates
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent: Inline Doctor Price Inputs for table
function ProfileDoctorPriceInputs({
  profileId,
  doctorId,
  initialLabPrice,
  initialPatientPrice,
  onSave,
  disabled,
}: {
  profileId: string;
  doctorId: string;
  initialLabPrice: string;
  initialPatientPrice: string;
  onSave: (profileId: string, doctorId: string, lab: string, patient: string) => Promise<void>;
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
      onSave(profileId, doctorId, lab, patient);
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
