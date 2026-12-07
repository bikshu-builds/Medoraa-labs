import * as XLSX from "xlsx";

export interface DoctorRef {
    _id: string;
    doctorName: string;
    doctorCode?: string;
}

export interface SampleDoctorPricingRef {
    doctorId: string | { _id: string };
    labPrice?: string;
    patientPrice?: string;
}

export interface SampleRef {
    _id: string;
    slno: string;
    testName: string;
    labPrice: string;
    patientPrice: string;
    doctorPricing?: SampleDoctorPricingRef[];
}

export interface ProfileRef {
    _id: string;
    profileName: string;
    labPrice: string;
    patientPrice: string;
    doctorPricing?: SampleDoctorPricingRef[];
}

export interface ParsedDoctorCellInput {
    doctorId: string;
    doctorName: string;
    doctorCode?: string;
    labInput?: string; // undefined means no column present for lab
    patientInput?: string; // undefined means no column present for patient
    hasLabColumn: boolean;
    hasPatientColumn: boolean;
}

export interface ParsedSampleDoctorRow {
    sampleId: string;
    slno: string;
    testName: string;
    doctorCells: ParsedDoctorCellInput[];
}

export interface DoctorPricingParseResult {
    detectedDoctors: DoctorRef[];
    unmatchedDoctorHeaders: string[];
    unmatchedTestNames: string[];
    parsedRows: ParsedSampleDoctorRow[];
    totalRowsScanned: number;
}

export interface ProfilePricingParseResult {
    profileId: string;
    targetProfileName: string;
    excelProfileName: string;
    profileNameMismatch: boolean;
    detectedDoctors: DoctorRef[];
    unmatchedDoctorHeaders: string[];
    hasStdLabColumn: boolean;
    hasStdPatientColumn: boolean;
    stdLabInput?: string;
    stdPatientInput?: string;
    doctorCells: ParsedDoctorCellInput[];
}

export interface ComputedRateDiff {
    doctorId: string;
    doctorName: string;
    doctorCode?: string;
    prevLab: string;
    prevPatient: string;
    nextLab: string;
    nextPatient: string;
}

export interface ComputedSampleUpdate {
    sampleId: string;
    slno: string;
    testName: string;
    diffs: ComputedRateDiff[];
    ratesPayload: Array<{
        doctorId: string;
        labPrice: string;
        patientPrice: string;
    }>;
}

export interface ComputedProfileUpdate {
    prevStdLab: string;
    prevStdPatient: string;
    nextStdLab: string;
    nextStdPatient: string;
    stdChanged: boolean;
    diffs: ComputedRateDiff[];
    ratesPayload: Array<{
        doctorId: string;
        labPrice: string;
        patientPrice: string;
    }>;
    totalChangedCount: number;
}

