"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  SlidersHorizontal,
  Calculator,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Database,
  RefreshCw,
  Sparkles,
  Play,
  ArrowRight,
  Info,
} from "lucide-react";
import { getApiUrl } from "@/lib/api";
import ReportNotePointsEditor from "@/app/admin/components/ReportNotePointsEditor";

interface ParameterRow {
  key: string;
  name: string;
  unit: string;
  referenceRange: string;
  referenceRanges?: string[];
  subCategory?: string;
  displayOrder?: number | null;
  isKeyCustomized?: boolean;
}

interface FormulaRow {
  outputKey: string;
  outputName: string;
  unit: string;
  referenceRange: string;
  referenceRanges?: string[];
  expression: string;
  displayOrder?: number | null;
  isKeyCustomized?: boolean;
}

// Convert string to clean camelCase identifier key
const toCamelCaseKey = (name: string, index: number, prefix = "param"): string => {
  if (!name || !name.trim()) return `${prefix}${index + 1}`;
  const clean = name.trim().replace(/[^a-zA-Z0-9\s]/g, " ");
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return `${prefix}${index + 1}`;

  let camel =
    words[0].toLowerCase() +
    words
      .slice(1)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join("");

  if (/^[0-9]/.test(camel)) {
    camel = `p_${camel}`;
  }

  return camel;
};

