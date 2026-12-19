"use client";
import React, { useEffect, useState } from "react";
import DashboardCard from "../components/DashboardCard";
import {
    CheckCircle2,
    AlertCircle,
    Search,
    Filter,
    FileText,
    AlertTriangle,
    BadgeCheck,
    Zap,
    ClipboardCheck,
    User,
    Clock,
    RotateCcw,
    Eye,
    XCircle,
    Check,
    Loader2,
    Calendar,
    Stethoscope,
    FlaskConical,
    Save,
    ArrowLeft,
    Printer,
    Phone,
    ShieldAlert,
    Send,
    Pencil,
    MapPin,
    Download,
    Calculator,
    Sparkles,
    SlidersHorizontal,
    Info,
    ChevronDown,
    ChevronUp,
    Plus,
    Trash2,
    ArrowRightLeft,
    Upload,
    X
} from "lucide-react";
import { getApiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";
import PathologyReportModal from "../components/PathologyReportModal";

interface CalculatedOutputItem {
    key: string;
    name: string;
    value: any;
    unit: string;
    referenceRange?: string;
    referenceRanges?: string[];
    error?: string | null;
}

interface TestTransferInfo {
    isTransferred: boolean;
    labName: string;
    labBranch?: string;
    amount?: number;
    pdfUrl?: string;
    pdfFileName?: string;
    transferredAt?: string;
}

interface TestResultEntry {
    testId?: string;
    testName: string;
    resultValue: string;
    unit: string;
    referenceRange: string;
    flag: "Normal" | "Abnormal" | "Critical" | "";
    notes?: string;
    inputValues?: Record<string, string>;
    calculatedValues?: Record<string, any>;
    calculatedOutputs?: CalculatedOutputItem[];
    inputConfigVersion?: number;
    formulaConfigVersion?: number;
    patientPrice?: number;
    category?: string;
    transfer?: TestTransferInfo;
}

interface ParameterDef {
    key: string;
    name: string;
    unit: string;
    referenceRange?: string;
    subCategory?: string;
}

interface FormulaDef {
    outputKey: string;
    outputName: string;
    unit: string;
    referenceRange?: string;
    referenceRanges?: string[];
    expression: string;
}

interface TestConfigItem {
    inputConfig: {
        parameters: ParameterDef[];
        inputCount?: number;
    } | null;
    calculationConfig: {
        formulas: FormulaDef[];
    } | null;
    hasDynamicInputs: boolean;
    hasFormulas: boolean;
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
    registrationTime: string;
    sampleReceived?: any;
    tests?: any[];
    testResults?: TestResultEntry[];
    authorizationStatus?: "PENDING" | "RESULT_ENTERED" | "PENDING_AUTHORIZATION" | "AUTHORIZED" | "FLAGGED" | "REJECTED";
    authorizedBy?: string;
    authorizedAt?: string;
    notes?: string;
    subtotal?: number;
    discount?: number;
    discountType?: "fixed" | "percentage";
    totalAmount?: number;
    paidAmount?: number;
    paymentStatus?: "PAID" | "PENDING" | "PARTIAL";
}

const parsePrice = (price: any): number => {
    if (typeof price === "number") return price;
    if (!price || price === "-") return 0;
    const num = parseFloat(String(price).replace(/[^0-9.]/g, ""));
    return isNaN(num) ? 0 : num;
};

// Safe helper to extract the actual test name from a Sample object
// Note: In the database/catalog schema, the field is `testName` (with fallbacks to sampleName/name/test_name)
const getSampleTestName = (s: any): string => {
    if (!s) return "";
    if (typeof s === "string") return s.trim();
    return (s.testName || s.test_name || s.sampleName || s.name || s.sampleTestName || s.title || "").trim();
};

export default function ExaminerDashboard() {
    const [user, setUser] = useState<{ name: string; email: string; role: string } | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [registrations, setRegistrations] = useState<PatientTestRecord[]>([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>("ALL");

    // Full page view state for active result entry workspace
    const [selectedRecord, setSelectedRecord] = useState<PatientTestRecord | null>(null);
    const [editableResults, setEditableResults] = useState<TestResultEntry[]>([]);
    const [examinerNotes, setExaminerNotes] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [successMessage, setSuccessMessage] = useState("");

    // Official Pathology Report Modal State
    const [reportModalRecord, setReportModalRecord] = useState<PatientTestRecord | null>(null);
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);

    // Dynamic Test Configurations & Calculations State
    const [testConfigs, setTestConfigs] = useState<Record<string, TestConfigItem>>({});
    const [calculatingTests, setCalculatingTests] = useState<Record<string, boolean>>({});
    const [calculationErrors, setCalculationErrors] = useState<Record<string, string | null>>({});

    // Accordion State: only one test open at a time; hidden by default (null)
    const [expandedTestIndex, setExpandedTestIndex] = useState<number | null>(null);

    // Available Lab Samples for Autocomplete & Search
    const [availableSamples, setAvailableSamples] = useState<any[]>([]);
    const [activeSearchIndex, setActiveSearchIndex] = useState<number | null>(null);

    // Financial / Due Balance State
    const [billingSubtotal, setBillingSubtotal] = useState<number>(0);
    const [billingDiscount, setBillingDiscount] = useState<number>(0);
    const [billingDiscountType, setBillingDiscountType] = useState<"fixed" | "percentage">("fixed");
    const [billingTotalAmount, setBillingTotalAmount] = useState<number>(0);
    const [billingPaidAmount, setBillingPaidAmount] = useState<number>(0);
    const [billingPaymentStatus, setBillingPaymentStatus] = useState<"PAID" | "PARTIAL" | "PENDING">("PAID");

    // Per-Test Transfer Modal State
    const [transferModalIdx, setTransferModalIdx] = useState<number | null>(null);
    const [transferLabName, setTransferLabName] = useState("");
    const [transferLabBranch, setTransferLabBranch] = useState("");
    const [transferAmount, setTransferAmount] = useState("");
    const [transferPdfFile, setTransferPdfFile] = useState<File | null>(null);
    const [isTransferringTest, setIsTransferringTest] = useState(false);
    const [transferError, setTransferError] = useState("");


    // Initial mock data as fallback
    const demoWorklist: PatientTestRecord[] = [
        {
            _id: "demo-1",
            registrationNumber: "REG-2026-091",
            patientName: "Dr. Ananya Sharma",
            age: { value: 34, type: "Years" },
            gender: "Female",
            mobileNumber: "9876543210",
            address: "Bandhavgarh, MP",
            referredBy: "Self / Apollo Clinic",
            registrationDate: "25-07-2026",
            registrationTime: "10:15 AM",
            tests: [{ testName: "Complete Blood Count (CBC)", referenceRange: "4.5 - 11.0 k/uL" }],
            testResults: [
                { testName: "Hemoglobin (Hb)", resultValue: "13.2", unit: "g/dL", referenceRange: "12.0 - 15.5 g/dL", flag: "Normal" },
                { testName: "Total WBC Count", resultValue: "6.8", unit: "k/uL", referenceRange: "4.5 - 11.0 k/uL", flag: "Normal" }
            ],
            authorizationStatus: "PENDING"
        },
        {
            _id: "demo-2",
            registrationNumber: "REG-2026-092",
            patientName: "Rajesh Kumar",
            age: { value: 48, type: "Years" },
            gender: "Male",
            mobileNumber: "9812345678",
            address: "Civil Lines, Nagpur",
            referredBy: "Dr. V. K. Gupta",
            registrationDate: "25-07-2026",
            registrationTime: "10:40 AM",
            tests: [{ testName: "Fasting Blood Sugar", referenceRange: "70 - 99 mg/dL" }],
            testResults: [
                { testName: "Fasting Blood Glucose", resultValue: "145", unit: "mg/dL", referenceRange: "70 - 99 mg/dL", flag: "Abnormal" }
            ],
            authorizationStatus: "FLAGGED",
            notes: "Please re-check glucose values before final sign-off."
        }
    ];

    const fetchRegistrations = async () => {
        try {
            setIsLoading(true);
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/registrations"), {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success && Array.isArray(data.data)) {
                const formatted = data.data.map((r: any) => ({
                    ...r,
                    authorizationStatus: r.authorizationStatus || "PENDING"
                }));
                setRegistrations(formatted);
                if (formatted.length > 0) {
                    localStorage.setItem("medoraa_shared_registrations", JSON.stringify(formatted));
                } else {
                    localStorage.removeItem("medoraa_shared_registrations");
                }
            } else {
                const cached = localStorage.getItem("medoraa_shared_registrations");
                if (cached) {
                    try {
                        setRegistrations(JSON.parse(cached));
                    } catch {
                        setRegistrations(demoWorklist);
                    }
                } else {
                    setRegistrations([]);
                }
            }
        } catch (err) {
            console.error("Failed to fetch registrations", err);
            const cached = localStorage.getItem("medoraa_shared_registrations");
            if (cached) {
                try {
                    setRegistrations(JSON.parse(cached));
                } catch {
                    setRegistrations(demoWorklist);
                }
            } else {
                setRegistrations(demoWorklist);
            }
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        const storedUser = localStorage.getItem("adminUser");
        if (storedUser) {
            try {
                setUser(JSON.parse(storedUser));
            } catch (e) {
                console.error(e);
            }
        }
        const cached = localStorage.getItem("medoraa_available_samples");
        if (cached) {
            try {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    setAvailableSamples(parsed);
                }
            } catch {}
        }
        fetchRegistrations();
        fetchAvailableSamples();
        const handleStorageSync = (ev: StorageEvent) => {
            if (ev.key === "medoraa_shared_registrations") {
                if (!ev.newValue) {
                    setRegistrations([]);
                    setSelectedRecord(null);
                } else {
                    try {
                        const parsed = JSON.parse(ev.newValue);
                        if (Array.isArray(parsed)) setRegistrations(parsed);
                    } catch {}
                }
            }
        };
        window.addEventListener("storage", handleStorageSync);
        return () => window.removeEventListener("storage", handleStorageSync);
    }, []);

    const fetchAvailableSamples = async () => {
        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl("/api/admin/samples"), {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success && Array.isArray(data.data)) {
                setAvailableSamples(data.data);
                try {
                    localStorage.setItem("medoraa_available_samples", JSON.stringify(data.data));
                } catch {}
            }
        } catch (err) {
            console.error("Failed to fetch available samples:", err);
            const cached = localStorage.getItem("medoraa_available_samples");
            if (cached) {
                try {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed)) setAvailableSamples(parsed);
                } catch {}
            }
        }
    };

    // Helper to get sample price
    const getSamplePrice = (tId: any, tName: any) => {
        const found = availableSamples.find(s =>
            (tId && String(s._id) === String(tId)) ||
            (tName && getSampleTestName(s).toLowerCase().trim() === String(tName).toLowerCase().trim())
        );
        if (found) return parsePrice(found.patientPrice);
        if (selectedRecord && Array.isArray(selectedRecord.tests)) {
            const foundRec = selectedRecord.tests.find((t: any) =>
                (typeof t === "object" && tId && String(t._id || t.id) === String(tId)) ||
                (typeof t === "object" && tName && getSampleTestName(t).toLowerCase().trim() === String(tName).toLowerCase().trim())
            );
            if (foundRec && typeof foundRec === "object") {
                return parsePrice(foundRec.patientPrice);
            }
        }
        return 0;
    };

    // Patient Demographic Editing State
    const [isEditingPatient, setIsEditingPatient] = useState(false);
    const [patientForm, setPatientForm] = useState({
        patientName: "",
        ageValue: "",
        ageType: "Years",
        gender: "Male",
        mobileNumber: "",
        address: "",
        referredBy: ""
    });

    // Financial / Due balance recalculation
    const recalculateBilling = (
        newResults: TestResultEntry[],
        explicitPaid?: number,
        explicitDisc?: number,
        explicitDiscType?: "fixed" | "percentage"
    ) => {
        const disc = explicitDisc !== undefined ? explicitDisc : billingDiscount;
        const discType = explicitDiscType !== undefined ? explicitDiscType : billingDiscountType;
        const paid = explicitPaid !== undefined ? explicitPaid : billingPaidAmount;

        const newSubtotal = newResults.reduce((acc, item) => acc + (item.patientPrice || 0), 0);
        let discountVal = 0;
        if (discType === "percentage") {
            discountVal = (newSubtotal * (disc || 0)) / 100;
        } else {
            discountVal = disc || 0;
        }

        const newTotal = Math.max(0, Math.round((newSubtotal - discountVal) * 100) / 100);
        const newDue = Math.max(0, Math.round((newTotal - paid) * 100) / 100);
        let status: "PAID" | "PARTIAL" | "PENDING" = "PAID";
        if (newDue > 0) {
            status = paid > 0 ? "PARTIAL" : "PENDING";
        } else {
            status = "PAID";
        }

        setBillingSubtotal(newSubtotal);
        setBillingDiscount(disc);
        setBillingDiscountType(discType);
        setBillingTotalAmount(newTotal);
        setBillingPaidAmount(paid);
        setBillingPaymentStatus(status);
    };

    // Fetch dynamic configurations for an individual sample (used when added or replaced)
    const fetchConfigForSample = async (sampleId: string) => {
        if (!sampleId) return;
        try {
            const token = localStorage.getItem("adminToken");
            const headers = { "Authorization": `Bearer ${token}` };
            const [resInput, resCalc] = await Promise.all([
                fetch(getApiUrl(`/api/sample-input-configs/${sampleId}`), { headers }).then(r => r.json()).catch(() => null),
                fetch(getApiUrl(`/api/sample-calculations/${sampleId}`), { headers }).then(r => r.json()).catch(() => null),
            ]);

            const inputConfig = resInput?.success && resInput?.data ? resInput.data : null;
            const calcConfig = resCalc?.success && resCalc?.data ? resCalc.data : null;

            const hasDynamicInputs = Boolean(inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length > 0);
            const hasFormulas = Boolean(calcConfig && Array.isArray(calcConfig.formulas) && calcConfig.formulas.length > 0);

            setTestConfigs(prev => ({
                ...prev,
                [sampleId]: {
                    inputConfig,
                    calculationConfig: calcConfig,
                    hasDynamicInputs,
                    hasFormulas
                }
            }));
        } catch (err) {
            console.error("Error fetching configs for sample:", sampleId, err);
        }
    };

    useEffect(() => {
        if (selectedRecord) {
            let aVal = "";
            let aType = "Years";
            if (typeof selectedRecord.age === "object" && selectedRecord.age !== null) {
                aVal = String(selectedRecord.age.value || "");
                aType = selectedRecord.age.type || "Years";
            } else {
                aVal = String(selectedRecord.age || "");
            }

            setPatientForm({
                patientName: selectedRecord.patientName || "",
                ageValue: aVal,
                ageType: aType,
                gender: selectedRecord.gender || "Male",
                mobileNumber: selectedRecord.mobileNumber || "",
                address: selectedRecord.address || "",
                referredBy: selectedRecord.referredBy || ""
            });
            setIsEditingPatient(false);

            // Reset accordion & search state: all test inputs hidden by default
            setExpandedTestIndex(null);
            setActiveSearchIndex(null);

            let initialResults: TestResultEntry[] = [];

            if (selectedRecord.testResults && selectedRecord.testResults.length > 0) {
                initialResults = selectedRecord.testResults.map((item: any) => {
                    const tName = item.testName || item.name || "";
                    const price = parsePrice(item.patientPrice) || getSamplePrice(item.testId, tName);
                    return {
                        ...item,
                        testName: tName,
                        resultValue: item.resultValue || "",
                        unit: item.unit || "",
                        referenceRange: item.referenceRange || "-",
                        category: item.category || "",
                        patientPrice: price,
                        inputValues: item.inputValues || {},
                        calculatedValues: item.calculatedValues || {},
                        calculatedOutputs: item.calculatedOutputs || [],
                    };
                });

                // Check if any ordered tests from selectedRecord.tests are missing in testResults
                if (selectedRecord.tests && Array.isArray(selectedRecord.tests)) {
                    selectedRecord.tests.forEach((t: any) => {
                        const tName = typeof t === "string" ? t : (t.testName || t.sampleName || t.name);
                        const tId = typeof t === "object" ? (t._id || t.id) : t;
                        const exists = initialResults.some((item: any) =>
                            (tId && item.testId && String(item.testId) === String(tId)) ||
                            (tName && item.testName && item.testName.toLowerCase().trim() === tName.toLowerCase().trim())
                        );
                        if (!exists && tName) {
                            const price = typeof t === "object" ? parsePrice(t.patientPrice) : getSamplePrice(tId, tName);
                            initialResults.push({
                                testId: tId,
                                testName: tName,
                                resultValue: "",
                                unit: typeof t === "object" ? (t.units || t.unit || "") : "",
                                referenceRange: typeof t === "object" ? (t.referenceRange || "-") : "-",
                                category: typeof t === "object" ? (t.category || "") : "",
                                patientPrice: price,
                                flag: "Normal" as const,
                                inputValues: {},
                                calculatedValues: {},
                                calculatedOutputs: [],
                            });
                        }
                    });
                }
            } else if (selectedRecord.tests && selectedRecord.tests.length > 0) {
                initialResults = selectedRecord.tests.map((t: any) => {
                    const tName = typeof t === "string" ? t : (t.testName || t.sampleName || "Diagnostic Test");
                    const tId = typeof t === "object" ? (t._id || t.id) : t;
                    const price = typeof t === "object" ? parsePrice(t.patientPrice) : getSamplePrice(tId, tName);
                    return {
                        testId: tId,
                        testName: tName,
                        resultValue: "",
                        unit: typeof t === "object" ? (t.units || t.unit || "") : "",
                        referenceRange: typeof t === "object" ? (t.referenceRange || "-") : "-",
                        category: typeof t === "object" ? (t.category || "") : "",
                        patientPrice: price,
                        flag: "Normal" as const,
                        inputValues: {},
                        calculatedValues: {},
                        calculatedOutputs: [],
                    };
                });
            } else {
                initialResults = [
                    { testName: "Routine Pathology Parameter", resultValue: "", unit: "", referenceRange: "-", flag: "Normal", inputValues: {}, calculatedValues: {}, calculatedOutputs: [], patientPrice: 0 }
                ];
            }
            setEditableResults(initialResults);

            // Initialize billing state from record or calculated from tests
            const sub = selectedRecord.subtotal !== undefined && selectedRecord.subtotal > 0
                ? Number(selectedRecord.subtotal)
                : initialResults.reduce((acc, r) => acc + (r.patientPrice || 0), 0);
            const disc = selectedRecord.discount !== undefined ? Number(selectedRecord.discount) : 0;
            const discType = selectedRecord.discountType || "fixed";
            let calcTotal = sub;
            if (selectedRecord.totalAmount !== undefined && selectedRecord.totalAmount > 0) {
                calcTotal = Number(selectedRecord.totalAmount);
            } else {
                const discAmount = discType === "percentage" ? (sub * disc) / 100 : disc;
                calcTotal = Math.max(0, Math.round((sub - discAmount) * 100) / 100);
            }
            const paid = selectedRecord.paidAmount !== undefined ? Number(selectedRecord.paidAmount) : 0;
            const due = Math.max(0, Math.round((calcTotal - paid) * 100) / 100);
            const status = selectedRecord.paymentStatus || (due === 0 ? "PAID" : (paid > 0 ? "PARTIAL" : "PENDING"));

            setBillingSubtotal(sub);
            setBillingDiscount(disc);
            setBillingDiscountType(discType);
            setBillingTotalAmount(calcTotal);
            setBillingPaidAmount(paid);
            setBillingPaymentStatus(status);

            setExaminerNotes(selectedRecord.notes || "");
            setSuccessMessage("");

            // Fetch dynamic test configurations & formulas for this patient's tests
            if (selectedRecord._id && selectedRecord._id !== "demo-1" && selectedRecord._id !== "demo-2") {
                const token = localStorage.getItem("adminToken");
                fetch(getApiUrl(`/api/admin/registrations/${selectedRecord._id}/tests-config`), {
                    headers: { "Authorization": `Bearer ${token}` }
                })
                .then(r => r.json())
                .then(data => {
                    if (data.success && data.data) {
                        setTestConfigs(data.data);
                    }
                })
                .catch(err => console.error("Error fetching test configs:", err));
            } else {
                setTestConfigs({});
            }
        }
    }, [selectedRecord]);

    const isTestEntered = (item: TestResultEntry) => {
        if (item.resultValue && String(item.resultValue).trim() !== "") return true;
        if (item.inputValues && Object.values(item.inputValues).some(v => v !== undefined && v !== null && String(v).trim() !== "")) return true;
        if (item.calculatedOutputs && item.calculatedOutputs.some(co => co.value !== null && co.value !== undefined)) return true;
        return false;
    };

    const handleApplyPatientChanges = () => {
        if (!selectedRecord) return;
        const updatedAge = { value: Number(patientForm.ageValue) || 0, type: patientForm.ageType };
        const updatedRecord = {
            ...selectedRecord,
            patientName: patientForm.patientName,
            age: updatedAge,
            gender: patientForm.gender,
            mobileNumber: patientForm.mobileNumber,
            address: patientForm.address,
            referredBy: patientForm.referredBy
        };
        setSelectedRecord(updatedRecord);
        setIsEditingPatient(false);
    };

    const handleResultChange = (index: number, field: keyof TestResultEntry, value: string) => {
        setEditableResults(prev => {
            const copy = [...prev];
            copy[index] = { ...copy[index], [field]: value };
            return copy;
        });
    };

    // Autocomplete & Test Selection handlers
    const handleTestNameChange = (idx: number, typedName: string) => {
        const trimmed = typedName.trim().toLowerCase();

        // Check if the typed text matches an available test by test name
        const exactMatch = availableSamples.find(s =>
            getSampleTestName(s).toLowerCase().trim() === trimmed
        );

        let updatedResults: TestResultEntry[] = [];

        setEditableResults(prev => {
            const copy = [...prev];
            if (exactMatch) {
                // If exact test name matched, update all details from that test
                copy[idx] = {
                    ...copy[idx],
                    testId: exactMatch._id,
                    testName: getSampleTestName(exactMatch),
                    unit: exactMatch.units || exactMatch.unit || "",
                    referenceRange: exactMatch.referenceRange || "-",
                    category: exactMatch.category || "",
                    patientPrice: parsePrice(exactMatch.patientPrice),
                };
            } else if (trimmed === "") {
                // When test name is removed/cleared, completely reset testId, category, price, and observations!
                copy[idx] = {
                    ...copy[idx],
                    testName: "",
                    testId: "",
                    category: "",
                    patientPrice: 0,
                    resultValue: "",
                    unit: "",
                    referenceRange: "-",
                    inputValues: {},
                    calculatedValues: {},
                    calculatedOutputs: [],
                };
            } else {
                // User is actively editing or typing a new test name:
                // Clear the previous testId and category so it considers ONLY the new test name!
                copy[idx] = {
                    ...copy[idx],
                    testName: typedName,
                    testId: "",
                    category: "",
                    patientPrice: 0,
                };
            }
            updatedResults = copy;
            return copy;
        });

        if (exactMatch) {
            fetchConfigForSample(exactMatch._id);
        }

        if (updatedResults.length > 0) {
            recalculateBilling(updatedResults);
        }

        setActiveSearchIndex(idx);
    };

    const handleSelectSample = (idx: number, sample: any) => {
        const sampleTestName = getSampleTestName(sample);
        const price = parsePrice(sample.patientPrice);
        const updatedRow: TestResultEntry = {
            testId: sample._id,
            testName: sampleTestName,
            resultValue: "",
            unit: sample.units || sample.unit || "",
            referenceRange: sample.referenceRange || "-",
            category: sample.category || "",
            patientPrice: price,
            flag: "Normal",
            inputValues: {},
            calculatedValues: {},
            calculatedOutputs: [],
        };

        const newResults = [...editableResults];
        newResults[idx] = updatedRow;
        setEditableResults(newResults);
        setActiveSearchIndex(null);
        setExpandedTestIndex(idx); // auto-expand selected test
        recalculateBilling(newResults);
        fetchConfigForSample(sample._id);
    };

    const handleAddNewTestRow = () => {
        const newRow: TestResultEntry = {
            testId: "",
            testName: "",
            resultValue: "",
            unit: "",
            referenceRange: "-",
            category: "",
            patientPrice: 0,
            flag: "Normal",
            inputValues: {},
            calculatedValues: {},
            calculatedOutputs: [],
        };
        const newResults = [...editableResults, newRow];
        setEditableResults(newResults);
        const newIdx = newResults.length - 1;
        setExpandedTestIndex(newIdx); // auto-expand new test
        setActiveSearchIndex(newIdx); // focus search
        recalculateBilling(newResults);
        if (availableSamples.length === 0) {
            fetchAvailableSamples();
        }
    };

    const handleRemoveTest = (removeIdx: number) => {
        const newResults = editableResults.filter((_, i) => i !== removeIdx);
        setEditableResults(newResults);
        if (expandedTestIndex === removeIdx) {
            setExpandedTestIndex(null);
        } else if (expandedTestIndex !== null && expandedTestIndex > removeIdx) {
            setExpandedTestIndex(expandedTestIndex - 1);
        }
        if (activeSearchIndex === removeIdx) {
            setActiveSearchIndex(null);
        }
        // Deduct removed test amount from total and due amount
        recalculateBilling(newResults);
    };

    const openTransferModal = (idx: number) => {
        const item = editableResults[idx];
        if (!item) return;
        setTransferModalIdx(idx);
        setTransferLabName(item.transfer?.labName || "");
        setTransferLabBranch(item.transfer?.labBranch || "");
        setTransferAmount(
            item.transfer?.amount !== undefined && item.transfer?.amount !== null
                ? String(item.transfer.amount)
                : ""
        );
        setTransferPdfFile(null);
        setTransferError("");
    };

    const closeTransferModal = () => {
        if (isTransferringTest) return;
        setTransferModalIdx(null);
        setTransferLabName("");
        setTransferLabBranch("");
        setTransferAmount("");
        setTransferPdfFile(null);
        setTransferError("");
    };

    const handleTransferTestSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedRecord || transferModalIdx === null) return;
        const targetItem = editableResults[transferModalIdx];
        if (!targetItem) return;

        if (!transferLabName.trim()) {
            setTransferError("Lab Name is required.");
            return;
        }

        setIsTransferringTest(true);
        setTransferError("");

        try {
            const token = localStorage.getItem("adminToken");
            const formData = new FormData();
            formData.append("testIndex", String(transferModalIdx));
            if (targetItem.testId) formData.append("testId", String(targetItem.testId));
            formData.append("testName", targetItem.testName || "");
            formData.append("labName", transferLabName.trim());
            formData.append("labBranch", transferLabBranch.trim());
            formData.append("amount", transferAmount.trim() || "0");
            if (transferPdfFile) {
                formData.append("pdf", transferPdfFile);
            }

            const res = await fetch(getApiUrl(`/api/admin/registrations/${selectedRecord._id}/transfer-test`), {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                body: formData,
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                setTransferError(data.message || "Failed to transfer test.");
                return;
            }

            const updatedRecord = data.data;
            const serverTransfer = updatedRecord?.testResults?.[transferModalIdx]?.transfer || {
                isTransferred: true,
                labName: transferLabName.trim(),
                labBranch: transferLabBranch.trim(),
                amount: Number(transferAmount) || 0,
                transferredAt: new Date().toISOString(),
            };

            setEditableResults(prev =>
                prev.map((row, i) => (i === transferModalIdx ? { ...row, transfer: serverTransfer } : row))
            );
            setRegistrations(prev =>
                prev.map(reg => (reg._id === selectedRecord._id ? updatedRecord : reg))
            );
            setSelectedRecord(updatedRecord);
            setSuccessMessage(`Test "${targetItem.testName}" transferred to ${transferLabName.trim()}.`);
            setTimeout(() => setSuccessMessage(""), 4000);
            setTransferModalIdx(null);
            setTransferPdfFile(null);
        } catch (err: any) {
            setTransferError(err?.message || "Network error while transferring test.");
        } finally {
            setIsTransferringTest(false);
        }
    };

    const toggleExpandTest = (idx: number) => {
        // Single accordion toggle: opening one automatically closes any previously open test
        setExpandedTestIndex(prev => prev === idx ? null : idx);
    };

    const getFilteredSamples = (typedQuery: string) => {
        // Collect all available samples + any tests from current patient record (both tests and testResults)
        const samplePool: any[] = [...availableSamples];

        if (selectedRecord && Array.isArray(selectedRecord.tests)) {
            selectedRecord.tests.forEach((t: any) => {
                const tName = getSampleTestName(t);
                if (tName && !samplePool.some(s => getSampleTestName(s).toLowerCase() === tName.toLowerCase())) {
                    samplePool.push(typeof t === "object" ? t : { testName: tName, _id: t });
                }
            });
        }

        if (selectedRecord && Array.isArray(selectedRecord.testResults)) {
            selectedRecord.testResults.forEach((tr: any) => {
                const trName = getSampleTestName(tr);
                if (trName && !samplePool.some(s => getSampleTestName(s).toLowerCase() === trName.toLowerCase())) {
                    samplePool.push({
                        _id: tr.testId || tr._id || `tr-${trName}`,
                        testName: trName,
                        category: tr.category || "",
                        organ: tr.organ || "",
                        units: tr.unit || "",
                        referenceRange: tr.referenceRange || "-",
                        patientPrice: tr.patientPrice || 0
                    });
                }
            });
        }

        // Filter out any entries that don't have a valid test name so we never show category-only items
        const validPool = samplePool.filter(s => Boolean(getSampleTestName(s)));
        const q = (typedQuery || "").trim().toLowerCase();

        if (!q) {
            return validPool.slice(0, 30);
        }

        // Helper to normalize strings (remove non-alphanumeric for slashes/hyphens/spaces)
        const normalize = (str: string) => str.toLowerCase().replace(/[^a-z0-9]/g, "");
        const cleanQ = normalize(q);

        // 1. Exact match on test name
        const exact = validPool.filter(s => getSampleTestName(s).toLowerCase() === q);

        // 2. Starts with query
        const startsWith = validPool.filter(s =>
            getSampleTestName(s).toLowerCase() !== q &&
            getSampleTestName(s).toLowerCase().startsWith(q)
        );

        // 3. Contains query
        const contains = validPool.filter(s =>
            !getSampleTestName(s).toLowerCase().startsWith(q) &&
            getSampleTestName(s).toLowerCase().includes(q)
        );

        // 4. Normalized match (handles "24 Hrs Urine Albumin/Creatinine Ratio" vs "24 hrs urine albumin / creatinine ratio")
        const normalized = validPool.filter(s => {
            const sClean = normalize(getSampleTestName(s));
            return sClean.length > 0 && cleanQ.length > 0 &&
                (sClean.includes(cleanQ) || cleanQ.includes(sClean)) &&
                !exact.includes(s) && !startsWith.includes(s) && !contains.includes(s);
        });

        // 5. Word boundary match
        const words = q.split(/[\s/,-]+/).filter(w => w.length > 1);
        const wordMatches = words.length > 0
            ? validPool.filter(s => {
                const sName = getSampleTestName(s).toLowerCase();
                return words.some(w => sName.includes(w)) &&
                    !exact.includes(s) && !startsWith.includes(s) && !contains.includes(s) && !normalized.includes(s);
            })
            : [];

        const combined = [...exact, ...startsWith, ...contains, ...normalized, ...wordMatches];

        // If nothing matched (e.g. user clicked into an existing test name to browse/change it),
        // fallback to displaying all valid tests so user can pick any test name
        if (combined.length === 0) {
            return validPool.slice(0, 30);
        }

        return combined.slice(0, 30);
    };

    const handleDynamicInputChange = async (testIndex: number, paramKey: string, val: string) => {
        const item = editableResults[testIndex];
        const testId = item.testId;
        const currentInputVals = { ...(item.inputValues || {}), [paramKey]: val };

        // 1. Immediately update input state for seamless user typing
        setEditableResults(prev => {
            const copy = [...prev];
            copy[testIndex] = {
                ...copy[testIndex],
                inputValues: currentInputVals
            };
            return copy;
        });

        if (!testId || !selectedRecord) return;
        const config = testConfigs[testId];

        // If no formula configured for this test, but dynamic inputs exist
        if (!config || !config.hasFormulas) {
            const entered = Object.entries(currentInputVals).filter(([_, v]) => v && String(v).trim() !== "");
            if (entered.length > 0) {
                const summary = entered.map(([k, v]) => `${k}: ${v}`).join(" | ");
                setEditableResults(prev => {
                    const copy = [...prev];
                    copy[testIndex] = { ...copy[testIndex], resultValue: summary };
                    return copy;
                });
            }
            return;
        }

        // 2. Call backend calculation API to calculate formula outputs
        setCalculatingTests(prev => ({ ...prev, [testId]: true }));
        setCalculationErrors(prev => ({ ...prev, [testId]: null }));

        try {
            const token = localStorage.getItem("adminToken");
            const res = await fetch(getApiUrl(`/api/admin/registrations/${selectedRecord._id}/tests/${testId}/calculate`), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ inputValues: currentInputVals })
            });

            const data = await res.json();
            if (res.ok && data.success) {
                const calculatedOutputs: CalculatedOutputItem[] = data.calculatedOutputs || [];
                const calculatedValues = data.calculatedValues || {};

                // Construct clean observation summary for report & verification
                const summaryParts = calculatedOutputs
                    .filter(co => co.value !== null && co.value !== undefined && !co.error)
                    .map(co => `${co.name}: ${co.value}${co.unit && co.unit !== '-' ? ' ' + co.unit : ''}`);

                setEditableResults(prev => {
                    const copy = [...prev];
                    copy[testIndex] = {
                        ...copy[testIndex],
                        calculatedValues,
                        calculatedOutputs,
                        resultValue: summaryParts.length > 0 ? summaryParts.join(" | ") : copy[testIndex].resultValue
                    };
                    return copy;
                });
            } else {
                setCalculationErrors(prev => ({ ...prev, [testId]: data.message || "Calculation failed" }));
            }
        } catch (err: any) {
            setCalculationErrors(prev => ({ ...prev, [testId]: err.message || "Calculation network error" }));
        } finally {
            setCalculatingTests(prev => ({ ...prev, [testId]: false }));
        }
    };

    const handleSaveResults = async (submitForAuth: boolean = false) => {
        if (!selectedRecord) return;

        const enteredCount = editableResults.filter(isTestEntered).length;
        const pendingCount = editableResults.length - enteredCount;

        if (submitForAuth && enteredCount === 0) {
            alert("Please enter observation values for at least one test before submitting to Authorization.");
            return;
        }

        setIsSubmitting(true);
        setSuccessMessage("");

        try {
            const token = localStorage.getItem("adminToken");
            const newStatus = submitForAuth ? "PENDING_AUTHORIZATION" : (selectedRecord.authorizationStatus === "AUTHORIZED" ? "AUTHORIZED" : "RESULT_ENTERED");
            
            const payload = {
                patientName: patientForm.patientName,
                age: { value: Number(patientForm.ageValue) || 0, type: patientForm.ageType },
                gender: patientForm.gender,
                mobileNumber: patientForm.mobileNumber,
                address: patientForm.address,
                referredBy: patientForm.referredBy,
                testResults: editableResults,
                tests: editableResults.map(r => r.testId).filter(Boolean),
                subtotal: billingSubtotal,
                discount: billingDiscount,
                discountType: billingDiscountType,
                totalAmount: billingTotalAmount,
                paidAmount: billingPaidAmount,
                paymentStatus: billingPaymentStatus,
                authorizationStatus: newStatus,
                notes: examinerNotes,
                authorizedBy: selectedRecord.authorizedBy || "",
                submitForAuth
            };

            const res = await fetch(getApiUrl(`/api/admin/registrations/${selectedRecord._id}/authorization`), {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            const data = await res.json();
            let updatedList: PatientTestRecord[] = [];
            if (data.success && data.data) {
                updatedList = registrations.map(item => item._id === selectedRecord._id ? data.data : item);
            } else {
                updatedList = registrations.map(item => {
                    if (item._id === selectedRecord._id) {
                        return {
                            ...item,
                            patientName: patientForm.patientName,
                            age: { value: Number(patientForm.ageValue) || 0, type: patientForm.ageType },
                            gender: patientForm.gender,
                            mobileNumber: patientForm.mobileNumber,
                            address: patientForm.address,
                            referredBy: patientForm.referredBy,
                            testResults: editableResults,
                            tests: editableResults.map(r => r.testId).filter(Boolean),
                            subtotal: billingSubtotal,
                            discount: billingDiscount,
                            discountType: billingDiscountType,
                            totalAmount: billingTotalAmount,
                            paidAmount: billingPaidAmount,
                            paymentStatus: billingPaymentStatus,
                            notes: examinerNotes,
                            authorizationStatus: newStatus
                        };
                    }
                    return item;
                });
            }

            setRegistrations(updatedList);
            localStorage.setItem("medoraa_shared_registrations", JSON.stringify(updatedList));

            if (submitForAuth) {
                if (pendingCount > 0) {
                    setSuccessMessage(`${enteredCount} test result(s) submitted to Authorization Desk! (${pendingCount} test${pendingCount > 1 ? 's' : ''} remaining pending)`);
                } else {
                    setSuccessMessage(`All ${enteredCount} test result(s) submitted for Pathologist Authorization!`);
                }
            } else {
                setSuccessMessage(`Test observations saved as draft (${enteredCount} entered, ${pendingCount} pending).`);
            }

            setTimeout(() => {
                setSelectedRecord(null);
                setSuccessMessage("");
            }, 1400);
        } catch (err) {
            console.error("Failed to save test results", err);
            const fallbackList = registrations.map(item => {
                if (item._id === selectedRecord._id) {
                    return {
                        ...item,
                        patientName: patientForm.patientName,
                        age: { value: Number(patientForm.ageValue) || 0, type: patientForm.ageType },
                        gender: patientForm.gender,
                        mobileNumber: patientForm.mobileNumber,
                        address: patientForm.address,
                        referredBy: patientForm.referredBy,
                        testResults: editableResults,
                        notes: examinerNotes,
                        authorizationStatus: submitForAuth ? "PENDING" : (item.authorizationStatus || "PENDING")
                    };
                }
                return item;
            });
            setRegistrations(fallbackList);
            localStorage.setItem("medoraa_shared_registrations", JSON.stringify(fallbackList));
        } finally {
            setIsSubmitting(false);
        }
    };

    const filteredRecords = registrations.filter(r => {
        const matchesSearch =
            r.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            r.registrationNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (r.referredBy || "").toLowerCase().includes(searchTerm.toLowerCase());

        if (statusFilter === "ALL") return matchesSearch;
        return matchesSearch && r.authorizationStatus === statusFilter;
    });

    const pendingCount = registrations.filter(r => (!r.testResults || r.testResults.length === 0 || r.testResults.some(t => !t.resultValue || !String(t.resultValue).trim()))).length;
    const recordedCount = registrations.filter(r => r.testResults && r.testResults.length > 0 && r.testResults.some(t => t.resultValue && String(t.resultValue).trim() !== "")).length;
    const flaggedCount = registrations.filter(r => r.authorizationStatus === "FLAGGED").length;
    const totalCount = registrations.length;

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 font-sans">
                <div className="w-8 h-8 border-2 border-slate-200 border-t-indigo-600 rounded-full animate-spin" />
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">Loading Examination Desk...</p>
            </div>
        );
    }

    // =========================================================================
    // 1. FULL PAGE RESULT ENTRY WORKSPACE
    // =========================================================================
    if (selectedRecord) {
        const currentEnteredCount = editableResults.filter(isTestEntered).length;
        const currentPendingCount = editableResults.length - currentEnteredCount;
        const currentDue = Math.max(0, Math.round((billingTotalAmount - billingPaidAmount) * 100) / 100);

        return (
            <div className="space-y-6 font-sans animate-in fade-in duration-300 w-full min-w-0">
                {/* UNIFIED CLASSIC HEADER TOOLBAR & PATIENT PROFILE BAR (SHARP EDGES) */}
                <div className="bg-white p-4 border border-slate-200 shadow-sm sticky top-0 z-30 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        {/* Left Side: Back Arrow & Classic Patient Profile Avatar */}
                        <div className="flex items-center gap-3 min-w-0">
                            <button
                                onClick={() => setSelectedRecord(null)}
                                className="p-1 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                                title="Back to Worklist"
                            >
                                <ArrowLeft className="w-5 h-5" />
                            </button>

                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center font-extrabold text-sm shadow-sm shrink-0">
                                <User className="w-5 h-5" />
                            </div>
                            <div className="flex flex-col min-w-0">
                                <div className="flex items-center gap-2">
                                    <h1 className="text-sm font-black text-slate-900 truncate">
                                        {patientForm.patientName || selectedRecord.patientName}
                                    </h1>
                                    <button
                                        onClick={() => setIsEditingPatient(!isEditingPatient)}
                                        className="p-1 rounded-full hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                                        title="Edit Patient Details"
                                    >
                                        <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
                                    <span className="bg-slate-100 text-slate-700 px-2 py-0.5 text-[11px] font-bold border border-slate-200">
                                        {patientForm.ageValue ? `${patientForm.ageValue} ${patientForm.ageType}` : "N/A"} / {patientForm.gender}
                                    </span>
                                    {patientForm.mobileNumber && (
                                        <>
                                            <span className="text-slate-300">•</span>
                                            <span className="flex items-center gap-1 text-[11px] text-slate-600 font-medium">
                                                <Phone className="w-3 h-3 text-slate-400" />
                                                {patientForm.mobileNumber}
                                            </span>
                                        </>
                                    )}
                                    {patientForm.address && (
                                        <>
                                            <span className="text-slate-300">•</span>
                                            <span className="text-[11px] text-slate-500 truncate max-w-[220px]" title={patientForm.address}>
                                                {patientForm.address}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Right Side: Actions */}
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                disabled={selectedRecord.authorizationStatus !== "AUTHORIZED" || currentEnteredCount === 0}
                                onClick={() => {
                                    if (selectedRecord.authorizationStatus === "AUTHORIZED" && currentEnteredCount > 0) {
                                        const enteredOnly = editableResults.filter(t => t.resultValue && String(t.resultValue).trim() !== "");
                                        setReportModalRecord({
                                            ...selectedRecord,
                                            patientName: patientForm.patientName,
                                            age: { value: Number(patientForm.ageValue) || 0, type: patientForm.ageType },
                                            gender: patientForm.gender,
                                            mobileNumber: patientForm.mobileNumber,
                                            address: patientForm.address,
                                            testResults: enteredOnly,
                                            notes: examinerNotes
                                        });
                                        setIsReportModalOpen(true);
                                    }
                                }}
                                className={cn(
                                    "flex items-center gap-1.5 px-3 py-2 border text-xs font-bold transition-all shrink-0",
                                    selectedRecord.authorizationStatus === "AUTHORIZED" && currentEnteredCount > 0
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 cursor-pointer active:scale-95"
                                        : "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed opacity-60"
                                )}
                                title={
                                    selectedRecord.authorizationStatus !== "AUTHORIZED"
                                        ? "Report must be authorized before printing"
                                        : currentEnteredCount === 0
                                        ? "No entered test results to print"
                                        : `Print / Download Official Report (${currentEnteredCount} entered result${currentEnteredCount > 1 ? "s" : ""})`
                                }
                            >
                                <Download className="w-4 h-4" />
                                Download Report
                            </button>
                            <button
                                onClick={() => handleSaveResults(false)}
                                disabled={isSubmitting}
                                className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-bold transition-all cursor-pointer"
                            >
                                <Save className="w-4 h-4" />
                                Save Draft
                            </button>
                            <button
                                onClick={() => handleSaveResults(true)}
                                disabled={isSubmitting}
                                className={cn(
                                    "flex items-center gap-2 px-5 py-2 text-white text-xs font-extrabold shadow-sm active:scale-95 transition-all cursor-pointer",
                                    currentEnteredCount > 0
                                        ? "bg-indigo-600 hover:bg-indigo-700"
                                        : "bg-slate-400 hover:bg-slate-500 opacity-70"
                                )}
                            >
                                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                {currentEnteredCount > 0
                                    ? `Submit ${currentEnteredCount} Test${currentEnteredCount > 1 ? "s" : ""} to Authorization`
                                    : "Submit to Authorization"}
                            </button>
                        </div>
                    </div>

                    {/* Collapsible Compact Patient Edit Drawer */}
                    {isEditingPatient && (
                        <div className="bg-slate-50/90 p-3 border border-indigo-200 space-y-3 animate-in fade-in duration-200 pt-3 border-t border-slate-200">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                    <Pencil className="w-3.5 h-3.5 text-indigo-600" />
                                    Edit Patient Demographic Profile
                                </span>
                                <button
                                    onClick={() => setIsEditingPatient(false)}
                                    className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
                                >
                                    Cancel
                                </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                <div>
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Patient Name</label>
                                    <input
                                        type="text"
                                        value={patientForm.patientName || ""}
                                        onChange={(e) => setPatientForm({ ...patientForm, patientName: e.target.value })}
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 font-bold text-slate-900 outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                                    />
                                </div>
                                <div className="flex gap-1">
                                    <div className="flex-1">
                                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Age</label>
                                        <input
                                            type="number"
                                            value={patientForm.ageValue || ""}
                                            onChange={(e) => setPatientForm({ ...patientForm, ageValue: e.target.value })}
                                            className="w-full px-2 py-1.5 bg-white border border-slate-200 font-bold text-slate-900 outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                                        />
                                    </div>
                                    <div className="w-16">
                                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Unit</label>
                                        <select
                                            value={patientForm.ageType || "Years"}
                                            onChange={(e) => setPatientForm({ ...patientForm, ageType: e.target.value })}
                                            className="w-full px-1.5 py-1.5 bg-white border border-slate-200 font-bold text-slate-900 outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                                        >
                                            <option value="Years">Yrs</option>
                                            <option value="Months">Mo</option>
                                            <option value="Days">Days</option>
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Gender</label>
                                    <select
                                        value={patientForm.gender || "Male"}
                                        onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value })}
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 font-bold text-slate-900 outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                                    >
                                        <option value="Male">Male</option>
                                        <option value="Female">Female</option>
                                        <option value="Other">Other</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Mobile Contact</label>
                                    <input
                                        type="text"
                                        value={patientForm.mobileNumber || ""}
                                        onChange={(e) => setPatientForm({ ...patientForm, mobileNumber: e.target.value })}
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 font-bold text-slate-900 outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                                    />
                                </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200/60">
                                <button
                                    type="button"
                                    onClick={() => setIsEditingPatient(false)}
                                    className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[11px] transition-all cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleApplyPatientChanges}
                                    className="flex items-center gap-1 px-3.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] shadow-xs transition-all cursor-pointer"
                                >
                                    <Check className="w-3 h-3" />
                                    Save Changes
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Main Parameter Entry Table & Financial Due Sync */}
                <div className="bg-white border border-slate-200 p-6 shadow-sm space-y-4 w-full min-w-0">
                    {/* Total Tests Summary Bar */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Total Tests</span>
                            <span className="text-sm font-black text-slate-800">{editableResults.length} Tests</span>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                                <FlaskConical className="w-5 h-5 text-indigo-600" />
                                Test Parameter & Result Entry Table
                            </h2>
                            <p className="text-slate-500 text-xs font-semibold mt-0.5">
                                Click the <span className="font-bold text-indigo-600">"V" icon</span> to view and enter parameters for that test.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                {currentEnteredCount} Entered
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                                {currentPendingCount} Pending
                            </span>
                        </div>
                    </div>

                    <div className="border border-slate-200 overflow-x-auto shadow-sm w-full">
                        <table className="w-full table-fixed text-left border-collapse font-sans min-w-[720px]">
                            <thead>
                                <tr className="bg-slate-100/90 border-b border-slate-200 font-black text-slate-700 text-xs uppercase tracking-wider">
                                    <th className="py-3 px-3 w-14 text-center">V</th>
                                    <th className="py-3 px-4 w-[28%]">Test Parameter Name</th>
                                    <th className="py-3 px-4 w-[16%]">Category &amp; Price</th>
                                    <th className="py-3 px-4 w-[32%]">Observation / Formula Summary</th>
                                    <th className="py-3 px-3 w-[14%] text-center">Status</th>
                                    <th className="py-3 px-3 w-36 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                                {editableResults.map((item, idx) => {
                                    const testId = item.testId;
                                    const config = testId ? testConfigs[testId] : null;
                                    const isDynamic = Boolean(config && (config.hasDynamicInputs || config.hasFormulas));
                                    const isEntered = isTestEntered(item);
                                    const isCalculating = Boolean(testId && calculatingTests[testId]);
                                    const calcError = testId ? calculationErrors[testId] : null;
                                    const isExpanded = expandedTestIndex === idx;

                                    return (
                                        <React.Fragment key={idx}>
                                            <tr className={cn(
                                                "transition-colors",
                                                isExpanded ? "bg-indigo-50/40" : (isEntered ? "bg-emerald-50/20 hover:bg-emerald-50/40" : "hover:bg-slate-50/70")
                                            )}>
                                                {/* V Chevron Toggle Accordion Button */}
                                                <td className="py-3 px-3 text-center align-middle">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleExpandTest(idx)}
                                                        className={cn(
                                                            "w-8 h-8 rounded-lg border transition-all inline-flex items-center justify-center cursor-pointer",
                                                            isExpanded
                                                                ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                                                                : "bg-slate-50 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-300 border-slate-200"
                                                        )}
                                                        title={isExpanded ? "Collapse input fields (V)" : "Click (V) to view and enter input fields"}
                                                    >
                                                        {isExpanded ? (
                                                            <ChevronUp className="w-4 h-4" />
                                                        ) : (
                                                            <ChevronDown className="w-4 h-4" />
                                                        )}
                                                    </button>
                                                </td>

                                                {/* Test Name (Read-only) */}
                                                <td className="py-3 px-4 align-middle break-words">
                                                    <div className="text-xs font-black text-slate-900 break-words">
                                                        {item.testName || "Diagnostic Parameter"}
                                                    </div>
                                                    {item.transfer?.isTransferred && (
                                                        <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                                                            <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                                            <span>
                                                                Transferred: {item.transfer.labName}
                                                                {item.transfer.labBranch ? ` (${item.transfer.labBranch})` : ""}
                                                            </span>
                                                        </div>
                                                    )}
                                                </td>

                                                {/* Category & Price */}
                                                <td className="py-3 px-4 align-middle break-words">
                                                    <div className="text-xs font-bold text-slate-800">
                                                        ₹{(item.patientPrice || 0).toFixed(2)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400 font-medium break-words">
                                                        {item.category || (item.testName ? "Diagnostic" : "—")}
                                                    </div>
                                                </td>

                                                {/* Observed / Calculated Summary */}
                                                <td className="py-3 px-4 align-middle max-w-0 overflow-hidden">
                                                    {item.resultValue && String(item.resultValue).trim() !== "" ? (
                                                        <div className="text-xs font-black text-slate-900 truncate w-full" title={item.resultValue}>
                                                            {item.resultValue}
                                                            {item.unit && !item.resultValue.includes(item.unit) ? ` ${item.unit}` : ""}
                                                        </div>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleExpandTest(idx)}
                                                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline decoration-indigo-300 flex items-center gap-1 cursor-pointer"
                                                        >
                                                            <span>Click (V) to record values</span>
                                                        </button>
                                                    )}
                                                </td>

                                                {/* Status Badge */}
                                                <td className="py-3 px-3 text-center align-middle">
                                                    {isEntered ? (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                                                            Entered
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                                                            Pending
                                                        </span>
                                                    )}
                                                </td>

                                                {/* Transfer & Remove Test Actions (No download option beside transfer) */}
                                                <td className="py-3 px-3 text-center align-middle">
                                                    <div className="inline-flex items-center justify-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => openTransferModal(idx)}
                                                            className={cn(
                                                                "px-2.5 py-1.5 rounded text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer border",
                                                                item.transfer?.isTransferred
                                                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                                                                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
                                                            )}
                                                            title={
                                                                item.transfer?.isTransferred
                                                                    ? `Transferred to ${item.transfer.labName}. Click to edit transfer.`
                                                                    : "Transfer this test to an outsourced lab"
                                                            }
                                                        >
                                                            <ArrowRightLeft className="w-3.5 h-3.5" />
                                                            <span>{item.transfer?.isTransferred ? "Transferred" : "Transfer"}</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveTest(idx)}
                                                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                                            title="Remove Test (Deducts amount from total and due)"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>

                                            {/* Accordion Expansion Panel: ONLY shown when this test's V icon is clicked */}
                                            {isExpanded && (
                                                <tr className="bg-slate-50/80 border-b-2 border-indigo-200">
                                                    <td colSpan={6} className="p-4 sm:p-5">
                                                        <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-4 shadow-sm">
                                                            {isDynamic ? (
                                                                <>
                                                                    {/* Section 1: Inputs Grid */}
                                                                    <div>
                                                                        <div className="flex items-center justify-between mb-2.5">
                                                                            <span className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                                                                                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                                                                                Input Parameters ({config?.inputConfig?.parameters?.length || 1})
                                                                            </span>
                                                                            <span className="text-[10px] font-bold text-slate-400">
                                                                                Enter observed values to trigger automatic backend formula calculation
                                                                            </span>
                                                                        </div>

                                                                        <div className="space-y-4">
                                                                            {(() => {
                                                                                const params = config?.inputConfig?.parameters || [];
                                                                                const groups: { name: string; items: ParameterDef[] }[] = [];
                                                                                params.forEach((param) => {
                                                                                    const cat = (param.subCategory || "").trim();
                                                                                    const existing = groups.find((g) => g.name === cat);
                                                                                    if (existing) {
                                                                                        existing.items.push(param);
                                                                                    } else {
                                                                                        groups.push({ name: cat, items: [param] });
                                                                                    }
                                                                                });

                                                                                return groups.map((grp, gIdx) => (
                                                                                    <div key={gIdx} className="space-y-2">
                                                                                        {grp.name && (
                                                                                            <div className="flex items-center gap-2 pt-2 pb-1 border-b border-indigo-100">
                                                                                                <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5">
                                                                                                    <SlidersHorizontal className="w-3 h-3 text-indigo-500" />
                                                                                                    {grp.name}
                                                                                                </span>
                                                                                            </div>
                                                                                        )}
                                                                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                                                                            {grp.items.map((param) => {
                                                                                                const val = item.inputValues?.[param.key] ?? "";
                                                                                                return (
                                                                                                    <div key={param.key} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                                                                                                        <div className="flex items-center justify-between">
                                                                                                            <label className="text-[11px] font-black text-slate-800 block truncate">
                                                                                                                {param.name}
                                                                                                            </label>
                                                                                                            <span className="text-[10px] font-mono font-bold text-slate-500">
                                                                                                                {param.unit ? param.unit : "-"}
                                                                                                            </span>
                                                                                                        </div>
                                                                                                        <input
                                                                                                            type="text"
                                                                                                            placeholder={`Enter ${param.name}`}
                                                                                                            value={val || ""}
                                                                                                            onChange={(e) => handleDynamicInputChange(idx, param.key, e.target.value)}
                                                                                                            className="w-full px-3 py-1.5 bg-white border border-slate-200 font-black text-xs text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 rounded"
                                                                                                        />
                                                                                                        {param.referenceRange && param.referenceRange !== "-" && (
                                                                                                            <div className="text-[10px] font-semibold text-slate-500 pt-1 border-t border-slate-100 mt-1">
                                                                                                                <span className="block text-[9px] uppercase tracking-wider text-slate-400 font-extrabold mb-0.5">Ref Range:</span>
                                                                                                                <div className="font-mono text-slate-700 whitespace-pre-line leading-relaxed">
                                                                                                                    {param.referenceRange}
                                                                                                                </div>
                                                                                                            </div>
                                                                                                        )}
                                                                                                    </div>
                                                                                                );
                                                                                            })}
                                                                                        </div>
                                                                                    </div>
                                                                                ));
                                                                            })()}
                                                                        </div>
                                                                    </div>

                                                                    {/* Section 2: Calculated Outputs */}
                                                                    {config?.hasFormulas && (
                                                                        <div className="pt-3 border-t border-slate-100">
                                                                            <div className="flex items-center justify-between mb-2">
                                                                                <span className="text-xs font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                                                                                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                                                                    Automatically Calculated Formula Results
                                                                                </span>
                                                                                {isCalculating && (
                                                                                    <span className="text-[10px] font-bold text-indigo-600 flex items-center gap-1">
                                                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                                                        Calculating...
                                                                                    </span>
                                                                                )}
                                                                            </div>

                                                                            {calcError && (
                                                                                <div className="p-2 mb-2 bg-rose-50 border border-rose-200 rounded text-rose-700 text-[11px] font-bold flex items-center gap-1.5">
                                                                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                                                                    <span>{calcError}</span>
                                                                                </div>
                                                                            )}

                                                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                                                                {(config?.calculationConfig?.formulas || []).map((formula) => {
                                                                                    const outItem = item.calculatedOutputs?.find(co => co.key === formula.outputKey);
                                                                                    const calculatedVal = outItem?.value ?? item.calculatedValues?.[formula.outputKey];
                                                                                    const hasVal = calculatedVal !== undefined && calculatedVal !== null && !isNaN(Number(calculatedVal));
                                                                                    const calcRefRange = outItem?.referenceRange && outItem.referenceRange !== "-"
                                                                                        ? outItem.referenceRange
                                                                                        : (formula.referenceRange && formula.referenceRange !== "-" ? formula.referenceRange : "");

                                                                                    return (
                                                                                        <div
                                                                                            key={formula.outputKey}
                                                                                            className={cn(
                                                                                                "p-3 rounded-lg border flex flex-col justify-between gap-1.5 transition-all",
                                                                                                hasVal
                                                                                                    ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                                                                                                    : "bg-slate-50 border-slate-200 text-slate-500"
                                                                                            )}
                                                                                        >
                                                                                            <div className="flex items-center justify-between gap-2">
                                                                                                <div>
                                                                                                    <div className="text-[11px] font-black text-slate-700">
                                                                                                        {formula.outputName}
                                                                                                    </div>
                                                                                                    <div className="text-[10px] font-mono text-slate-400">
                                                                                                        {formula.expression}
                                                                                                    </div>
                                                                                                </div>
                                                                                                <div className="text-right">
                                                                                                    <div className="text-sm font-black font-mono">
                                                                                                        {hasVal ? calculatedVal : "—"}
                                                                                                    </div>
                                                                                                    <div className="text-[10px] font-bold text-slate-400">
                                                                                                        {formula.unit || "-"}
                                                                                                    </div>
                                                                                                </div>
                                                                                            </div>
                                                                                            {calcRefRange && (
                                                                                                <div className="text-[10px] font-semibold text-slate-500 pt-1 border-t border-slate-200/60">
                                                                                                    <span className="uppercase tracking-wider text-[9px] text-slate-400 font-extrabold mr-1">Ref:</span>
                                                                                                    <span className="font-mono text-slate-700 whitespace-pre-line">{calcRefRange}</span>
                                                                                                </div>
                                                                                            )}
                                                                                        </div>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        </div>
                                                                    )}
                                                                </>
                                                            ) : (
                                                                /* Standard Non-Dynamic Test Direct Entry */
                                                                <div className="space-y-3">
                                                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                                        <div>
                                                                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                                                                                Observed Value *
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                placeholder="e.g. 13.5"
                                                                                value={item.resultValue || ""}
                                                                                onChange={(e) => handleResultChange(idx, "resultValue", e.target.value)}
                                                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 font-black text-xs text-slate-900 rounded outline-none focus:ring-2 focus:ring-indigo-500"
                                                                            />
                                                                        </div>

                                                                        <div>
                                                                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                                                                                Unit
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                placeholder="e.g. g/dL, mg/dL"
                                                                                value={item.unit || ""}
                                                                                onChange={(e) => handleResultChange(idx, "unit", e.target.value)}
                                                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 font-semibold text-xs text-slate-800 rounded outline-none focus:ring-2 focus:ring-indigo-500"
                                                                            />
                                                                        </div>

                                                                        <div>
                                                                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                                                                                Reference Range
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                placeholder="e.g. 12.0 - 15.5"
                                                                                value={item.referenceRange || ""}
                                                                                onChange={(e) => handleResultChange(idx, "referenceRange", e.target.value)}
                                                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 font-semibold text-xs text-slate-700 rounded outline-none focus:ring-2 focus:ring-indigo-500"
                                                                            />
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Examiner Notes */}
                    <div className="pt-4 space-y-1.5">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Examiner Observations & Technical Notes</label>
                        <textarea
                            rows={3}
                            placeholder="Add internal observations, reagent lot numbers, or sample quality notes for the Pathologist..."
                            value={examinerNotes}
                            onChange={(e) => setExaminerNotes(e.target.value)}
                            className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-none text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-all resize-none"
                        />
                    </div>
                </div>

                {/* Per-Test Transfer Modal */}
                {transferModalIdx !== null && editableResults[transferModalIdx] && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
                        <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700">
                                        <ArrowRightLeft className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black text-slate-900">Transfer Test</h3>
                                        <p className="text-[11px] font-semibold text-slate-500 truncate max-w-[260px]">
                                            {editableResults[transferModalIdx].testName}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={closeTransferModal}
                                    disabled={isTransferringTest}
                                    className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleTransferTestSubmit} className="p-5 space-y-4">
                                {transferError && (
                                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-2">
                                        <AlertCircle className="w-4 h-4 shrink-0" />
                                        <span>{transferError}</span>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                                        Lab Name *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Enter outsourced lab name"
                                        value={transferLabName}
                                        onChange={(e) => setTransferLabName(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                                        Lab Branch
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Enter lab branch"
                                        value={transferLabBranch}
                                        onChange={(e) => setTransferLabBranch(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                                        Amount (Outsourced Lab Cost ₹)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        placeholder="0.00"
                                        value={transferAmount}
                                        onChange={(e) => setTransferAmount(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                                        Upload PDF (Cloudinary)
                                    </label>
                                    <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-indigo-50/40 hover:border-indigo-300 transition-colors">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <Upload className="w-4 h-4 text-indigo-600 shrink-0" />
                                            <span className="text-xs font-semibold text-slate-700 truncate">
                                                {transferPdfFile
                                                    ? transferPdfFile.name
                                                    : editableResults[transferModalIdx].transfer?.pdfFileName
                                                    ? `Current: ${editableResults[transferModalIdx].transfer?.pdfFileName}`
                                                    : "Choose PDF file..."}
                                            </span>
                                        </div>
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                                            Browse
                                        </span>
                                        <input
                                            type="file"
                                            accept="application/pdf,.pdf"
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0] || null;
                                                setTransferPdfFile(file);
                                            }}
                                        />
                                    </label>
                                </div>

                                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                                    <button
                                        type="button"
                                        onClick={closeTransferModal}
                                        disabled={isTransferringTest}
                                        className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isTransferringTest}
                                        className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                                    >
                                        {isTransferringTest ? (
                                            <>
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                <span>Uploading & Saving...</span>
                                            </>
                                        ) : (
                                            <>
                                                <Send className="w-3.5 h-3.5" />
                                                <span>Save Transfer</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

            </div>
        );
    }

    // =========================================================================
    // 2. EXAMINER WORKLIST DASHBOARD VIEW
    // =========================================================================
    return (
        <div className="space-y-6 font-sans animate-in fade-in duration-500">
            {/* Header Banner */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
                <div>
                    <div className="flex items-center gap-2">
                        <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600 border border-indigo-100">
                            <FlaskConical className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Examination Desk</h1>
                            <p className="text-slate-500 text-xs font-semibold mt-0.5">Select a patient sample to enter test observation values & metrics</p>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl">
                        <User className="w-4 h-4 text-slate-400" />
                        <div className="flex flex-col text-left">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Examiner</span>
                            <span className="text-xs font-black text-slate-800">{user?.name || "Lab Technician"}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Metrics Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <DashboardCard
                    title="Pending Result Entry"
                    value={pendingCount}
                    icon={Clock}
                    color="amber"
                    description="Awaiting value recording"
                />
                <DashboardCard
                    title="Results Recorded"
                    value={recordedCount}
                    icon={BadgeCheck}
                    color="indigo"
                    description="Submitted / Ready for Auth"
                />
                <DashboardCard
                    title="Flagged / Re-test"
                    value={flaggedCount}
                    icon={AlertTriangle}
                    color="rose"
                    description="Re-verification requested"
                />
                <DashboardCard
                    title="Total Workload"
                    value={totalCount}
                    icon={Zap}
                    color="blue"
                    description="Assigned patient batch"
                />
            </div>

            {/* Worklist Section */}
            <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 overflow-hidden space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="relative w-full md:w-[350px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search patient, reg no, or doctor..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-none text-xs font-semibold outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition-all text-slate-900"
                        />
                    </div>

                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
                        {[
                            { label: "All Work", value: "ALL" },
                            { label: `Pending Entry (${pendingCount})`, value: "PENDING" },
                            { label: `Flagged (${flaggedCount})`, value: "FLAGGED" }
                        ].map(tab => (
                            <button
                                key={tab.value}
                                onClick={() => setStatusFilter(tab.value)}
                                className={cn(
                                    "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all",
                                    statusFilter === tab.value
                                        ? "bg-white text-slate-900 shadow-sm font-extrabold"
                                        : "text-slate-500 hover:text-slate-800"
                                )}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Table */}
                <div className="overflow-x-auto border border-slate-100 rounded-xl">
                    <table className="w-full text-left border-collapse font-sans">
                        <thead>
                            <tr className="bg-slate-50/80 border-b border-slate-100">
                                <th className="py-3 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Reg No / Date</th>
                                <th className="py-3 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Patient Info</th>
                                <th className="py-3 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Assigned Tests</th>
                                <th className="py-3 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Recorded Values</th>
                                <th className="py-3 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Status</th>
                                <th className="py-3 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredRecords.length > 0 ? (
                                filteredRecords.map((row) => {
                                    const status = row.authorizationStatus || "PENDING";
                                    const enteredResults = row.testResults ? row.testResults.filter(t => t.resultValue && String(t.resultValue).trim() !== "") : [];
                                    const enteredCount = enteredResults.length;
                                    const totalTests = row.testResults && row.testResults.length > 0
                                        ? row.testResults.length
                                        : (row.tests && row.tests.length > 0 ? row.tests.length : 0);
                                    const pendingTestsCount = Math.max(0, totalTests - enteredCount);
                                    
                                    const displayTests = row.tests && row.tests.length > 0
                                        ? row.tests.map((t: any) => typeof t === "string" ? t : t.testName || t.name).join(", ")
                                        : "Routine Test Panel";

                                    const displayResults = enteredCount > 0
                                        ? enteredResults.map(tr => `${tr.testName}: ${tr.resultValue} ${tr.unit || ""}`.trim()).join(", ")
                                        : "No values recorded yet";

                                    return (
                                        <tr key={row._id} className="hover:bg-slate-50/60 transition-colors">
                                            <td className="py-3.5 px-4">
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-extrabold text-slate-900">{row.registrationNumber}</span>
                                                    <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1 mt-0.5">
                                                        <Clock className="w-3 h-3" /> {row.registrationDate} ({row.registrationTime})
                                                    </span>
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-4">
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-bold text-slate-800">{row.patientName}</span>
                                                    <span className="text-[10px] font-medium text-slate-500">
                                                        {row.age?.value} {row.age?.type} • {row.gender}
                                                    </span>
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-4 max-w-[220px]">
                                                <span className="text-xs font-semibold text-slate-700 line-clamp-1">
                                                    {displayTests}
                                                </span>
                                            </td>

                                            <td className="py-3.5 px-4 max-w-[280px]">
                                                <div className="flex flex-col gap-1">
                                                    <span className={cn(
                                                        "text-xs font-bold line-clamp-1",
                                                        enteredCount > 0 ? "text-indigo-900" : "text-slate-400 italic"
                                                    )}>
                                                        {displayResults}
                                                    </span>
                                                    {pendingTestsCount > 0 && enteredCount > 0 && (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded w-fit">
                                                            +{pendingTestsCount} test{pendingTestsCount > 1 ? "s" : ""} pending
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-4">
                                                {status === "AUTHORIZED" ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-md border bg-emerald-50 text-emerald-700 border-emerald-200">
                                                        {pendingTestsCount > 0 ? `Partial Auth (${enteredCount}/${totalTests})` : "Authorized"}
                                                    </span>
                                                ) : status === "FLAGGED" ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-md border bg-rose-50 text-rose-700 border-rose-200">
                                                        Flagged
                                                    </span>
                                                ) : enteredCount > 0 && pendingTestsCount > 0 ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-md border bg-amber-50 text-amber-800 border-amber-300">
                                                        Partial ({enteredCount} Entered, {pendingTestsCount} Pending)
                                                    </span>
                                                ) : enteredCount > 0 && pendingTestsCount === 0 ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-md border bg-indigo-50 text-indigo-700 border-indigo-200">
                                                        Submitted for Auth ({enteredCount})
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider rounded-md border bg-slate-100 text-slate-600 border-slate-200">
                                                        Pending Entry ({totalTests || 1})
                                                    </span>
                                                )}
                                            </td>

                                            <td className="py-3.5 px-4 text-right">
                                                <div className="flex items-center justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        disabled={status !== "AUTHORIZED" || enteredCount === 0}
                                                        onClick={() => {
                                                            if (status === "AUTHORIZED" && enteredCount > 0) {
                                                                setReportModalRecord({ ...row, testResults: enteredResults });
                                                                setIsReportModalOpen(true);
                                                            }
                                                        }}
                                                        className={cn(
                                                            "p-2 transition-all cursor-pointer border rounded-full",
                                                            status === "AUTHORIZED" && enteredCount > 0
                                                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 shadow-xs"
                                                                : "bg-slate-50 text-slate-300 border-slate-200 opacity-40 cursor-not-allowed"
                                                        )}
                                                        title={
                                                            status !== "AUTHORIZED"
                                                                ? "Download disabled — Awaiting Pathologist Authorization"
                                                                : enteredCount === 0
                                                                ? "Download disabled — No test results entered yet"
                                                                : `Download / Print Official Pathology Report (${enteredCount} entered result${enteredCount > 1 ? "s" : ""})`
                                                        }
                                                    >
                                                        <Download className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => setSelectedRecord(row)}
                                                        className="px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-600/10 transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer rounded-none"
                                                    >
                                                        <FlaskConical className="w-3.5 h-3.5" />
                                                        Enter / Edit Results
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-xs font-bold text-slate-400 uppercase tracking-widest">
                                        No patient samples found for examination.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Official Pathology Report Modal */}
            <PathologyReportModal
                record={reportModalRecord}
                isOpen={isReportModalOpen}
                onClose={() => setIsReportModalOpen(false)}
            />
        </div>
    );
}