const normToken = (s: unknown): string =>
    String(s ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

const normSpaces = (s: unknown): string =>
    String(s ?? "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

const stripDoctorPrefix = (s: string): string =>
    normSpaces(s).replace(/^dr\.?\s+/i, "").trim();

const STANDARD_COLUMN_TOKENS = new Set([
    "slno",
    "sno",
    "serial",
    "serialno",
    "testname",
    "test",
    "profilename",
    "profile",
    "includedtests",
    "tests",
    "labprice",
    "patientprice",
    "patientcost",
    "mrp",
    "organ",
    "category",
    "method",
    "container",
    "sampleused",
    "sampleusedfortest",
    "reporttime",
    "units",
    "unit",
    "referencerange",
    "refrange",
    "reportnote"
]);

const cleanPriceCell = (raw: unknown): string => {
    if (raw === null || raw === undefined) return "";
    let s = String(raw).trim();
    if (!s) return "";
    if (s === "-" || s === "—" || s === "–") return "-";
    // Strip currency prefix (₹, Rs, Rs.) and commas inside numbers
    s = s.replace(/^(?:₹|rs\.?)\s*/i, "").trim();
    if (/^[+-]?[\d,]+(?:\.\d+)?$/.test(s)) {
        s = s.replace(/,/g, "");
    }
    return s;
};

const matchDoctorFromHeader = (rawHeader: string, doctors: DoctorRef[]): DoctorRef | null => {
    const trimmed = rawHeader.trim();
    if (!trimmed) return null;

    // Strip any trailing sub-label for single-row headers (e.g. "Dr. A (DOC01) - Lab Price")
    const withoutRateSuffix = trimmed
        .replace(/[-–|/]\s*(lab\s*price|patient\s*price|patient\s*cost|lab|patient|mrp)\s*$/i, "")
        .replace(/\(\s*(lab\s*price|patient\s*price|patient\s*cost|lab|patient)\s*\)\s*$/i, "")
        .trim();

    // 1. Check code inside (...) or [...]
    const codeMatches = Array.from(withoutRateSuffix.matchAll(/[\(\[]([A-Za-z0-9_-]+)[\)\]]/g));
    for (const m of codeMatches) {
        const codeCandidate = normSpaces(m[1]);
        const byCode = doctors.find(
            (d) => d.doctorCode && normSpaces(d.doctorCode) === codeCandidate
        );
        if (byCode) return byCode;
    }

    // 2. Strip bracketed code and compare doctorName
    const nameCandidate = withoutRateSuffix.replace(/[\(\[][^\)\]]*[\)\]]/g, "").trim();
    const normFull = normSpaces(nameCandidate);
    const normNoDr = stripDoctorPrefix(nameCandidate);

    for (const doc of doctors) {
        const docFull = normSpaces(doc.doctorName);
        const docNoDr = stripDoctorPrefix(doc.doctorName);
        if (
            (normFull && docFull === normFull) ||
            (normNoDr && docNoDr && docNoDr === normNoDr)
        ) {
            return doc;
        }
    }

    // 3. Exact doctorCode match without brackets
    const wholeToken = normSpaces(withoutRateSuffix);
    const exactCode = doctors.find(
        (d) => d.doctorCode && normSpaces(d.doctorCode) === wholeToken
    );
    if (exactCode) return exactCode;

    return null;
};

type ColumnBinding = {
    colIdx: number;
    doctor: DoctorRef;
    kind: "labPrice" | "patientPrice" | "combined";
};