export default function SampleInputConfigPage() {
  const params = useParams();
  const router = useRouter();
  const sampleId = params?.sampleId as string;

  // Sample Meta State (Sample ID omitted from UI as requested)
  const [sampleName, setSampleName] = useState<string>("");
  const [organ, setOrgan] = useState<string>("-");
  const [category, setCategory] = useState<string>("-");

  // Input Fields State
  const [inputCount, setInputCount] = useState<number>(1);
  const [reportNote, setReportNote] = useState<string>("");
  const [parameters, setParameters] = useState<ParameterRow[]>([
    { key: "result", name: "Result", unit: "-", referenceRange: "-", referenceRanges: ["-"], subCategory: "", displayOrder: 1, isKeyCustomized: false },
  ]);

  // Formulas State
  const [formulas, setFormulas] = useState<FormulaRow[]>([]);
  const [calculationType, setCalculationType] = useState<string>("CUSTOM");
  const [focusedFormulaIndex, setFocusedFormulaIndex] = useState<number>(0);

  // Loading & Saving States
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Live Formula Simulator State
  const [testValues, setTestValues] = useState<Record<string, string>>({});
  const [simulationOutputs, setSimulationOutputs] = useState<Record<string, any> | null>(null);
  const [executionOrder, setExecutionOrder] = useState<string[]>([]);
  const [simulationDependencies, setSimulationDependencies] = useState<Record<string, string[]>>({});
  const [simulationAllDependencies, setSimulationAllDependencies] = useState<Record<string, string[]>>({});
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simulationError, setSimulationError] = useState<string | null>(null);

  // Load both input configuration and formula configuration
  const loadConfiguration = async () => {
    if (!sampleId) return;
    setLoading(true);
    setErrorMessage(null);

    try {
      const token = localStorage.getItem("adminToken");

      // 1. Fetch Inputs
      const resInputs = await fetch(getApiUrl(`/api/sample-inputs/${sampleId}`), {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      const dataInputs = await resInputs.json();

      if (resInputs.ok && dataInputs.success && dataInputs.data) {
        setSampleName(dataInputs.data.sampleName || "Laboratory Test");
        setOrgan(dataInputs.data.organ || "-");
        setCategory(dataInputs.data.category || "-");
        setReportNote(dataInputs.data.reportNote || "");

        const rawParams = dataInputs.data.parameters || [];
        if (rawParams.length > 0) {
          setParameters(
            rawParams.map((p: any, idx: number) => {
              let ranges = Array.isArray(p.referenceRanges) && p.referenceRanges.length > 0
                ? p.referenceRanges.map((r: any) => String(r || "").trim()).filter(Boolean)
                : (p.referenceRange ? String(p.referenceRange).split("\n").map((r) => r.trim()).filter(Boolean) : []);
              if (ranges.length === 0) ranges = ["-"];
              const parsedOrder = Number(p.displayOrder);
              return {
                key: p.key || "",
                name: p.name || "",
                unit: p.unit || "-",
                referenceRange: ranges.join("\n"),
                referenceRanges: ranges,
                subCategory: p.subCategory || "",
                displayOrder: Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : idx + 1,
                isKeyCustomized: true,
              };
            })
          );
          setInputCount(rawParams.length);
        } else {
          setParameters([{ key: "result", name: "Result", unit: "-", referenceRange: "-", referenceRanges: ["-"], subCategory: "", displayOrder: 1, isKeyCustomized: false }]);
          setInputCount(1);
        }
      }

      // 2. Fetch Formulas
      const resFormulas = await fetch(getApiUrl(`/api/sample-calculations/${sampleId}`), {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      const dataFormulas = await resFormulas.json();

      if (resFormulas.ok && dataFormulas.success && dataFormulas.data) {
        setCalculationType(dataFormulas.data.calculationType || "CUSTOM");
        const rawFormulas = dataFormulas.data.formulas || [];
        if (rawFormulas.length > 0) {
          setFormulas(
            rawFormulas.map((f: any) => {
              let ranges = Array.isArray(f.referenceRanges) && f.referenceRanges.length > 0
                ? f.referenceRanges.map((r: any) => String(r || "").trim()).filter(Boolean)
                : (f.referenceRange ? String(f.referenceRange).split("\n").map((r) => r.trim()).filter(Boolean) : []);
              if (ranges.length === 0) ranges = ["-"];
              const parsedOrder = Number(f.displayOrder);
              return {
                outputKey: f.outputKey || "",
                outputName: f.outputName || "",
                unit: f.unit || "-",
                referenceRange: ranges.join("\n"),
                referenceRanges: ranges,
                expression: f.expression || "",
                displayOrder: Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : null,
                isKeyCustomized: true,
              };
            })
          );
        } else {
          setFormulas([]);
        }
      }
    } catch (err: any) {
      console.error("Error loading sample configuration:", err);
      setErrorMessage(err.message || "Failed to load configuration from server");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfiguration();
  }, [sampleId]);

  // ------------------ INPUT FIELDS LOGIC ------------------

  const handleInputCountChange = (newCount: number) => {
    const target = Math.max(1, Math.min(50, newCount));
    setInputCount(target);

    setParameters((prev) => {
      if (target > prev.length) {
        const additions: ParameterRow[] = [];
        // Inherit subCategory from last parameter if any
        const lastSubCategory = prev.length > 0 ? (prev[prev.length - 1].subCategory || "") : "";
        const maxOrder = [...prev.map((p) => Number(p.displayOrder) || 0), ...formulas.map((f) => Number(f.displayOrder) || 0)].reduce((m, n) => Math.max(m, n), 0);
        for (let i = prev.length; i < target; i++) {
          const defaultName = i === 0 ? "Result" : `Parameter ${i + 1}`;
          additions.push({
            name: defaultName,
            key: toCamelCaseKey(defaultName, i, "param"),
            unit: "-",
            referenceRange: "-",
            referenceRanges: ["-"],
            subCategory: lastSubCategory,
            displayOrder: maxOrder + 1 + (i - prev.length),
            isKeyCustomized: false,
          });
        }
        return [...prev, ...additions];
      } else if (target < prev.length) {
        return prev.slice(0, target);
      }
      return prev;
    });
  };

  const handleAddInputRow = () => {
    handleInputCountChange(parameters.length + 1);
  };

  const handleAddSubCategory = () => {
    const name = window.prompt("Enter Sub-Category Heading (e.g. Microscopic Examination, Chemical Examination, A1):");
    if (!name || !name.trim()) return;
    const subCat = name.trim();
    const nextIdx = parameters.length;
    const defaultName = `Parameter ${nextIdx + 1}`;
    setParameters((prev) => {
      const maxOrder = [...prev.map((p) => Number(p.displayOrder) || 0), ...formulas.map((f) => Number(f.displayOrder) || 0)].reduce((m, n) => Math.max(m, n), 0);
      return [
        ...prev,
        {
          name: defaultName,
          key: toCamelCaseKey(defaultName, nextIdx, "param"),
          unit: "-",
          referenceRange: "-",
          referenceRanges: ["-"],
          subCategory: subCat,
          displayOrder: maxOrder + 1,
          isKeyCustomized: false,
        },
      ];
    });
    setInputCount((prev) => prev + 1);
  };

  const handleInputDisplayOrderChange = (index: number, rawVal: string) => {
    const trimmed = rawVal.trim();
    const parsed = trimmed === "" ? null : Math.max(1, parseInt(trimmed, 10) || 1);
    setParameters((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], displayOrder: parsed };
      return updated;
    });
  };

  const handleInputSubCategoryChange = (index: number, newSubCategory: string) => {
    setParameters((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], subCategory: newSubCategory };
      return updated;
    });
  };

  const handleRemoveInputRow = (index: number) => {
    if (parameters.length <= 1) return;
    const updated = parameters.filter((_, i) => i !== index);
    setParameters(updated);
    setInputCount(updated.length);
  };

  const handleInputNameChange = (index: number, newName: string) => {
    setParameters((prev) => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        name: newName,
        key: toCamelCaseKey(newName, index, "param"),
      };
      return updated;
    });
  };

  const handleInputKeyChange = (index: number, newKey: string) => {
    const sanitized = newKey.replace(/[^a-zA-Z0-9_]/g, "");
    setParameters((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], key: sanitized };
      return updated;
    });
  };

  const handleInputUnitChange = (index: number, newUnit: string) => {
    setParameters((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], unit: newUnit };
      return updated;
    });
  };

  const handleInputReferenceRangeChange = (paramIndex: number, rangeIndex: number, newRange: string) => {
    setParameters((prev) => {
      const updated = [...prev];
      const param = { ...updated[paramIndex] };
      const currentRanges = Array.isArray(param.referenceRanges) && param.referenceRanges.length > 0
        ? [...param.referenceRanges]
        : (param.referenceRange ? param.referenceRange.split("\n") : ["-"]);
      currentRanges[rangeIndex] = newRange;
      param.referenceRanges = currentRanges;
      param.referenceRange = currentRanges.join("\n");
      updated[paramIndex] = param;
      return updated;
    });
  };

  const handleAddReferenceRangeInput = (paramIndex: number) => {
    setParameters((prev) => {
      const updated = [...prev];
      const param = { ...updated[paramIndex] };
      const currentRanges = Array.isArray(param.referenceRanges) && param.referenceRanges.length > 0
        ? [...param.referenceRanges]
        : (param.referenceRange ? param.referenceRange.split("\n") : ["-"]);
      currentRanges.push("");
      param.referenceRanges = currentRanges;
      param.referenceRange = currentRanges.join("\n");
      updated[paramIndex] = param;
      return updated;
    });
  };

  const handleRemoveReferenceRangeInput = (paramIndex: number, rangeIndex: number) => {
    setParameters((prev) => {
      const updated = [...prev];
      const param = { ...updated[paramIndex] };
      const currentRanges = Array.isArray(param.referenceRanges) && param.referenceRanges.length > 0
        ? [...param.referenceRanges]
        : (param.referenceRange ? param.referenceRange.split("\n") : ["-"]);
      if (currentRanges.length <= 1) return prev;
      currentRanges.splice(rangeIndex, 1);
      param.referenceRanges = currentRanges;
      param.referenceRange = currentRanges.join("\n");
      updated[paramIndex] = param;
      return updated;
    });
  };

  // ------------------ FORMULAS LOGIC ------------------

  const handleAddFormulaRow = () => {
    const nextIdx = formulas.length;
    const defaultName = nextIdx === 0 ? "Calculated Output" : `Calculated Output ${nextIdx + 1}`;
    const maxOrder = [...parameters.map((p) => Number(p.displayOrder) || 0), ...formulas.map((f) => Number(f.displayOrder) || 0)].reduce((m, n) => Math.max(m, n), 0);
    const newFormula: FormulaRow = {
      outputName: defaultName,
      outputKey: toCamelCaseKey(defaultName, nextIdx, "calc"),
      unit: "-",
      referenceRange: "-",
      referenceRanges: ["-"],
      expression: "",
      displayOrder: maxOrder + 1,
      isKeyCustomized: false,
    };
    setFormulas([...formulas, newFormula]);
    setFocusedFormulaIndex(nextIdx);
  };

  const handleFormulaDisplayOrderChange = (index: number, rawVal: string) => {
    const trimmed = rawVal.trim();
    const parsed = trimmed === "" ? null : Math.max(1, parseInt(trimmed, 10) || 1);
    setFormulas((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], displayOrder: parsed };
      return updated;
    });
  };

  const handleRemoveFormulaRow = (index: number) => {
    const updated = formulas.filter((_, i) => i !== index);
    setFormulas(updated);
    if (focusedFormulaIndex >= updated.length) {
      setFocusedFormulaIndex(Math.max(0, updated.length - 1));
    }
  };

  const handleFormulaNameChange = (index: number, newName: string) => {
    setFormulas((prev) => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        outputName: newName,
        outputKey: toCamelCaseKey(newName, index, "calc"),
      };
      return updated;
    });
  };

  const handleFormulaKeyChange = (index: number, newKey: string) => {
    const sanitized = newKey.replace(/[^a-zA-Z0-9_]/g, "");
    setFormulas((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], outputKey: sanitized };
      return updated;
    });
  };

  const handleFormulaUnitChange = (index: number, newUnit: string) => {
    setFormulas((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], unit: newUnit };
      return updated;
    });
  };

  const handleFormulaReferenceRangeChange = (formulaIndex: number, rangeIndex: number, newRange: string) => {
    setFormulas((prev) => {
      const updated = [...prev];
      const formula = { ...updated[formulaIndex] };
      const currentRanges = Array.isArray(formula.referenceRanges) && formula.referenceRanges.length > 0
        ? [...formula.referenceRanges]
        : (formula.referenceRange ? formula.referenceRange.split("\n") : ["-"]);
      currentRanges[rangeIndex] = newRange;
      formula.referenceRanges = currentRanges;
      formula.referenceRange = currentRanges.join("\n");
      updated[formulaIndex] = formula;
      return updated;
    });
  };

  const handleAddFormulaReferenceRangeInput = (formulaIndex: number) => {
    setFormulas((prev) => {
      const updated = [...prev];
      const formula = { ...updated[formulaIndex] };
      const currentRanges = Array.isArray(formula.referenceRanges) && formula.referenceRanges.length > 0
        ? [...formula.referenceRanges]
        : (formula.referenceRange ? formula.referenceRange.split("\n") : ["-"]);
      currentRanges.push("");
      formula.referenceRanges = currentRanges;
      formula.referenceRange = currentRanges.join("\n");
      updated[formulaIndex] = formula;
      return updated;
    });
  };

  const handleRemoveFormulaReferenceRangeInput = (formulaIndex: number, rangeIndex: number) => {
    setFormulas((prev) => {
      const updated = [...prev];
      const formula = { ...updated[formulaIndex] };
      const currentRanges = Array.isArray(formula.referenceRanges) && formula.referenceRanges.length > 0
        ? [...formula.referenceRanges]
        : (formula.referenceRange ? formula.referenceRange.split("\n") : ["-"]);
      if (currentRanges.length <= 1) return prev;
      currentRanges.splice(rangeIndex, 1);
      formula.referenceRanges = currentRanges;
      formula.referenceRange = currentRanges.join("\n");
      updated[formulaIndex] = formula;
      return updated;
    });
  };

  const handleFormulaExpressionChange = (index: number, newExp: string) => {
    setFormulas((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], expression: newExp };
      return updated;
    });
  };

  // Insert variable or operator into the active formula expression
  const insertTextIntoFormula = (text: string) => {
    if (formulas.length === 0) {
      handleAddFormulaRow();
    }
    const targetIndex = Math.min(focusedFormulaIndex, Math.max(0, formulas.length - 1));

    setFormulas((prev) => {
      if (prev.length === 0) return prev;
      const updated = [...prev];
      const cur = updated[targetIndex];
      const exp = cur.expression || "";
      const needsSpace = exp.length > 0 && !exp.endsWith(" ") && !text.startsWith(" ");
      updated[targetIndex] = {
        ...cur,
        expression: exp + (needsSpace ? " " : "") + text,
      };
      return updated;
    });
  };

  // ------------------ UNIFIED SAVE (INPUTS + FORMULAS) ------------------

  const handleSaveAll = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    // 1. Validate Input Fields
    for (let i = 0; i < parameters.length; i++) {
      if (!parameters[i].name || !parameters[i].name.trim()) {
        setErrorMessage(`Input Fields Row #${i + 1}: Field Name cannot be empty.`);
        return;
      }
      if (!parameters[i].key || !parameters[i].key.trim()) {
        setErrorMessage(`Input Fields Row #${i + 1}: Variable Key cannot be empty.`);
        return;
      }
    }

    const inputNamesSet = new Set<string>();
    for (const p of parameters) {
      const lower = p.name.trim().toLowerCase();
      if (inputNamesSet.has(lower)) {
        setErrorMessage(`Duplicate input field name: "${p.name}". Field names must be unique.`);
        return;
      }
      inputNamesSet.add(lower);
    }

    const inputKeysSet = new Set<string>();
    for (const p of parameters) {
      const lower = p.key.trim().toLowerCase();
      if (inputKeysSet.has(lower)) {
        setErrorMessage(`Duplicate input variable key: "${p.key}". Keys must be unique.`);
        return;
      }
      inputKeysSet.add(lower);
    }

    // 2. Validate Formulas (if any configured)
    const formulaKeysSet = new Set<string>();
    for (let i = 0; i < formulas.length; i++) {
      const f = formulas[i];
      if (!f.outputName || !f.outputName.trim()) {
        setErrorMessage(`Formula #${i + 1}: Output Name is required.`);
        return;
      }
      if (!f.outputKey || !f.outputKey.trim()) {
        setErrorMessage(`Formula #${i + 1}: Output Key is required.`);
        return;
      }
      if (!f.expression || !f.expression.trim()) {
        setErrorMessage(`Formula #${i + 1} (${f.outputKey}): Expression cannot be empty.`);
        return;
      }

      const lowerKey = f.outputKey.trim().toLowerCase();
      if (formulaKeysSet.has(lowerKey)) {
        setErrorMessage(`Duplicate formula output key: "${f.outputKey}". Output keys must be unique.`);
        return;
      }
      formulaKeysSet.add(lowerKey);
    }

    setSaving(true);
    try {
      const token = localStorage.getItem("adminToken");

      // Save Input Fields
      const resInputs = await fetch(getApiUrl(`/api/sample-inputs/${sampleId}`), {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          inputCount: parameters.length,
          reportNote: reportNote
            .split(/\r\n|\r|\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .join("\n"),
          parameters: parameters.map((p, idx) => {
            const rawRanges = Array.isArray(p.referenceRanges) && p.referenceRanges.length > 0
              ? p.referenceRanges.map((r) => r.trim()).filter(Boolean)
              : (p.referenceRange || "").split("\n").map((r) => r.trim()).filter(Boolean);
            const finalRanges = rawRanges.length > 0 ? rawRanges : ["-"];
            const orderVal = Number(p.displayOrder);
            return {
              key: p.key.trim(),
              name: p.name.trim(),
              unit: p.unit.trim() || "-",
              referenceRange: finalRanges.join("\n"),
              referenceRanges: finalRanges,
              subCategory: (p.subCategory || "").trim(),
              displayOrder: Number.isFinite(orderVal) && orderVal > 0 ? orderVal : idx + 1,
            };
          }),
        }),
      });

      const dataInputs = await resInputs.json();
      if (!resInputs.ok || !dataInputs.success) {
        throw new Error(dataInputs.message || "Failed to save input fields");
      }

      // Save Formulas
      const resFormulas = await fetch(getApiUrl(`/api/sample-calculations/${sampleId}`), {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          calculationType: formulas.length > 0 ? "CUSTOM" : "DIRECT",
          formulas: formulas.map((f) => {
            const rawRanges = Array.isArray(f.referenceRanges) && f.referenceRanges.length > 0
              ? f.referenceRanges.map((r) => r.trim()).filter(Boolean)
              : (f.referenceRange || "").split("\n").map((r) => r.trim()).filter(Boolean);
            const finalRanges = rawRanges.length > 0 ? rawRanges : ["-"];
            const orderVal = Number(f.displayOrder);
            return {
              outputName: f.outputName.trim(),
              outputKey: f.outputKey.trim(),
              unit: f.unit.trim() || "-",
              referenceRange: finalRanges.join("\n"),
              referenceRanges: finalRanges,
              expression: f.expression.trim(),
              displayOrder: Number.isFinite(orderVal) && orderVal > 0 ? orderVal : null,
            };
          }),
        }),
      });

      const dataFormulas = await resFormulas.json();
      if (!resFormulas.ok || !dataFormulas.success) {
        throw new Error(dataFormulas.message || "Failed to save formulas");
      }

      setSuccessMessage("Input fields and formulas configuration saved successfully!");
      if (dataFormulas.executionOrder) {
        setExecutionOrder(dataFormulas.executionOrder);
      }
      setTimeout(() => setSuccessMessage(null), 4500);
    } catch (err: any) {
      console.error("Save error:", err);
      setErrorMessage(err.message || "Network error while saving configuration");
    } finally {
      setSaving(false);
    }
  };

  // Run live simulation test
  const handleRunSimulation = async () => {
    if (!sampleId || formulas.length === 0) return;
    setIsSimulating(true);
    setSimulationError(null);
    setSimulationOutputs(null);
    setSimulationDependencies({});
    setSimulationAllDependencies({});

    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(getApiUrl(`/api/sample-calculations/${sampleId}/simulate`), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          formulas: formulas.map((f) => {
            const rawRanges = Array.isArray(f.referenceRanges) && f.referenceRanges.length > 0
              ? f.referenceRanges.map((r) => r.trim()).filter(Boolean)
              : (f.referenceRange || "").split("\n").map((r) => r.trim()).filter(Boolean);
            const finalRanges = rawRanges.length > 0 ? rawRanges : ["-"];
            return {
              outputName: f.outputName.trim(),
              outputKey: f.outputKey.trim(),
              unit: f.unit.trim() || "-",
              referenceRange: finalRanges.join("\n"),
              referenceRanges: finalRanges,
              expression: f.expression.trim(),
              displayOrder: f.displayOrder && f.displayOrder > 0 ? Number(f.displayOrder) : null,
            };
          }),
          values: testValues,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Simulation failed");
      }

      setSimulationOutputs(data.outputs || {});
      if (data.executionOrder) {
        setExecutionOrder(data.executionOrder);
      }
      if (data.dependencies) {
        setSimulationDependencies(data.dependencies);
      }
      if (data.allDependencies) {
        setSimulationAllDependencies(data.allDependencies);
      }
    } catch (err: any) {
      console.error("Simulation error:", err);
      setSimulationError(err.message || "Calculation error during simulation");
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">

      {/* Top Header & Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 rounded-2xl shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/registration/samples"
            className="p-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors flex items-center justify-center cursor-pointer"
            title="Back to Samples Catalog"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="text-[11px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">
              Manage Input Fields &amp; Formulas
            </div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5">
              {loading ? "Loading Test Details..." : sampleName}
            </h1>
          </div>
        </div>

        {/* Global Save & Reload Buttons */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={loadConfiguration}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold rounded-xl text-xs transition-colors cursor-pointer disabled:opacity-50"
            title="Reload from server"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            <span>Reload</span>
          </button>
          <Link
            href="/admin/registration/samples"
            className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition-colors"
          >
            Close
          </Link>
          <button
            onClick={handleSaveAll}
            disabled={saving || loading}
            className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-black rounded-xl text-xs transition-all active:scale-95 shadow-md shadow-blue-600/20 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Save Configuration</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
      {errorMessage && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 rounded-2xl flex items-center gap-3 text-xs font-bold animate-in slide-in-from-top-2 duration-200">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}
      {successMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 rounded-2xl flex items-center gap-3 text-xs font-bold animate-in slide-in-from-top-2 duration-200">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Test Meta Header Card (Sample ID omitted as requested) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-xl">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Selected Laboratory Test
              </div>
              <div className="text-base font-black text-slate-900 dark:text-white">
                {sampleName}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {organ !== "-" && (
              <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300">
                <span className="text-slate-400 font-semibold text-[10px] uppercase mr-1">Organ:</span>
                {organ}
              </div>
            )}
            {category !== "-" && (
              <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300">
                <span className="text-slate-400 font-semibold text-[10px] uppercase mr-1">Category:</span>
                {category}
              </div>
            )}
            <div className="px-3 py-1.5 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-900 text-xs font-bold text-blue-700 dark:text-blue-300">
              {parameters.length} Input Field{parameters.length > 1 ? "s" : ""}
            </div>
            <div className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl border border-indigo-200 dark:border-indigo-900 text-xs font-bold text-indigo-700 dark:text-indigo-300">
              {formulas.length} Formula{formulas.length > 1 ? "s" : ""}
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Loading Test Inputs &amp; Formulas...
          </p>
        </div>
      ) : (
        <div className="space-y-6">

          {/* ========================================================================= */}
          {/* SECTION 1: DYNAMIC INPUT FIELDS CONFIGURATION                            */}
          {/* ========================================================================= */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">

            {/* Section 1 Header */}
            <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                  1. Dynamic Input Fields
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                  Set how many input fields the technician enters for this test (default is 1).
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  Number of Input Fields:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleInputCountChange(inputCount - 1)}
                    disabled={inputCount <= 1}
                    className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-black text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer flex items-center justify-center text-sm shadow-2xs"
                    title="Decrease field count"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={inputCount}
                    onChange={(e) => handleInputCountChange(parseInt(e.target.value) || 1)}
                    className="w-16 text-center py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleInputCountChange(inputCount + 1)}
                    disabled={inputCount >= 50}
                    className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-black text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer flex items-center justify-center text-sm shadow-2xs"
                    title="Increase field count"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Inputs Table */}
            <datalist id="subCategoriesList">
              {Array.from(new Set(parameters.map((p) => (p.subCategory || "").trim()).filter(Boolean))).map((cat, i) => (
                <option key={i} value={cat} />
              ))}
            </datalist>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[850px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-12 text-center">
                      S.No
                    </th>
                    <th className="py-3 px-3 text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest w-24 text-center">
                      Report S.No
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-48">
                      Sub-Category Heading
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Input Field Name *
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-52">
                      Variable Key *
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-32">
                      Unit
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-72">
                      Reference Range
                    </th>
                    <th className="py-3 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest text-center w-16">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {parameters.map((param, index) => (
                    <tr key={index} className="hover:bg-blue-50/30 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4 text-xs font-black text-slate-500 dark:text-slate-400 text-center">
                        {index + 1}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <input
                          type="number"
                          min={1}
                          value={param.displayOrder ?? ""}
                          onChange={(e) => handleInputDisplayOrderChange(index, e.target.value)}
                          placeholder={`${index + 1}`}
                          title="Report print serial number (lower numbers print first)"
                          className="w-16 mx-auto text-center px-2 py-1.5 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-black text-indigo-700 dark:text-indigo-300 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <input
                          type="text"
                          list="subCategoriesList"
                          value={param.subCategory || ""}
                          onChange={(e) => handleInputSubCategoryChange(index, e.target.value)}
                          placeholder="e.g. Microscopic (or blank)"
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400"
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <input
                          type="text"
                          value={param.name}
                          onChange={(e) => handleInputNameChange(index, e.target.value)}
                          placeholder={index === 0 ? "Result" : `e.g. Creatinine, Urea`}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400"
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <input
                          type="text"
                          value={param.key}
                          onChange={(e) => handleInputKeyChange(index, e.target.value)}
                          placeholder="e.g. creatinine"
                          className="w-full font-mono px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400"
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <input
                          type="text"
                          value={param.unit}
                          onChange={(e) => handleInputUnitChange(index, e.target.value)}
                          placeholder="e.g. mg/dL, U/L, -"
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400"
                        />
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        {(() => {
                          const ranges = Array.isArray(param.referenceRanges) && param.referenceRanges.length > 0
                            ? param.referenceRanges
                            : (param.referenceRange ? param.referenceRange.split("\n") : ["-"]);

                          return (
                            <div className="space-y-1.5">
                              {ranges.map((rangeVal, rIdx) => (
                                <div key={rIdx} className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={rangeVal === "-" && ranges.length > 1 ? "" : rangeVal}
                                    onChange={(e) => handleInputReferenceRangeChange(index, rIdx, e.target.value)}
                                    placeholder={rIdx === 0 ? "e.g. Adult: 70 - 110, < 200, -" : "e.g. Child: 60 - 100"}
                                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400"
                                  />
                                  {ranges.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveReferenceRangeInput(index, rIdx)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer shrink-0"
                                      title="Remove this reference range line"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => handleAddReferenceRangeInput(index)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50/70 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 rounded-lg transition-colors cursor-pointer border border-blue-200/60 dark:border-blue-800/60"
                              >
                                <Plus className="w-3 h-3" />
                                Add Range Line
                              </button>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveInputRow(index)}
                          disabled={parameters.length <= 1}
                          className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors cursor-pointer disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                          title={parameters.length <= 1 ? "At least 1 input field is required" : "Remove this field"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Section 1 Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddInputRow}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400 font-bold rounded-xl text-xs transition-all shadow-2xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Input Field
                </button>
                <button
                  type="button"
                  onClick={handleAddSubCategory}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 hover:border-indigo-300 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-bold rounded-xl text-xs transition-all shadow-2xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  + Add Sub-Category (e.g. Microscopic)
                </button>
              </div>

              <span className="text-xs text-slate-500 font-bold">
                {parameters.length} input parameter{parameters.length > 1 ? "s" : ""} configured
              </span>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* SECTION 2: FORMULAS CONFIGURATION                                         */}
          {/* ========================================================================= */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden space-y-0">

            {/* Section 2 Header */}
            <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-blue-600" />
                  2. Formulas &amp; Calculated Outputs
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                  Define formulas to calculate outputs from inputs or other formula outputs (e.g. VLDL = triglycerides / 5).
                </p>
              </div>

              <button
                type="button"
                onClick={handleAddFormulaRow}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-blue-600/20 active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Formula
              </button>
            </div>

            {/* Live Available Input Variables Pills (Synced automatically with Section 1) */}
            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/20 border-b border-slate-100 dark:border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Available Variables from Section 1 (Click to Insert):
                </span>
                <span className="text-[10px] text-slate-400 font-semibold">
                  Click any pill to append into the active formula expression
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {parameters.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => insertTextIntoFormula(p.key)}
                    className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors shadow-2xs cursor-pointer flex items-center gap-1"
                    title={`Click to insert '${p.key}'`}
                  >
                    <span>+</span>
                    <span>{p.key}</span>
                    <span className="text-[10px] text-slate-400">({p.name})</span>
                  </button>
                ))}
              </div>

              {/* Quick Math Operators Bar */}
              <div className="pt-2 flex flex-wrap items-center gap-1 border-t border-slate-200/50 dark:border-slate-800/50">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
                  Math:
                </span>
                {["+", "-", "*", "/", "(", ")", "^", "%", "round(", "sqrt(", "abs(", "min(", "max("].map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => insertTextIntoFormula(op)}
                    className="px-2 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono font-bold rounded-md text-[11px] transition-colors cursor-pointer"
                  >
                    {op}
                  </button>
                ))}
              </div>
            </div>

            {/* Formulas Table */}
            {formulas.length === 0 ? (
              <div className="py-12 px-4 flex flex-col items-center justify-center text-center">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-2">
                  <Calculator className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  No Formulas Configured (Optional)
                </h4>
                <p className="text-xs text-slate-500 max-w-sm mt-0.5 mb-3 font-medium">
                  If this test requires calculated parameters (e.g. VLDL, LDL, Ratios), click below to add a formula.
                </p>
                <button
                  type="button"
                  onClick={handleAddFormulaRow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/20 active:scale-95 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Formula
                </button>
              </div>
            ) : (
              <div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1050px]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-12 text-center">
                          #
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest w-24 text-center">
                          Report S.No
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-44">
                          Output Name *
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-40">
                          Output Key *
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-28">
                          Unit
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest w-64">
                          Reference Range
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest min-w-[220px]">
                          Formula Expression *
                        </th>
                        <th className="py-3 px-3 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest text-center w-16">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {formulas.map((formula, index) => {
                        const isFocused = focusedFormulaIndex === index;
                        return (
                          <tr
                            key={index}
                            onClick={() => setFocusedFormulaIndex(index)}
                            className={`transition-colors cursor-pointer ${isFocused
                              ? "bg-blue-50/40 dark:bg-blue-950/20"
                              : "hover:bg-slate-50/50 dark:hover:bg-slate-800/20"
                              }`}
                          >
                            <td className="py-3.5 px-3 text-xs font-black text-slate-500 dark:text-slate-400 text-center">
                              {index + 1}
                            </td>

                            <td className="py-3.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                min={1}
                                value={formula.displayOrder ?? ""}
                                onChange={(e) => handleFormulaDisplayOrderChange(index, e.target.value)}
                                placeholder="Auto"
                                title="Report print serial number (lower numbers print first; leave blank to print after numbered fields)"
                                className="w-16 mx-auto text-center px-2 py-1.5 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-black text-indigo-700 dark:text-indigo-300 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                              />
                            </td>

                            <td className="py-3.5 px-3">
                              <input
                                type="text"
                                value={formula.outputName}
                                onChange={(e) => handleFormulaNameChange(index, e.target.value)}
                                placeholder="e.g. VLDL, LDL, Ratio"
                                className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                              />
                            </td>

                            <td className="py-3.5 px-3">
                              <input
                                type="text"
                                value={formula.outputKey}
                                onChange={(e) => handleFormulaKeyChange(index, e.target.value)}
                                placeholder="e.g. vldl, ldl"
                                className="w-full font-mono px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                              />
                            </td>

                            <td className="py-3.5 px-3 align-top">
                              <input
                                type="text"
                                value={formula.unit}
                                onChange={(e) => handleFormulaUnitChange(index, e.target.value)}
                                placeholder="e.g. mg/dL, -"
                                className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                              />
                            </td>

                            <td className="py-3.5 px-3 align-top" onClick={(e) => e.stopPropagation()}>
                              {(() => {
                                const ranges = Array.isArray(formula.referenceRanges) && formula.referenceRanges.length > 0
                                  ? formula.referenceRanges
                                  : (formula.referenceRange ? formula.referenceRange.split("\n") : ["-"]);

                                return (
                                  <div className="space-y-1.5">
                                    {ranges.map((rangeVal, rIdx) => (
                                      <div key={rIdx} className="flex items-center gap-1.5">
                                        <input
                                          type="text"
                                          value={rangeVal === "-" && ranges.length > 1 ? "" : rangeVal}
                                          onChange={(e) => handleFormulaReferenceRangeChange(index, rIdx, e.target.value)}
                                          placeholder={rIdx === 0 ? "e.g. < 30, 0 - 100, -" : "e.g. Female: 10 - 50"}
                                          className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all placeholder:text-slate-400"
                                        />
                                        {ranges.length > 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveFormulaReferenceRangeInput(index, rIdx)}
                                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer shrink-0"
                                            title="Remove this reference range line"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => handleAddFormulaReferenceRangeInput(index)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50/70 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 rounded-lg transition-colors cursor-pointer border border-blue-200/60 dark:border-blue-800/60"
                                    >
                                      <Plus className="w-3 h-3" />
                                      Add Range Line
                                    </button>
                                  </div>
                                );
                              })()}
                            </td>

                            <td className="py-3.5 px-3 align-top">
                              <input
                                type="text"
                                value={formula.expression}
                                onFocus={() => setFocusedFormulaIndex(index)}
                                onChange={(e) => handleFormulaExpressionChange(index, e.target.value)}
                                placeholder="e.g. triglycerides / 5 or totalCholesterol - hdl - vldl"
                                className="w-full font-mono px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-blue-700 dark:text-blue-300 outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                              />
                            </td>

                            <td className="py-3.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveFormulaRow(index);
                                }}
                                className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors cursor-pointer"
                                title="Remove this formula"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="p-4 sm:p-5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleAddFormulaRow}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 hover:border-blue-300 text-blue-600 dark:text-blue-400 font-bold rounded-xl text-xs transition-all shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add Another Formula
                  </button>

                  <span className="text-xs text-slate-500 font-bold">
                    {formulas.length} formula{formulas.length > 1 ? "s" : ""} configured
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Report Print Sequence Preview */}
          {(parameters.length > 1 || formulas.length > 0) && (() => {
            const previewItems = [
              ...parameters.map((p, idx) => ({
                kind: "Input" as const,
                label: (p.name || p.key || `Input ${idx + 1}`).trim(),
                order: p.displayOrder && p.displayOrder > 0 ? Number(p.displayOrder) : null,
                fallbackIdx: idx,
              })),
              ...formulas.map((f, idx) => ({
                kind: "Calc" as const,
                label: (f.outputName || f.outputKey || `Calc ${idx + 1}`).trim(),
                order: f.displayOrder && f.displayOrder > 0 ? Number(f.displayOrder) : null,
                fallbackIdx: 10000 + idx,
              })),
            ].sort((a, b) => {
              if (a.order !== null && b.order !== null) {
                if (a.order !== b.order) return a.order - b.order;
              } else if (a.order !== null) {
                return -1;
              } else if (b.order !== null) {
                return 1;
              }
              return a.fallbackIdx - b.fallbackIdx;
            });

            const orderCounts: Record<number, number> = {};
            previewItems.forEach((item) => {
              if (item.order !== null) {
                orderCounts[item.order] = (orderCounts[item.order] || 0) + 1;
              }
            });
            const duplicateOrders = Object.entries(orderCounts)
              .filter(([, count]) => count > 1)
              .map(([num]) => Number(num));

            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Report Print Sequence Preview
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      (Pathology report rows print in this exact top-to-bottom order)
                    </span>
                  </div>
                  {duplicateOrders.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      Duplicate Report S.No ({duplicateOrders.join(", ")}) — ties preserve default order
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {previewItems.map((item, idx) => (
                    <div
                      key={`${item.kind}-${idx}`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border ${item.kind === "Calc"
                        ? "bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200"
                        : "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        }`}
                    >
                      <span className="px-1.5 py-0.5 rounded-md bg-white/90 dark:bg-slate-900 text-[10px] font-black text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                        {item.order !== null ? `#${item.order}` : "Auto"}
                      </span>
                      <span>{item.label}</span>
                      <span className="text-[10px] font-extrabold uppercase opacity-65">
                        {item.kind}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Section 3: Live Simulator (if formulas exist) */}
          {formulas.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 rounded-xl">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      Live Formula Dependency &amp; Calculation Simulator
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                      Verify formulas and check multi-level dependencies with sample input values
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRunSimulation}
                  disabled={isSimulating}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs transition-all shadow-md shadow-indigo-600/20 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  {isSimulating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  Run Test Calculation
                </button>
              </div>

              {/* Sample Inputs Grid */}
              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Provide Sample Test Input Values:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {parameters.map((p) => (
                    <div key={p.key} className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block truncate">
                        {p.name} <span className="font-mono text-blue-600 text-[10px]">({p.key})</span>:
                      </label>
                      <input
                        type="number"
                        placeholder="0"
                        value={testValues[p.key] || ""}
                        onChange={(e) =>
                          setTestValues((prev) => ({
                            ...prev,
                            [p.key]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-black outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {simulationError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">
                  {simulationError}
                </div>
              )}

              {simulationOutputs && (
                <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-xl space-y-4">
                  {/* Header & Kahn's Topological Order */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/60 dark:border-emerald-900/40 pb-3">
                    <span className="text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Simulation Results &amp; Dependency Resolution:
                    </span>
                    {executionOrder.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] uppercase font-black text-emerald-800 dark:text-emerald-300">
                          Execution Order:
                        </span>
                        {executionOrder.map((stepKey, idx) => (
                          <span
                            key={stepKey}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-800 text-[10px] font-mono font-black text-emerald-900 dark:text-emerald-200"
                          >
                            <span className="text-emerald-600 dark:text-emerald-400 font-sans">#{idx + 1}</span>
                            {stepKey}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Calculated Output Cards */}
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                      Calculated Output Values:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {Object.entries(simulationOutputs).map(([key, data]: [string, any]) => (
                        <div
                          key={key}
                          className="p-3 bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 rounded-xl flex items-center justify-between shadow-2xs"
                        >
                          <div>
                            <div className="text-[11px] font-bold text-slate-500">
                              {data.name} <span className="font-mono text-[10px]">({key})</span>
                            </div>
                            <div className="text-base font-black text-slate-900 dark:text-white font-mono">
                              {data.value !== null ? data.value : "Error"}
                              <span className="text-xs font-semibold text-slate-500 ml-1">
                                {data.unit}
                              </span>
                            </div>
                            {data.referenceRange && data.referenceRange !== "-" && (
                              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-1 whitespace-pre-line">
                                Ref: {data.referenceRange}
                              </div>
                            )}
                          </div>
                          {data.error && (
                            <span className="text-[10px] text-rose-600 font-bold bg-rose-50 px-2 py-0.5 rounded">
                              {data.error}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Formula Dependencies & Expressions Detailed Breakdown */}
                  <div className="p-3 bg-white/70 dark:bg-slate-900/60 border border-emerald-200/60 dark:border-emerald-900/40 rounded-xl space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                      Formula Expressions &amp; Dependency Graph:
                    </span>
                    <div className="space-y-1.5 divide-y divide-emerald-100 dark:divide-slate-800">
                      {formulas.map((f, idx) => {
                        const directDeps = simulationAllDependencies[f.outputKey] || [];
                        const formulaDeps = simulationDependencies[f.outputKey] || [];
                        const outVal = simulationOutputs[f.outputKey]?.value;
                        return (
                          <div key={idx} className="pt-1.5 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                {f.outputKey}
                              </span>
                              <span className="text-slate-400 font-mono">=</span>
                              <code className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                                {f.expression}
                              </code>
                            </div>

                            <div className="flex items-center gap-2 text-[11px]">
                              {formulaDeps.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                  Depends on formula: {formulaDeps.join(", ")}
                                </span>
                              )}
                              <span className="font-mono font-black text-emerald-700 dark:text-emerald-300">
                                Result: {outVal !== null && outVal !== undefined ? outVal : "—"} {f.unit}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                </div>
              )}
            </div>
          )}

          {/* Test Report Clinical Note / Interpretation */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-2">
            <ReportNotePointsEditor
              value={reportNote}
              onChange={setReportNote}
            />
          </div>

          {/* Unified Save Changes Action Bar at Bottom */}
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500 font-bold">
              All changes will be persisted to <span className="font-mono text-blue-600">sampleinputconfigs</span> and <span className="font-mono text-indigo-600">samplecalculations</span>.
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/admin/registration/samples"
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition-colors"
              >
                Cancel
              </Link>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || loading}
                className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-black rounded-xl text-xs transition-all active:scale-95 shadow-md shadow-blue-600/20 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Save All Changes</span>
              </button>
            </div>
          </div>

        </div>
      )}

    </div>
  );
}