function extractWorkbookStructure(
    buffer: ArrayBuffer,
    primaryColumnTokens: string[],
    primaryHeaderLabel: string,
    doctors: DoctorRef[]
) {
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
        throw new Error("Excel file has no worksheets");
    }

    const ws = workbook.Sheets[firstSheetName];
    const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    if (!rows || rows.length === 0) {
        throw new Error("Excel worksheet is empty");
    }

    // Propagate horizontal merged headers in top 5 rows so every merged sub-column carries its doctor header
    const merges = ws["!merges"] || [];
    for (const merge of merges) {
        if (merge.s.r <= 4) {
            const masterVal = rows[merge.s.r]?.[merge.s.c];
            if (masterVal !== undefined && String(masterVal).trim() !== "") {
                for (let c = merge.s.c; c <= merge.e.c; c++) {
                    if (rows[merge.s.r]) {
                        rows[merge.s.r][c] = masterVal;
                    }
                }
            }
        }
    }

    let mainHeaderRowIdx = -1;
    let primaryColIdx = -1;
    let slnoColIdx = -1;
    let standardLabColIdx = -1;
    let standardPatientColIdx = -1;

    for (let r = 0; r < Math.min(rows.length, 6); r++) {
        const row = rows[r] || [];
        for (let c = 0; c < row.length; c++) {
            const tok = normToken(row[c]);
            if (primaryColumnTokens.includes(tok)) {
                mainHeaderRowIdx = r;
                primaryColIdx = c;
                break;
            }
        }
        if (mainHeaderRowIdx !== -1) break;
    }

    if (mainHeaderRowIdx === -1 || primaryColIdx === -1) {
        throw new Error(
            `Could not find a "${primaryHeaderLabel}" header column in the uploaded Excel sheet`
        );
    }

    const mainRow = rows[mainHeaderRowIdx] || [];
    const nextRow = rows[mainHeaderRowIdx + 1] || [];

    for (let c = 0; c < mainRow.length; c++) {
        const tok = normToken(mainRow[c]);
        if (tok === "slno" || tok === "sno" || tok === "serial" || tok === "serialno") {
            slnoColIdx = c;
            break;
        }
    }

    // Determine if nextRow is a sub-header row (contains Lab Price / Patient Price sub-columns)
    let hasSubHeader = false;
    if (mainHeaderRowIdx + 1 < rows.length) {
        for (let c = 0; c < nextRow.length; c++) {
            if (c === slnoColIdx || c === primaryColIdx) continue;
            const subTok = normToken(nextRow[c]);
            if (
                subTok === "labprice" ||
                subTok === "patientprice" ||
                subTok === "patientcost" ||
                subTok === "lab" ||
                subTok === "patient"
            ) {
                hasSubHeader = true;
                break;
            }
        }
    }

    const columnBindings: ColumnBinding[] = [];
    const unmatchedHeaderSet = new Set<string>();
    const detectedDoctorMap = new Map<string, DoctorRef>();

    const maxCols = Math.max(mainRow.length, nextRow.length);

    for (let c = 0; c < maxCols; c++) {
        if (c === slnoColIdx || c === primaryColIdx) continue;

        let topRaw = String(mainRow[c] ?? "").trim();
        const subRaw = hasSubHeader ? String(nextRow[c] ?? "").trim() : "";
        const topTok = normToken(topRaw);
        const subTok = normToken(subRaw);

        // If cell was unmerged manually in Excel, carry forward adjacent doctor header when sub-header is patient price
        if (
            hasSubHeader &&
            !topRaw &&
            (subTok.includes("patient") || subTok.includes("cost") || subTok.includes("mrp")) &&
            c > 0
        ) {
            topRaw = String(mainRow[c - 1] ?? "").trim();
        }

        if (!topRaw) continue;

        if (STANDARD_COLUMN_TOKENS.has(topTok) && (!hasSubHeader || !subTok || subTok === topTok)) {
            if (topTok === "labprice" && standardLabColIdx === -1) {
                standardLabColIdx = c;
            } else if (
                (topTok === "patientprice" || topTok === "patientcost" || topTok === "mrp") &&
                standardPatientColIdx === -1
            ) {
                standardPatientColIdx = c;
            }
            continue;
        }

        const matchedDoc = matchDoctorFromHeader(topRaw, doctors);
        if (!matchedDoc) {
            if (!STANDARD_COLUMN_TOKENS.has(topTok)) {
                unmatchedHeaderSet.add(topRaw);
            }
            continue;
        }

        detectedDoctorMap.set(String(matchedDoc._id), matchedDoc);

        let kind: "labPrice" | "patientPrice" | "combined" = "combined";
        if (hasSubHeader) {
            if (subTok.includes("lab")) {
                kind = "labPrice";
            } else if (
                subTok.includes("patient") ||
                subTok.includes("cost") ||
                subTok.includes("mrp")
            ) {
                kind = "patientPrice";
            } else {
                const prevSameDocLab = columnBindings.some(
                    (b) =>
                        b.colIdx === c - 1 &&
                        String(b.doctor._id) === String(matchedDoc._id) &&
                        b.kind === "labPrice"
                );
                kind = prevSameDocLab ? "patientPrice" : "labPrice";
            }
        } else {
            const lowerTop = topRaw.toLowerCase();
            if (/(?:lab\s*price|[-–|/(\[]\s*lab\b)/i.test(lowerTop)) {
                kind = "labPrice";
            } else if (
                /(?:patient\s*price|patient\s*cost|[-–|/(\[]\s*(?:patient|mrp)\b)/i.test(lowerTop)
            ) {
                kind = "patientPrice";
            } else {
                kind = "combined";
            }
        }

        columnBindings.push({ colIdx: c, doctor: matchedDoc, kind });
    }

    if (columnBindings.length === 0) {
        throw new Error(
            "No active doctor columns were matched in the uploaded Excel sheet. Please download the latest Excel sheet and keep the doctor column headers."
        );
    }

    return {
        rows,
        mainHeaderRowIdx,
        primaryColIdx,
        slnoColIdx,
        standardLabColIdx,
        standardPatientColIdx,
        hasSubHeader,
        dataStartRowIdx: mainHeaderRowIdx + (hasSubHeader ? 2 : 1),
        columnBindings,
        detectedDoctors: Array.from(detectedDoctorMap.values()),
        unmatchedDoctorHeaders: Array.from(unmatchedHeaderSet),
    };
}

function collectRowDoctorCells(
    row: unknown[],
    detectedDoctors: DoctorRef[],
    columnBindings: ColumnBinding[]
): ParsedDoctorCellInput[] {
    const perDocMap = new Map<string, ParsedDoctorCellInput>();
    for (const doc of detectedDoctors) {
        perDocMap.set(String(doc._id), {
            doctorId: doc._id,
            doctorName: doc.doctorName,
            doctorCode: doc.doctorCode,
            hasLabColumn: false,
            hasPatientColumn: false,
        });
    }

    for (const binding of columnBindings) {
        const entry = perDocMap.get(String(binding.doctor._id))!;
        const rawVal = row[binding.colIdx];

        if (binding.kind === "labPrice") {
            entry.hasLabColumn = true;
            entry.labInput = cleanPriceCell(rawVal);
        } else if (binding.kind === "patientPrice") {
            entry.hasPatientColumn = true;
            entry.patientInput = cleanPriceCell(rawVal);
        } else {
            const cleaned = cleanPriceCell(rawVal);
            if (cleaned.includes("/") || cleaned.includes("|")) {
                const parts = cleaned.split(/[\/|]/).map((p) => cleanPriceCell(p));
                entry.hasLabColumn = true;
                entry.hasPatientColumn = true;
                entry.labInput = parts[0] ?? "";
                entry.patientInput = parts[1] ?? "";
            } else {
                entry.hasPatientColumn = true;
                entry.patientInput = cleaned;
            }
        }
    }

    return Array.from(perDocMap.values());
}

function diffDoctorCells(
    doctorCells: ParsedDoctorCellInput[],
    existingList: SampleDoctorPricingRef[],
    clearBlankCells: boolean
): {
    diffs: ComputedRateDiff[];
    ratesPayload: Array<{ doctorId: string; labPrice: string; patientPrice: string }>;
} {
    const diffs: ComputedRateDiff[] = [];
    const ratesPayload: Array<{ doctorId: string; labPrice: string; patientPrice: string }> = [];

    for (const cell of doctorCells) {
        if (!cell.hasLabColumn && !cell.hasPatientColumn) continue;

        const existing = existingList.find((dp) => {
            const dpId =
                typeof dp.doctorId === "object" && dp.doctorId !== null
                    ? dp.doctorId._id
                    : dp.doctorId;
            return String(dpId) === String(cell.doctorId);
        });

        const prevLab = existing?.labPrice && existing.labPrice !== "" ? existing.labPrice : "-";
        const prevPatient =
            existing?.patientPrice && existing.patientPrice !== "" ? existing.patientPrice : "-";

        let nextLab = prevLab;
        if (cell.hasLabColumn) {
            if (cell.labInput !== undefined && cell.labInput !== "") {
                nextLab = cell.labInput;
            } else if (clearBlankCells) {
                nextLab = "-";
            }
        }

        let nextPatient = prevPatient;
        if (cell.hasPatientColumn) {
            if (cell.patientInput !== undefined && cell.patientInput !== "") {
                nextPatient = cell.patientInput;
            } else if (clearBlankCells) {
                nextPatient = "-";
            }
        }

        if (nextLab !== prevLab || nextPatient !== prevPatient) {
            diffs.push({
                doctorId: cell.doctorId,
                doctorName: cell.doctorName,
                doctorCode: cell.doctorCode,
                prevLab,
                prevPatient,
                nextLab,
                nextPatient,
            });
            ratesPayload.push({
                doctorId: cell.doctorId,
                labPrice: nextLab,
                patientPrice: nextPatient,
            });
        }
    }

    return { diffs, ratesPayload };
}

export function parseDoctorPricingWorkbook(
    buffer: ArrayBuffer,
    samples: SampleRef[],
    doctors: DoctorRef[]
): DoctorPricingParseResult {
    const structure = extractWorkbookStructure(
        buffer,
        ["testname", "test"],
        "Test Name",
        doctors
    );

    const samplesByName = new Map<string, SampleRef[]>();
    for (const s of samples) {
        const key = normSpaces(s.testName);
        if (!key) continue;
        const list = samplesByName.get(key) || [];
        list.push(s);
        samplesByName.set(key, list);
    }

    const unmatchedTestSet = new Set<string>();
    const parsedRowsMap = new Map<string, ParsedSampleDoctorRow>();
    let totalRowsScanned = 0;

    for (let r = structure.dataStartRowIdx; r < structure.rows.length; r++) {
        const row = structure.rows[r] || [];
        const rawTestName = String(row[structure.primaryColIdx] ?? "").trim();
        if (!rawTestName || rawTestName === "-") continue;

        totalRowsScanned += 1;
        const nameKey = normSpaces(rawTestName);
        const candidates = samplesByName.get(nameKey);

        if (!candidates || candidates.length === 0) {
            unmatchedTestSet.add(rawTestName);
            continue;
        }

        let matchedSample = candidates[0];
        if (candidates.length > 1 && structure.slnoColIdx !== -1) {
            const rawSlno = normSpaces(row[structure.slnoColIdx]);
            const bySlno = candidates.find((s) => normSpaces(s.slno) === rawSlno);
            if (bySlno) matchedSample = bySlno;
        }

        parsedRowsMap.set(String(matchedSample._id), {
            sampleId: matchedSample._id,
            slno: matchedSample.slno || "-",
            testName: matchedSample.testName,
            doctorCells: collectRowDoctorCells(
                row,
                structure.detectedDoctors,
                structure.columnBindings
            ),
        });
    }

    return {
        detectedDoctors: structure.detectedDoctors,
        unmatchedDoctorHeaders: structure.unmatchedDoctorHeaders,
        unmatchedTestNames: Array.from(unmatchedTestSet),
        parsedRows: Array.from(parsedRowsMap.values()),
        totalRowsScanned,
    };
}

export function computeDoctorPricingUpdates(
    parseResult: DoctorPricingParseResult,
    samples: SampleRef[],
    clearBlankCells: boolean
): {
    updates: ComputedSampleUpdate[];
    totalChangedRates: number;
} {
    const sampleMap = new Map(samples.map((s) => [String(s._id), s]));
    const updates: ComputedSampleUpdate[] = [];
    let totalChangedRates = 0;

    for (const parsedRow of parseResult.parsedRows) {
        const sample = sampleMap.get(String(parsedRow.sampleId));
        if (!sample) continue;

        const existingList = Array.isArray(sample.doctorPricing) ? sample.doctorPricing : [];
        const { diffs, ratesPayload } = diffDoctorCells(
            parsedRow.doctorCells,
            existingList,
            clearBlankCells
        );

        if (diffs.length > 0) {
            updates.push({
                sampleId: parsedRow.sampleId,
                slno: parsedRow.slno,
                testName: parsedRow.testName,
                diffs,
                ratesPayload,
            });
            totalChangedRates += diffs.length;
        }
    }

    return { updates, totalChangedRates };
}

export function parseProfileDoctorPricingWorkbook(
    buffer: ArrayBuffer,
    targetProfile: ProfileRef,
    doctors: DoctorRef[]
): ProfilePricingParseResult {
    const structure = extractWorkbookStructure(
        buffer,
        ["profilename", "profile"],
        "Profile Name",
        doctors
    );

    const dataRows: { rawName: string; row: unknown[] }[] = [];
    for (let r = structure.dataStartRowIdx; r < structure.rows.length; r++) {
        const row = structure.rows[r] || [];
        const rawName = String(row[structure.primaryColIdx] ?? "").trim();
        if (!rawName || rawName === "-") continue;
        dataRows.push({ rawName, row });
    }

    if (dataRows.length === 0) {
        throw new Error("No profile data row found in the uploaded Excel sheet");
    }

    const targetNorm = normSpaces(targetProfile.profileName);
    const exactEntry = dataRows.find((d) => normSpaces(d.rawName) === targetNorm);
    const chosenEntry = exactEntry || dataRows[0];
    const profileNameMismatch = normSpaces(chosenEntry.rawName) !== targetNorm;

    const hasStdLabColumn = structure.standardLabColIdx !== -1;
    const hasStdPatientColumn = structure.standardPatientColIdx !== -1;

    return {
        profileId: targetProfile._id,
        targetProfileName: targetProfile.profileName,
        excelProfileName: chosenEntry.rawName,
        profileNameMismatch,
        detectedDoctors: structure.detectedDoctors,
        unmatchedDoctorHeaders: structure.unmatchedDoctorHeaders,
        hasStdLabColumn,
        hasStdPatientColumn,
        stdLabInput: hasStdLabColumn
            ? cleanPriceCell(chosenEntry.row[structure.standardLabColIdx])
            : undefined,
        stdPatientInput: hasStdPatientColumn
            ? cleanPriceCell(chosenEntry.row[structure.standardPatientColIdx])
            : undefined,
        doctorCells: collectRowDoctorCells(
            chosenEntry.row,
            structure.detectedDoctors,
            structure.columnBindings
        ),
    };
}

export function computeProfilePricingUpdates(
    parseResult: ProfilePricingParseResult,
    targetProfile: ProfileRef,
    clearBlankCells: boolean,
    includeStandardPrices: boolean
): ComputedProfileUpdate {
    const prevStdLab =
        targetProfile.labPrice && targetProfile.labPrice !== "" ? targetProfile.labPrice : "-";
    const prevStdPatient =
        targetProfile.patientPrice && targetProfile.patientPrice !== ""
            ? targetProfile.patientPrice
            : "-";

    let nextStdLab = prevStdLab;
    let nextStdPatient = prevStdPatient;

    if (includeStandardPrices) {
        if (parseResult.hasStdLabColumn) {
            if (parseResult.stdLabInput !== undefined && parseResult.stdLabInput !== "") {
                nextStdLab = parseResult.stdLabInput;
            } else if (clearBlankCells) {
                nextStdLab = "-";
            }
        }
        if (parseResult.hasStdPatientColumn) {
            if (parseResult.stdPatientInput !== undefined && parseResult.stdPatientInput !== "") {
                nextStdPatient = parseResult.stdPatientInput;
            } else if (clearBlankCells) {
                nextStdPatient = "-";
            }
        }
    }

    const stdChanged = nextStdLab !== prevStdLab || nextStdPatient !== prevStdPatient;
    const existingList = Array.isArray(targetProfile.doctorPricing)
        ? targetProfile.doctorPricing
        : [];
    const { diffs, ratesPayload } = diffDoctorCells(
        parseResult.doctorCells,
        existingList,
        clearBlankCells
    );

    const stdChangeCount =
        (nextStdLab !== prevStdLab ? 1 : 0) + (nextStdPatient !== prevStdPatient ? 1 : 0);

    return {
        prevStdLab,
        prevStdPatient,
        nextStdLab,
        nextStdPatient,
        stdChanged,
        diffs,
        ratesPayload,
        totalChangedCount: diffs.length + stdChangeCount,
    };
}
