const puppeteer = require("puppeteer");
const { attachDuplexBackside, attachLetterheadAndDuplex } = require("./pdfDuplexMerger");
const { resolveContainerDisplay } = require("../utils/containerAlias");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { performance } = require("perf_hooks");

/**
 * Logs a single-line timing summary for pathology report PDF generation.
 * Only outputs when PDF_TIMING=true. Contains zero patient or personal data.
 */
function logPdfTimingSummary(timing, tTotalStart) {
    if (!timing) return;
    const totalMs = (performance.now() - tTotalStart).toFixed(1);
    const s = timing.stages || {};

    const fmt = (val) => (val !== undefined && val !== null ? `${val.toFixed(1)}ms` : "n/a");

    const dbStr = fmt(s.dbQuery);
    const dataPrepStr = fmt(s.dataPrep);
    const htmlBuildStr = fmt(s.htmlBuild);
    const getBrowserStr = s.getBrowser !== undefined
        ? `${s.getBrowser.toFixed(1)}ms (${timing.browserStatus || "unknown"})`
        : "n/a";
    const newPageStr = fmt(s.newPage);
    const setContentStr = fmt(s.setContent);
    const pdfStr = fmt(s.pdf);

    let duplexStr = "n/a";
    if (s.duplex !== undefined) {
        duplexStr = timing.duplexRan ? `${s.duplex.toFixed(1)}ms` : `${s.duplex.toFixed(1)}ms (skipped)`;
    } else if (timing.duplexRan === false) {
        duplexStr = "skipped";
    }

    const htmlKbStr = timing.htmlSizeKb ? `${timing.htmlSizeKb}KB` : "n/a";
    const pdfKbStr = timing.pdfSizeKb ? `${timing.pdfSizeKb}KB` : "n/a";
    const pagesStr = timing.pageCount !== null && timing.pageCount !== undefined ? `${timing.pageCount}` : "n/a";

    const typeTag = timing.type ? `[${timing.type}] ` : "";
    if (timing.failedStage) {
        console.log(
            `[PDF_TIMING] ${typeTag}[id=${timing.reqId}] FAILED at stage=${timing.failedStage} | total=${totalMs}ms | db=${dbStr} | dataPrep=${dataPrepStr} | htmlBuild=${htmlBuildStr} | getBrowser=${getBrowserStr} | newPage=${newPageStr} | setContent=${setContentStr} | pdf=${pdfStr} | duplex=${duplexStr} | htmlSize=${htmlKbStr} | pdfSize=${pdfKbStr} | pages=${pagesStr}`
        );
    } else {
        console.log(
            `[PDF_TIMING] ${typeTag}[id=${timing.reqId}] total=${totalMs}ms | db=${dbStr} | dataPrep=${dataPrepStr} | htmlBuild=${htmlBuildStr} | getBrowser=${getBrowserStr} | newPage=${newPageStr} | setContent=${setContentStr} | pdf=${pdfStr} | duplex=${duplexStr} | htmlSize=${htmlKbStr} | pdfSize=${pdfKbStr} | pages=${pagesStr}`
        );
    }
}

let browserInstance = null;

let cachedAssets = null;

function getLetterheadAssets(forceReload = false) {
    if (cachedAssets && !forceReload) return cachedAssets;

    let headerBase64 = "";
    let footerBase64 = "";
    let logoBase64 = "";
    let signatureBase64 = "";

    const candidateDirs = [
        path.join(__dirname, "../assets/logos"),
        path.join(__dirname, "../../frontend/public/images/logos"),
        path.join(__dirname, "../../frontend/public/images/logo's"),
    ];

    for (const dir of candidateDirs) {
        try {
            const hPath = path.join(dir, "header.png");
            const fPath = path.join(dir, "footer.png");
            const lPath = path.join(dir, "logo.png");

            if (!headerBase64 && fs.existsSync(hPath)) {
                headerBase64 = `data:image/png;base64,${fs.readFileSync(hPath).toString("base64")}`;
            }
            if (!footerBase64 && fs.existsSync(fPath)) {
                footerBase64 = `data:image/png;base64,${fs.readFileSync(fPath).toString("base64")}`;
            }
            if (!logoBase64 && fs.existsSync(lPath)) {
                logoBase64 = `data:image/png;base64,${fs.readFileSync(lPath).toString("base64")}`;
            }
        } catch (e) {
            // ignore
        }
    }

    // Load Pathologist Signature image (Dr. M. Ravi Kumar)
    const signatureCandidates = [
        path.join(__dirname, "../public/Dr._M._Ravi_Kumar_Signature.png"),
        path.join(__dirname, "../assets/logos/Dr._M._Ravi_Kumar_Signature.png"),
        path.join(__dirname, "../../frontend/public/Dr._M._Ravi_Kumar_Signature.png"),
        path.resolve(process.cwd(), "public/Dr._M._Ravi_Kumar_Signature.png"),
        path.resolve(process.cwd(), "backend/public/Dr._M._Ravi_Kumar_Signature.png"),
        path.resolve(process.cwd(), "frontend/public/Dr._M._Ravi_Kumar_Signature.png"),
    ];

    for (const sPath of signatureCandidates) {
        try {
            if (!signatureBase64 && fs.existsSync(sPath)) {
                signatureBase64 = `data:image/png;base64,${fs.readFileSync(sPath).toString("base64")}`;
                break;
            }
        } catch (e) {
            // ignore
        }
    }

    cachedAssets = { headerBase64, footerBase64, logoBase64, signatureBase64 };
    return cachedAssets;
}

async function getBrowser() {
    if (!browserInstance || !browserInstance.isConnected()) {
        browserInstance = null;
        try {
            browserInstance = await puppeteer.launch({
                headless: true,
                executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                args: [
                    "--no-sandbox",
                    "--disable-setuid-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-gpu",
                    "--disable-web-security",
                ],
            });
        } catch (err) {
            browserInstance = await puppeteer.launch({
                headless: true,
                args: [
                    "--no-sandbox",
                    "--disable-setuid-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-gpu",
                    "--disable-web-security",
                ],
            });
        }
    }

    return browserInstance;
}

async function resetBrowser() {
    try {
        if (browserInstance) {
            await browserInstance.close().catch(() => { });
        }
    } finally {
        browserInstance = null;
    }
}

/**
 * Estimates the rendered pixel height of a single result row (accounting for multi-line & wrapped text).
 */
function estimateResultRowPx(labelText, refRangeText, refRangesArr) {
    const labelStr = String(labelText || "");
    const labelLines = Math.max(1, Math.ceil(labelStr.length / 32));

    let refLines = 1;
    if (Array.isArray(refRangesArr) && refRangesArr.length > 0) {
        refLines = refRangesArr.reduce((sum, line) => sum + Math.max(1, Math.ceil(String(line || "").trim().length / 30)), 0);
    } else if (refRangeText && String(refRangeText).trim() !== "-") {
        refLines = String(refRangeText)
            .split(/\r\n|\r|\n/)
            .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.trim().length / 30)), 0);
    }

    const lines = Math.max(labelLines, refLines);
    return 11 + lines * 17;
}

function escapeHtmlForNote(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function formatReportNoteHtml(noteText) {
    if (!noteText) return "";
    return String(noteText)
        .trim()
        .split(/\r\n|\r|\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            if (/^=>\s*/.test(line)) {
                return `<div class="note-point-line">&rArr; ${escapeHtmlForNote(line.replace(/^=>\s*/, ""))}</div>`;
            }
            if (/^(?:\u21D2|•|\*|- |\d+[.)]\s)/.test(line)) {
                return `<div class="note-point-line">${escapeHtmlForNote(line)}</div>`;
            }
            return `<div class="note-point-line">&rArr; ${escapeHtmlForNote(line)}</div>`;
        })
        .join("");
}

function estimateReportNotePx(noteText) {
    const trimmed = noteText ? String(noteText).trim() : "";
    if (!trimmed) return 0;
    const rawLines = trimmed
        .split(/\r\n|\r|\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    if (rawLines.length === 0) return 0;
    const totalLines = rawLines.reduce(
        (sum, line) => sum + Math.max(1, Math.ceil((line.length + 3) / 102)),
        0
    );
    return 24 + totalLines * 17 + Math.max(0, rawLines.length - 1) * 3;
}

/**
 * Splits a long per-test clinical note along line/word boundaries so each chunk fits within maxNotePx.
 */
function splitReportNoteIntoChunks(noteText, maxNotePx) {
    const trimmed = noteText ? String(noteText).trim() : "";
    if (!trimmed) return [];
    if (estimateReportNotePx(trimmed) <= maxNotePx) return [trimmed];

    const expandedLines = [];
    trimmed.split(/\r\n|\r|\n/).forEach((rawLine) => {
        if (estimateReportNotePx(rawLine) <= maxNotePx) {
            expandedLines.push(rawLine);
            return;
        }
        // Fallback word-wrap for single mega-paragraphs without newlines
        const words = rawLine.split(/\s+/);
        let cur = "";
        words.forEach((w) => {
            const candidate = cur ? `${cur} ${w}` : w;
            if (cur && estimateReportNotePx(candidate) > maxNotePx) {
                expandedLines.push(cur);
                cur = w;
            } else {
                cur = candidate;
            }
        });
        if (cur) expandedLines.push(cur);
    });

    const chunks = [];
    let currentLines = [];
    expandedLines.forEach((line) => {
        const candidateText = [...currentLines, line].join("\n");
        if (currentLines.length > 0 && estimateReportNotePx(candidateText) > maxNotePx) {
            chunks.push(currentLines.join("\n"));
            currentLines = [line];
        } else {
            currentLines.push(line);
        }
    });
    if (currentLines.length > 0) {
        chunks.push(currentLines.join("\n"));
    }
    return chunks.length > 0 ? chunks : [trimmed];
}

/**
 * Merges entered input parameters and valid calculated outputs for a multi-parameter test
 * and sorts them by their configured Report Serial Number (`displayOrder`), preserving original order for ties/unnumbered rows.
 */
function buildOrderedReportRows(itemObj) {
    if (Array.isArray(itemObj._preOrderedRows)) {
        return itemObj._preOrderedRows;
    }

    const inputVals = itemObj.inputValues || {};
    const params = (itemObj.configSnapshot && Array.isArray(itemObj.configSnapshot.parameters) && itemObj.configSnapshot.parameters.length > 0)
        ? itemObj.configSnapshot.parameters
        : (itemObj._inputConfig && Array.isArray(itemObj._inputConfig.parameters) ? itemObj._inputConfig.parameters : []);

    const rows = [];

    params.forEach((p, idx) => {
        const val = inputVals[p.key];
        if (val === undefined || val === null || String(val).trim() === "") return;
        const parsedOrder = Number(p.displayOrder);
        rows.push({
            kind: "param",
            key: p.key,
            name: p.name,
            value: val,
            subCategory: (p.subCategory || "").trim(),
            referenceRange: p.referenceRange,
            referenceRanges: p.referenceRanges,
            displayOrder: Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : null,
            fallbackIndex: idx,
        });
    });

    if (Array.isArray(itemObj.calculatedOutputs)) {
        itemObj.calculatedOutputs.forEach((co, idx) => {
            if (!co || co.value === undefined || co.value === null || co.error) return;
            const parsedOrder = Number(co.displayOrder);
            rows.push({
                kind: "calc",
                key: co.key,
                name: co.name,
                value: co.value,
                subCategory: "",
                referenceRange: co.referenceRange,
                referenceRanges: co.referenceRanges,
                displayOrder: Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : null,
                fallbackIndex: 10000 + idx,
            });
        });
    }

    rows.sort((a, b) => {
        if (a.displayOrder !== null && b.displayOrder !== null) {
            if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
        } else if (a.displayOrder !== null) {
            return -1;
        } else if (b.displayOrder !== null) {
            return 1;
        }
        return a.fallbackIndex - b.fallbackIndex;
    });

    return rows;
}

/**
 * Estimates rendered pixel height of an item (including its subheading, table header, sub-categories, rows, and optional note box).
 */
function getItemHeightPx(item, isConsecutiveSingle = false) {
    const itemObj = item.toObject ? item.toObject() : item;

    if (itemObj._noteOnlyChunk) {
        return 26 + estimateReportNotePx(itemObj.reportNote);
    }

    const notePx = estimateReportNotePx(itemObj.reportNote);

    if (isMultiParameterTest(itemObj)) {
        const orderedRows = buildOrderedReportRows(itemObj);
        let px = 38 + 28; // .test-subheading + <thead>
        let lastSub = null;
        orderedRows.forEach(row => {
            const sub = (row.subCategory || "").trim();
            if (sub && sub !== lastSub) {
                px += 26; // .subcategory-heading
                lastSub = sub;
            } else if (!sub && lastSub !== null) {
                lastSub = null;
            }
            px += estimateResultRowPx(row.name, row.referenceRange, row.referenceRanges);
        });
        return px + notePx;
    }

    const rowPx = estimateResultRowPx(itemObj.testName, itemObj.referenceRange, itemObj.referenceRanges);
    return (isConsecutiveSingle ? 0 : 56) + rowPx + notePx;
}

/**
 * Splits an oversized multi-parameter test or oversized per-test clinical note across page chunks
 * so rendered tables + note boxes never exceed maxPagePx or overlap the footer.
 */
function splitOversizedMultiParamItem(item, maxPagePx) {
    const itemObj = item.toObject ? item.toObject() : { ...item };
    const fullNote = itemObj.reportNote ? String(itemObj.reportNote).trim() : "";

    let rowChunks;
    const rowsOnlyItem = { ...itemObj, reportNote: "" };
    if (isMultiParameterTest(rowsOnlyItem) && getItemHeightPx(rowsOnlyItem) > maxPagePx) {
        const orderedRows = buildOrderedReportRows(rowsOnlyItem);
        const chunks = [];
        const headerOverhead = 38 + 28; // .test-subheading + <thead>
        let currentRows = [];
        let currentPx = headerOverhead;
        let lastSub = null;

        orderedRows.forEach((row) => {
            const sub = (row.subCategory || "").trim();
            const subPx = (sub && sub !== lastSub) ? 26 : 0;
            const rowPx = estimateResultRowPx(row.name, row.referenceRange, row.referenceRanges);

            if (currentRows.length > 0 && currentPx + subPx + rowPx > maxPagePx) {
                chunks.push({
                    ...rowsOnlyItem,
                    _preOrderedRows: currentRows,
                });
                currentRows = [row];
                lastSub = sub || null;
                currentPx = headerOverhead + (sub ? 26 : 0) + rowPx;
            } else {
                currentRows.push(row);
                lastSub = sub || null;
                currentPx += subPx + rowPx;
            }
        });

        if (currentRows.length > 0) {
            chunks.push({
                ...rowsOnlyItem,
                _preOrderedRows: currentRows,
            });
        }
        rowChunks = chunks.length > 0 ? chunks : [rowsOnlyItem];
    } else {
        rowChunks = [rowsOnlyItem];
    }

    if (!fullNote) {
        return rowChunks;
    }

    // Attach note to the final row chunk if both fit together on a single page; otherwise split note cleanly onto follow-up chunk(s)
    const lastIdx = rowChunks.length - 1;
    const lastChunk = rowChunks[lastIdx];
    const lastRowsPx = getItemHeightPx(lastChunk, false);
    const fullNotePx = estimateReportNotePx(fullNote);

    if (lastRowsPx + fullNotePx <= maxPagePx) {
        rowChunks[lastIdx] = { ...lastChunk, reportNote: fullNote };
        return rowChunks;
    }

    const noteChunks = splitReportNoteIntoChunks(fullNote, Math.max(120, maxPagePx - 30));
    noteChunks.forEach((notePart, nIdx) => {
        rowChunks.push({
            ...rowsOnlyItem,
            _noteOnlyChunk: true,
            _noteContIndex: nIdx,
            _preOrderedRows: undefined,
            reportNote: notePart,
        });
    });

    return rowChunks;
}

/**
 * Renders pathology report rows for a test item.
 * For multi-parameter tests, renders:
 * 1. Test Name as First Side Heading
 * 2. Uncategorized parameter rows
 * 3. Sub-Category Heading (bold, underlined) as Second Side Heading
 * 4. Parameter rows under that sub-category
 */
function isMultiParameterTest(item) {
    const itemObj = item.toObject ? item.toObject() : item;
    if (itemObj._noteOnlyChunk) {
        return false;
    }
    if (Array.isArray(itemObj._preOrderedRows)) {
        return itemObj._preOrderedRows.length > 0;
    }
    const inputValues = itemObj.inputValues || {};
    const parameters = (itemObj.configSnapshot && Array.isArray(itemObj.configSnapshot.parameters) && itemObj.configSnapshot.parameters.length > 0)
        ? itemObj.configSnapshot.parameters
        : (itemObj._inputConfig && Array.isArray(itemObj._inputConfig.parameters) ? itemObj._inputConfig.parameters : null);

    const hasEnteredInputValues = inputValues && Object.keys(inputValues).some(k => inputValues[k] !== undefined && inputValues[k] !== null && String(inputValues[k]).trim() !== "");
    const hasCalcOutputs = Array.isArray(itemObj.calculatedOutputs) && itemObj.calculatedOutputs.some(co => co && co.value !== undefined && co.value !== null && !co.error);
    return Boolean(parameters && (parameters.length > 1 || hasCalcOutputs) && (hasEnteredInputValues || hasCalcOutputs));
}

function renderTestResultItem(item, options = {}) {
    const itemObj = item.toObject ? item.toObject() : item;

    if (isMultiParameterTest(itemObj)) {
        const orderedRows = buildOrderedReportRows(itemObj);
        const rows = [];

        if (!options.skipMainHeading) {
            // 1. First Side Heading: Test Name
            rows.push(`
                <tr class="test-header-row">
                    <td colspan="3" class="test-main-heading">${itemObj.testName}</td>
                </tr>
            `);
        }

        let currentSubCategory = null;

        orderedRows.forEach(row => {
            const paramSubCat = (row.subCategory || "").trim();

            // 2. Second Side Heading: Sub-Category Heading (e.g. Microscopic Examination)
            if (paramSubCat && paramSubCat !== currentSubCategory) {
                currentSubCategory = paramSubCat;
                rows.push(`
                    <tr class="subcategory-header-row">
                        <td colspan="3" class="subcategory-heading">${paramSubCat}</td>
                    </tr>
                `);
            } else if (!paramSubCat && currentSubCategory !== null) {
                currentSubCategory = null;
            }

            const refRangeStr = Array.isArray(row.referenceRanges) && row.referenceRanges.length > 0
                ? row.referenceRanges.join("<br/>")
                : (row.referenceRange ? String(row.referenceRange).replace(/\r\n|\r|\n/g, "<br/>") : "-");

            rows.push(`
                <tr class="param-row">
                    <td class="param-indent" style="font-weight: 500;">${row.name}</td>
                    <td class="result-val">${row.value}</td>
                    <td class="ref-range">${refRangeStr || "-"}</td>
                </tr>
            `);
        });

        return rows.join("");
    }

    // Default single-parameter test
    const singleRefRangeStr = Array.isArray(itemObj.referenceRanges) && itemObj.referenceRanges.length > 0
        ? itemObj.referenceRanges.join("<br/>")
        : (itemObj.referenceRange ? String(itemObj.referenceRange).replace(/\r\n|\r|\n/g, "<br/>") : "-");

    return `
        <tr>
            <td style="font-weight: 600;">${itemObj.testName}</td>
            <td class="result-val">${itemObj.resultValue || "—"}</td>
            <td class="ref-range">${singleRefRangeStr || "-"}</td>
        </tr>
    `;
}

const PATIENT_INFO_TABLE_CSS = `
            /* 3x3 Patient Demographics Table */
            .patient-info-table {
                width: 100%;
                border-collapse: separate;
                border-spacing: 0;
                border: 1.5px solid #cbd5e1;
                border-radius: 8px;
                overflow: hidden;
                margin: 14px 0 14px 0;
                font-family: 'Times New Roman', Georgia, serif;
                font-size: 12px;
                color: #000000;
                background: transparent;
            }
            .patient-info-table td {
                border-right: 1px solid #cbd5e1;
                border-bottom: 1px solid #cbd5e1;
                padding: 5px 8px;
                vertical-align: middle;
                line-height: 1.3;
            }
            .patient-info-table td:last-child {
                border-right: none;
            }
            .patient-info-table tr:last-child td {
                border-bottom: none;
            }
            .patient-info-label {
                font-weight: 700;
                color: #000000;
            }
            .patient-info-value {
                font-weight: 400;
                color: #000000;
            }
`;

function extractPatientMeta(record, fallbackDate, containerAliases = {}) {
    const todayFormatted = (fallbackDate || new Date().toLocaleDateString("en-GB")).replace(/\//g, "-");

    let sampleTypeText = "";
    if (record.sampleReceived) {
        if (typeof record.sampleReceived === "string") {
            sampleTypeText = record.sampleReceived;
        } else if (typeof record.sampleReceived === "object") {
            sampleTypeText = record.sampleReceived.sampleType || "";
        }
    }
    if (!sampleTypeText) {
        const allCandidateTests = [];
        if (Array.isArray(record.tests)) allCandidateTests.push(...record.tests);
        if (Array.isArray(record.profiles)) {
            record.profiles.forEach(p => {
                if (p && typeof p === "object" && Array.isArray(p.tests)) {
                    allCandidateTests.push(...p.tests);
                }
            });
        }
        const sampleTypes = Array.from(new Set(
            allCandidateTests
                .map(t => {
                    if (typeof t !== "object" || t === null) return "";
                    if (t.container && t.container !== "-") {
                        return resolveContainerDisplay(t.container, containerAliases);
                    }
                    return (t.sampleUsedForTest && t.sampleUsedForTest !== "-") ? t.sampleUsedForTest : "";
                })
                .filter(Boolean)
        ));
        if (sampleTypes.length > 0) {
            sampleTypeText = sampleTypes.join(", ");
        }
    }
    if (!sampleTypeText) {
        sampleTypeText = "Clot-Act, Urine";
    }

    const patientAge = record.age ? `${record.age.value}${record.age.type ? ` ${record.age.type}` : ""}` : "N/A";
    const patientGender = record.gender || "N/A";
    const rawSampleDrawnBy = record.sampleDrawnBy || record.sampleReceived?.employee?.name || record.sampleReceived?.person?.name || "Medoraa Labs";
    const sampleDrawnByText = String(rawSampleDrawnBy).replace(/^\s*Drawn\s+at\s+/i, "").trim() || "Medoraa Labs";
    const sampleDateText = (record.registrationDate || todayFormatted).replace(/\//g, "-");
    let reportDateText = todayFormatted;
    if (record.authorizedAt && typeof record.authorizedAt === "string") {
        const firstToken = record.authorizedAt.trim().split(/\s+/)[0];
        const dmyMatch = firstToken && firstToken.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (dmyMatch) {
            const p1 = Number(dmyMatch[1]);
            const p2 = Number(dmyMatch[2]);
            const yr = dmyMatch[3];
            // Prefer DD-MM-YYYY (matching registrationDate / en-IN locale), flipping only if p2 > 12
            if (p2 > 12 && p1 <= 12) {
                reportDateText = `${String(p2).padStart(2, "0")}-${String(p1).padStart(2, "0")}-${yr}`;
            } else {
                reportDateText = `${String(p1).padStart(2, "0")}-${String(p2).padStart(2, "0")}-${yr}`;
            }
        } else {
            const parsedAuthDate = new Date(record.authorizedAt);
            if (!isNaN(parsedAuthDate.getTime())) {
                reportDateText = parsedAuthDate.toLocaleDateString("en-GB").replace(/\//g, "-");
            } else if (firstToken) {
                reportDateText = firstToken.replace(/\//g, "-");
            }
        }
    } else if (record.registrationDate) {
        reportDateText = sampleDateText;
    }

    return {
        sampleTypeText,
        patientAge,
        patientGender,
        sampleDrawnByText,
        sampleDateText,
        reportDateText,
    };
}

function renderPatientInfoTable(record, meta, regNoOverride = null, doctorDegree = "") {
    const sampleId = record.registrationNumber || regNoOverride || "N/A";
    return `
                            <table class="patient-info-table">
                                <tbody>
                                    <tr>
                                        <td style="width: 42%;"><span class="patient-info-label">Patient Name:</span> <span class="patient-info-value">${record.patientName || "N/A"}</span></td>
                                        <td style="width: 28%;"><span class="patient-info-label">Age:</span> <span class="patient-info-value">${meta.patientAge}</span></td>
                                        <td style="width: 30%;"><span class="patient-info-label">Gender:</span> <span class="patient-info-value">${meta.patientGender}</span></td>
                                    </tr>
                                    <tr>
                                        <td><span class="patient-info-label">Referred By:</span> <span class="patient-info-value">${formatReferredByWithDegree(record.referredBy, doctorDegree)}</span></td>
                                        <td><span class="patient-info-label">Sample Date:</span> <span class="patient-info-value" style="white-space: nowrap;">${meta.sampleDateText}</span></td>
                                        <td><span class="patient-info-label">Report Date:</span> <span class="patient-info-value" style="white-space: nowrap;">${meta.reportDateText}</span></td>
                                    </tr>
                                    <tr>
                                        <td><span class="patient-info-label">Sample Drawn By:</span> <span class="patient-info-value">${meta.sampleDrawnByText}</span></td>
                                        <td><span class="patient-info-label">Sample Type:</span> <span class="patient-info-value">${meta.sampleTypeText}</span></td>
                                        <td><span class="patient-info-label">Sample ID:</span> <span class="patient-info-value" style="white-space: nowrap;">${sampleId}</span></td>
                                    </tr>
                                </tbody>
                            </table>`;
}

/**
 * Generates an official Pathology PDF Report buffer for a given patient registration record.
 * Each test category (e.g., Hematology, Biochemistry, Serology, Microbiology) is printed on its own dedicated page with demographics header, test results, signature block, and note footer.
 * @param {Object} record Patient registration document
 * @returns {Promise<Buffer>} PDF Buffer
 */
function buildPathologyReportHTML(record, options = {}) {
    const timing = options._timing;
    if (timing) timing.currentStage = "dataPrep";
    const tDataPrepStart = timing ? performance.now() : 0;

    const includeHeaderFooter = options.includeHeaderFooter !== false;
    const includeWatermark = options.watermark !== false;
    const todayDate = new Date().toLocaleDateString("en-GB");

    // Extract test results and map with populated test details for category / classification
    const allResults = (record.testResults && record.testResults.length > 0)
        ? record.testResults
        : ((record.tests && record.tests.length > 0)
            ? record.tests.map(t => ({
                testName: typeof t === "string" ? t : (t.testName || t.name || "Diagnostic Parameter"),
                resultValue: t.resultValue || "",
                unit: t.unit || "",
                referenceRange: typeof t === "object" ? (t.referenceRange || "-") : "-",
                category: typeof t === "object" ? (t.category || t.organ || "GENERAL PATHOLOGY") : "GENERAL PATHOLOGY",
                method: typeof t === "object" ? (t.method || "") : "",
                specialNote: typeof t === "object" ? (t.specialNote || "") : ""
            }))
            : [{ testName: "Routine Pathology Parameter", resultValue: "", unit: "", referenceRange: "-", category: "GENERAL PATHOLOGY", method: "", specialNote: "" }]
        );

    // Strictly render only tests that have entered result values (omit unentered pending tests from PDF)
    const enteredOnly = allResults.filter(tr => {
        const val = tr.toObject ? tr.toObject().resultValue : tr.resultValue;
        return val && String(val).trim() !== "" && String(val).trim() !== "—";
    });
    const rawResults = enteredOnly;

    if (rawResults.length === 0) {
        throw new Error("No test results have been entered yet. Cannot generate PDF report.");
    }

    // Map each result to its specific Classification/Category (checking category FIRST)
    const testResults = rawResults.map(tr => {
        const itemObj = tr.toObject ? tr.toObject() : tr;

        const popTest = (typeof itemObj.testId === "object" && itemObj.testId !== null) ? itemObj.testId : null;
        const matchedTest = popTest || (record.tests || []).find(t => {
            if (!t) return false;
            const targetId = itemObj.testId ? (itemObj.testId._id ? itemObj.testId._id.toString() : itemObj.testId.toString()) : null;
            if (t._id && targetId && t._id.toString() === targetId) return true;
            if (t.testName && itemObj.testName && t.testName.trim().toLowerCase() === itemObj.testName.trim().toLowerCase()) return true;
            return false;
        });

        let categoryName = "";
        if (popTest && popTest.category && popTest.category !== "-") {
            categoryName = popTest.category;
        } else if (itemObj.category && itemObj.category !== "-") {
            categoryName = itemObj.category;
        } else if (matchedTest && matchedTest.category && matchedTest.category !== "-") {
            categoryName = matchedTest.category;
        } else if (popTest && popTest.organ && popTest.organ !== "-") {
            categoryName = popTest.organ;
        } else if (itemObj.organ && itemObj.organ !== "-") {
            categoryName = itemObj.organ;
        } else if (matchedTest && matchedTest.organ && matchedTest.organ !== "-") {
            categoryName = matchedTest.organ;
        } else {
            categoryName = "GENERAL PATHOLOGY";
        }

        const methodStr = (popTest && popTest.method && popTest.method !== "-")
            ? popTest.method
            : ((itemObj.method && itemObj.method !== "-")
                ? itemObj.method
                : (matchedTest && matchedTest.method && matchedTest.method !== "-" ? matchedTest.method : ""));

        const reportNoteStr = (itemObj.reportNote && String(itemObj.reportNote).trim() !== "")
            ? String(itemObj.reportNote).trim()
            : ((popTest && popTest.reportNote && String(popTest.reportNote).trim() !== "")
                ? String(popTest.reportNote).trim()
                : (matchedTest && matchedTest.reportNote && String(matchedTest.reportNote).trim() !== ""
                    ? String(matchedTest.reportNote).trim()
                    : ""));

        const cleanSpecialNote = (val) => {
            if (val === null || val === undefined) return "";
            const s = String(val).trim();
            return s === "-" ? "" : s;
        };
        const specialNoteStr = cleanSpecialNote(itemObj.specialNote)
            || cleanSpecialNote(popTest?.specialNote)
            || cleanSpecialNote(matchedTest?.specialNote);

        return {
            ...itemObj,
            category: categoryName.trim().toUpperCase(),
            method: methodStr,
            reportNote: reportNoteStr,
            specialNote: specialNoteStr,
        };
    });

    // Group test items strictly by Category / Classification
    const categoryGroups = {};
    testResults.forEach(item => {
        let catKey = item.category || "GENERAL PATHOLOGY";
        if (!categoryGroups[catKey]) {
            categoryGroups[catKey] = [];
        }
        categoryGroups[catKey].push(item);
    });

    const categoryKeys = Object.keys(categoryGroups);

    // Build paginated report pages using pixel height budget (prevents content/signature from overlapping 33mm footer)
    const MAX_PAGE_CONTENT_PX = record.notes ? 520 : 550;
    const reportPages = [];

    categoryKeys.forEach((categoryName) => {
        const rawCatItems = categoryGroups[categoryName] || [];
        const catItems = rawCatItems.flatMap((it) => splitOversizedMultiParamItem(it, MAX_PAGE_CONTENT_PX));
        if (catItems.length === 0) {
            reportPages.push({
                categoryName,
                items: [],
                pageInCat: 1,
                totalCatPages: 1,
                isContinuation: false,
                isLastInCat: true,
            });
            return;
        }

        let currentPageItems = [];
        let currentPx = 0;
        let lastWasSingle = false;
        const catPages = [];

        catItems.forEach((item) => {
            const itemObj = item.toObject ? item.toObject() : item;
            if (itemObj._noteOnlyChunk) {
                const noteItemPx = getItemHeightPx(itemObj, false) + (currentPageItems.length > 0 ? 6 : 0);
                if (currentPageItems.length > 0 && (currentPx + noteItemPx > MAX_PAGE_CONTENT_PX)) {
                    catPages.push(currentPageItems);
                    currentPageItems = [item];
                    currentPx = getItemHeightPx(itemObj, false);
                } else {
                    currentPageItems.push(item);
                    currentPx += noteItemPx;
                }
                lastWasSingle = false;
                return;
            }

            const hasNote = Boolean(itemObj.reportNote && String(itemObj.reportNote).trim() !== "");
            const isMulti = isMultiParameterTest(itemObj);
            const itemPx = getItemHeightPx(itemObj, !isMulti && lastWasSingle) + (currentPageItems.length > 0 && isMulti ? 10 : 0);
            if (currentPageItems.length > 0 && (currentPx + itemPx > MAX_PAGE_CONTENT_PX)) {
                catPages.push(currentPageItems);
                const freshPx = getItemHeightPx(itemObj, false);
                currentPageItems = [item];
                currentPx = freshPx;
                lastWasSingle = !isMulti && !hasNote;
            } else {
                currentPageItems.push(item);
                currentPx += itemPx;
                lastWasSingle = !isMulti && !hasNote;
            }
        });

        if (currentPageItems.length > 0) {
            catPages.push(currentPageItems);
        }

        const totalCatPages = catPages.length;
        catPages.forEach((pItems, pIdx) => {
            reportPages.push({
                categoryName,
                items: pItems,
                pageInCat: pIdx + 1,
                totalCatPages,
                isContinuation: pIdx > 0,
                isLastInCat: pIdx === totalCatPages - 1,
            });
        });
    });

    const totalReportPages = reportPages.length;

    const {
        sampleTypeText,
        patientAge,
        patientGender,
        sampleDrawnByText,
        sampleDateText,
        reportDateText,
    } = extractPatientMeta(record, todayDate, options.containerAliases || {});
    const pathologistName = record.authorizedBy || "Dr.Ravi Kumar Manyam";

    if (timing) {
        timing.stages.dataPrep = performance.now() - tDataPrepStart;
        timing.pageCount = totalReportPages;
        timing.currentStage = "htmlBuild";
    }
    const tHtmlStart = timing ? performance.now() : 0;

    // When rendering for PDF WITH header, use the fast pdf-lib letterhead underlay pipeline.
    // HTML previews and no-header reports (pre-printed stationary) keep their standard behavior.
    const usePdfLetterhead = includeHeaderFooter && options.forPdf === true;

    const { headerBase64, footerBase64, logoBase64, signatureBase64 } = getLetterheadAssets();

    // In letterhead PDF mode, leave header, footer, and watermark images out of the HTML DOM.
    // Keep signatures and all report content.
    const effectiveWatermark = usePdfLetterhead ? false : includeWatermark;
    const effectiveHeaderBanner = usePdfLetterhead ? false : includeHeaderFooter;
    const effectiveFooterBanner = usePdfLetterhead ? false : includeHeaderFooter;

    // Build HTML template with per-category page wrapping
    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8" />
        <title>Pathology Report - ${record.registrationNumber}</title>
        <style>
            @page {
                size: A4;
                margin: 0;
            }
            * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }
            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
                color: #0f172a;
                background-color: ${usePdfLetterhead ? 'transparent' : '#ffffff'};
                padding: 0;
                margin: 0;
                font-size: 11px;
                line-height: 1.4;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
            }
            .report-page {
                min-height: 297mm;
                max-height: 297mm;
                height: 297mm;
                position: relative;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                page-break-after: always;
                break-after: page;
                box-sizing: border-box;
                background: ${usePdfLetterhead ? 'transparent' : '#ffffff'};
                overflow: hidden;
            }
            .report-page.last-page {
                page-break-after: auto;
                break-after: auto;
            }
            .report-page-header-banner {
                width: 100%;
                flex-shrink: 0;
            }
            .report-page-header-banner img {
                width: 100%;
                display: block;
            }
            .report-page-footer-banner {
                width: 100%;
                flex-shrink: 0;
                margin-top: auto;
            }
            .report-page-footer-banner img {
                width: 100%;
                display: block;
            }
            .letterhead-clearance-top {
                height: 32mm;
                flex-shrink: 0;
            }
            .letterhead-clearance-bottom {
                height: 33mm;
                flex-shrink: 0;
                margin-top: auto;
            }
            .watermark-layer {
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                width: 300px;
                height: 300px;
                opacity: 0.07;
                pointer-events: none;
                z-index: 0;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .watermark-layer img {
                width: 100%;
                height: 100%;
                object-fit: contain;
            }
            .report-content {
                flex: 1;
                min-height: 0;
                overflow: hidden;
                position: relative;
                z-index: 1;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                padding: 0 17mm;
            }
            ${PATIENT_INFO_TABLE_CSS}
            /* Test Name Subheading (Centered + Black Line Below) */
            .test-subheading {
                font-size: 13px;
                font-weight: 800;
                color: #0f172a;
                text-align: center;
                text-transform: uppercase;
                letter-spacing: 0.4px;
                margin: 2px 0 6px 0;
                padding-bottom: 5px;
                border-bottom: 1.5px solid #0f172a;
            }
            .category-black-divider {
                border-bottom: 1.5px solid #0f172a;
                margin: 4px 0 6px 0;
            }
            /* Results Table */
            .results-table {
                width: 100%;
                table-layout: fixed;
                border-collapse: collapse;
                font-size: 12px;
                margin-bottom: 4px;
            }
            .results-table th {
                background: #f8fafc;
                border-bottom: 1.5px solid #cbd5e1;
                padding: 6px 8px;
                text-align: left;
                font-weight: 800;
                font-size: 11.5px;
                text-transform: uppercase;
                letter-spacing: 0.3px;
                color: #0f172a;
                word-wrap: break-word;
                overflow-wrap: break-word;
            }
            .results-table td {
                padding: 4.5px 8px;
                border-bottom: 1px solid #f1f5f9;
                vertical-align: top;
                color: #0f172a;
                word-wrap: break-word;
                overflow-wrap: break-word;
            }
            .results-table td.result-val {
                font-weight: 800;
                color: #0f172a;
                text-align: center;
            }
            .results-table td.ref-range {
                color: #000000;
                font-weight: 500;
                font-size: 11.5px;
                white-space: pre-line;
                text-align: left;
                padding-left: 64px;
                padding-right: 4px;
            }
            .test-main-heading {
                font-weight: 800;
                font-size: 12.5px;
                color: #0f172a;
                text-align: center;
                padding: 7px 8px 3px 8px !important;
                border-bottom: 1.5px solid #cbd5e1 !important;
                text-transform: uppercase;
                letter-spacing: 0.3px;
                background: #f8fafc;
            }
            .subcategory-heading {
                font-weight: 700;
                font-size: 12px;
                color: #0f172a;
                text-decoration: underline;
                padding: 8px 8px 3px 8px !important;
                border-bottom: none !important;
            }
            .param-indent {
                padding-left: 14px !important;
            }
            .test-method-line {
                font-size: 10px;
                color: #64748b;
                font-style: italic;
                margin: 4px 0 14px 4px;
            }
            .test-method-line.has-special-note {
                margin-bottom: 4px;
            }
            .special-note-line {
                font-size: 11px;
                color: #0f172a;
                font-weight: 500;
                line-height: 1.4;
                margin: 0 0 12px 4px;
                word-wrap: break-word;
                overflow-wrap: break-word;
            }
            .special-note-item {
                margin-bottom: 2px;
            }
            .special-note-item:last-child {
                margin-bottom: 0;
            }
            .test-note-cont-heading {
                font-size: 12.5px;
                font-weight: 800;
                color: #0f172a;
                text-transform: uppercase;
                margin: 4px 0 4px 2px;
                text-align: center;
            }
            .test-report-note-box {
                border: 1px solid #475569;
                border-radius: 3px;
                padding: 7px 10px;
                margin: 5px 0 8px 0;
                font-family: 'Times New Roman', Georgia, serif;
                font-size: 12px;
                line-height: 1.42;
                color: #0f172a;
                background: transparent;
                word-wrap: break-word;
                overflow-wrap: break-word;
            }
            .note-point-line {
                margin-bottom: 3px;
            }
            .note-point-line:last-child {
                margin-bottom: 0;
            }
            .footer-note {
                font-size: 10px;
                color: #64748b;
                font-style: italic;
                margin-bottom: 10px;
            }
            /* Signature Block — Bottom Right Aligned */
            .report-bottom-block {
                margin-top: auto;
                padding-top: 8px;
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                text-align: right;
                flex-shrink: 0;
            }
            .signature-section {
                margin-top: 0;
                margin-bottom: 4px;
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                text-align: right;
            }
            .approved-label {
                font-size: 10.5px;
                color: #64748b;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                margin-bottom: 2px;
            }
            .sig-img-container {
                display: flex;
                justify-content: flex-end;
                margin: 2px 0 3px 0;
            }
            .sig-image {
                height: 38px;
                width: auto;
                max-width: 145px;
                object-fit: contain;
                display: block;
                transform: rotate(2deg);
                transform-origin: center right;
            }
            .sig-name {
                font-family: Georgia, 'Times New Roman', serif;
                font-style: italic;
                font-size: 20px;
                font-weight: 700;
                color: #0f172a;
                line-height: 1.2;
                margin-bottom: 2px;
            }
            .sig-details {
                font-size: 11px;
                font-weight: 700;
                color: #1e293b;
            }
            .sig-role {
                font-size: 10.5px;
                color: #64748b;
                font-weight: 500;
            }
            .page-number {
                font-size: 9px;
                color: #94a3b8;
                font-weight: 600;
                text-align: right;
                margin-top: auto;
                margin-bottom: 4px;
            }
        </style>
    </head>
    <body>
        ${reportPages.map((pageData, pageIndex) => {
        const { items } = pageData;
        const isLastPage = pageIndex === totalReportPages - 1;

        const defaultReportHeading = (options.defaultReportHeading && String(options.defaultReportHeading).trim())
            ? String(options.defaultReportHeading).trim()
            : "Blood Test";
        const escapeHeadingHtml = (raw) =>
            String(raw || "")
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const methodText = items[0]?.method && items[0].method !== "-"
            ? items[0].method
            : "Enzyme Kinetic Assay; Fully Automated Laboratory Analyzer";

        const escapeSpecialNoteHtml = (raw) =>
            String(raw || "")
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/\r\n|\r|\n/g, "<br/>");

        const specialNotesOnPage = [];
        const seenSpecialNotes = new Set();
        items.forEach((it) => {
            const snRaw = it?.specialNote ? String(it.specialNote).trim() : "";
            const sn = snRaw === "-" ? "" : snRaw;
            if (sn && !seenSpecialNotes.has(sn)) {
                seenSpecialNotes.add(sn);
                specialNotesOnPage.push({
                    testName: it.testName || "",
                    note: sn,
                });
            }
        });
        const hasSpecialNotes = specialNotesOnPage.length > 0;

        return `
                <div class="report-page ${isLastPage ? 'last-page' : ''}">
                    ${effectiveWatermark && logoBase64 ? `
                    <div class="watermark-layer">
                        <img src="${logoBase64}" alt="Watermark" />
                    </div>
                    ` : ""}

                    <!-- Header Banner -->
                    ${effectiveHeaderBanner && headerBase64 ? `
                    <div class="report-page-header-banner">
                        <img src="${headerBase64}" alt="Medoraa Labs" />
                    </div>
                    ` : `
                    <div class="letterhead-clearance-top"></div>
                    `}

                    <!-- Content -->
                    <div class="report-content">
                        <div>
                            <!-- Patient Demographics Table -->
                            ${renderPatientInfoTable(record, { sampleTypeText, patientAge, patientGender, sampleDrawnByText, sampleDateText, reportDateText }, null, options.referredDoctorDegree || record.referredDoctorDegree || "")}

                            ${(() => {
                                const sections = [];
                                let pendingSingleRows = [];
                                const tableHead = `
                                    <thead>
                                        <tr>
                                            <th style="width: 36%;">Test Name</th>
                                            <th style="width: 28%; text-align: center;">Observed Value</th>
                                            <th style="width: 36%; text-align: left; padding-left: 64px; padding-right: 4px;">Reference Range</th>
                                        </tr>
                                    </thead>`;

                                const flushSingles = (withDivider) => {
                                    if (pendingSingleRows.length === 0) return;
                                    sections.push(`
                                        <div class="test-subheading"${!withDivider ? ' style="margin-top: 10px;"' : ''}>${escapeHeadingHtml(defaultReportHeading)}</div>
                                        <table class="results-table">
                                            ${tableHead}
                                            <tbody>
                                                ${pendingSingleRows.map(si => renderTestResultItem(si)).join("")}
                                            </tbody>
                                        </table>
                                    `);
                                    pendingSingleRows = [];
                                };

                                items.forEach((item) => {
                                    const itemObj = item.toObject ? item.toObject() : item;
                                    const rawItemName = itemObj.testName ? String(itemObj.testName).trim() : "";
                                    const resolvedTestHeading = (rawItemName && rawItemName !== "-") ? rawItemName : defaultReportHeading;
                                    if (itemObj._noteOnlyChunk) {
                                        flushSingles(sections.length === 0);
                                        sections.push(`
                                            <div class="test-note-cont-heading"${sections.length > 0 ? ' style="margin-top: 8px;"' : ''}>${escapeHeadingHtml(resolvedTestHeading)} — Note${itemObj._noteContIndex > 0 ? " (Cont.)" : ""}</div>
                                            <div class="test-report-note-box">${formatReportNoteHtml(itemObj.reportNote)}</div>
                                        `);
                                    } else if (isMultiParameterTest(itemObj)) {
                                        flushSingles(sections.length === 0);
                                        sections.push(`
                                            <div class="test-subheading"${sections.length > 0 ? ' style="margin-top: 10px;"' : ''}>${escapeHeadingHtml(resolvedTestHeading)}</div>
                                            <table class="results-table">
                                                ${tableHead}
                                                <tbody>
                                                    ${renderTestResultItem(itemObj, { skipMainHeading: true })}
                                                </tbody>
                                            </table>
                                            ${itemObj.reportNote ? `<div class="test-report-note-box">${formatReportNoteHtml(itemObj.reportNote)}</div>` : ""}
                                        `);
                                    } else {
                                        pendingSingleRows.push(itemObj);
                                        if (itemObj.reportNote) {
                                            flushSingles(sections.length === 0);
                                            sections.push(`<div class="test-report-note-box">${formatReportNoteHtml(itemObj.reportNote)}</div>`);
                                        }
                                    }
                                });
                                flushSingles(sections.length === 0);
                                return sections.join("");
                            })()}
                            <div class="test-method-line${hasSpecialNotes ? ' has-special-note' : ''}">Test Method :- ${methodText}</div>
                            ${hasSpecialNotes ? `
                            <div class="special-note-line">
                                ${specialNotesOnPage.map((sn) => `
                                    <div class="special-note-item">
                                        <strong>Special Note${specialNotesOnPage.length > 1 && sn.testName ? ` (${escapeSpecialNoteHtml(sn.testName)})` : ""}:</strong> ${escapeSpecialNoteHtml(sn.note)}
                                    </div>
                                `).join("")}
                            </div>
                            ` : ""}

                            ${isLastPage && record.notes ? `
                                <div style="font-size: 10px; color: #334155; margin-bottom: 8px;">
                                    <strong>Clinical Remarks:</strong> <em>${record.notes}</em>
                                </div>
                            ` : ""}

                            <div class="footer-note">Note: Please correlate clinically. Contact us for any discrepancy.</div>
                        </div>

                        <div class="report-bottom-block">
                            <!-- Biochemist Signature Anchored Bottom Right -->
                            <div class="signature-section">
                                <div class="approved-label">Approved by</div>
                                ${signatureBase64 ? `
                                <div class="sig-img-container">
                                    <img src="${signatureBase64}" class="sig-image" alt="Dr. M. Ravi Kumar Signature" />
                                </div>
                                ` : `
                                <div class="sig-name">${pathologistName}</div>
                                `}
                                <div class="sig-details">Dr. Ravi Kumar Manyam, Ph.D</div>
                                <div class="sig-role">Biochemist</div>
                            </div>

                            <div class="page-number">Page ${pageIndex + 1} of ${totalReportPages}</div>
                        </div>
                    </div>

                    <!-- Footer Banner -->
                    ${effectiveFooterBanner && footerBase64 ? `
                    <div class="report-page-footer-banner">
                        <img src="${footerBase64}" alt="Medoraa Labs Footer" />
                    </div>
                    ` : `
                    <div class="letterhead-clearance-bottom"></div>
                    `}
                </div>


            `;
    }).join("")}
    </body>
    </html>
    `;

    if (timing) {
        timing.stages.htmlBuild = performance.now() - tHtmlStart;
        timing.htmlSizeKb = (Buffer.byteLength(htmlContent, "utf8") / 1024).toFixed(1);
    }

    return htmlContent;
}

async function generatePathologyPDF(record, options = {}) {
    const isDirectTiming = !options._timing && process.env.PDF_TIMING === "true";
    const timing = options._timing || (isDirectTiming ? {
        reqId: crypto.randomBytes(4).toString("hex"),
        stages: {},
        currentStage: "dataPrep",
        browserStatus: null,
        duplexRan: false,
        htmlSizeKb: null,
        pdfSizeKb: null,
        pageCount: null,
        failedStage: null,
        tTotalStart: performance.now(),
        isStandalone: true,
    } : null);

    let browser;
    let page;
    try {
        const htmlContent = buildPathologyReportHTML(record, { ...options, _timing: timing, forPdf: true });

        // Acquire singleton/reused browser instance
        if (timing) timing.currentStage = "getBrowser";
        const tBrowserStart = timing ? performance.now() : 0;
        const wasConnected = !!(browserInstance && browserInstance.isConnected());

        browser = await getBrowser();

        if (timing) {
            timing.stages.getBrowser = performance.now() - tBrowserStart;
            timing.browserStatus = wasConnected ? "reused" : "launched";
        }

        if (timing) timing.currentStage = "newPage";
        const tNewPageStart = timing ? performance.now() : 0;

        page = await browser.newPage();

        if (timing) {
            timing.stages.newPage = performance.now() - tNewPageStart;
        }

        if (timing) timing.currentStage = "setContent";
        const tSetContentStart = timing ? performance.now() : 0;

        await page.setContent(htmlContent, { waitUntil: "domcontentloaded", timeout: 60000 });

        if (timing) {
            timing.stages.setContent = performance.now() - tSetContentStart;
        }

        if (timing) timing.currentStage = "pdf";
        const tPdfStart = timing ? performance.now() : 0;

        const includeHeaderFooter = options.includeHeaderFooter !== false;
        const usePdfLetterhead = includeHeaderFooter;

        const pdfBuffer = await page.pdf({
            format: "A4",
            printBackground: true,
            omitBackground: usePdfLetterhead,
            margin: {
                top: "0mm",
                bottom: "0mm",
                left: "0mm",
                right: "0mm"
            }
        });

        if (timing) {
            timing.stages.pdf = performance.now() - tPdfStart;
        }

        if (timing) timing.currentStage = "duplex";
        const tDuplexStart = timing ? performance.now() : 0;

        const reportDuplex = options.duplex === true;
        const appendBackLast = options.appendBackLast === true;
        let finalPdfBuffer;
        if (usePdfLetterhead) {
            // Fast single-pass merge: underlays medoraa letterhead; appends back.pdf once at end when downloading
            finalPdfBuffer = await attachLetterheadAndDuplex(pdfBuffer, {
                ...options,
                duplex: reportDuplex,
                appendBackLast,
                _timing: timing,
            });
        } else {
            // Pre-printed stationery / no-header path; appends back.pdf once at end when downloading
            finalPdfBuffer = await attachDuplexBackside(pdfBuffer, {
                ...options,
                duplex: reportDuplex,
                appendBackLast,
                _timing: timing,
            });
        }

        if (timing) {
            timing.stages.duplex = performance.now() - tDuplexStart;
            timing.pdfSizeKb = (finalPdfBuffer.length / 1024).toFixed(1);
        }

        if (timing && timing.isStandalone) {
            logPdfTimingSummary(timing, timing.tTotalStart);
        }

        return finalPdfBuffer;
    } catch (err) {
        if (timing) {
            if (!timing.failedStage) {
                timing.failedStage = timing.currentStage || "pdfGeneration";
            }
            if (timing.isStandalone) {
                logPdfTimingSummary(timing, timing.tTotalStart);
            }
        }
        await resetBrowser();
        throw err;
    } finally {
        if (page) await page.close().catch(() => { });
    }
}

/**
 * Helper to generate Code128 Vector SVG
 */
function generateCode128SVG(text) {
    const CODE128B_PATTERNS = [
        "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
        "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
        "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
        "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
        "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
        "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
        "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
        "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
        "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
        "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
        "114131", "311141", "411131", "211412", "211214", "211232", "2331112"
    ];
    const START_B = 104;
    const STOP = 106;

    let checksum = START_B;
    let patternSequence = [CODE128B_PATTERNS[START_B]];

    for (let i = 0; i < text.length; i++) {
        const charCode = text.charCodeAt(i);
        const codeVal = charCode - 32;
        if (codeVal >= 0 && codeVal <= 95) {
            checksum += codeVal * (i + 1);
            patternSequence.push(CODE128B_PATTERNS[codeVal]);
        }
    }

    const checkDigit = checksum % 103;
    patternSequence.push(CODE128B_PATTERNS[checkDigit]);
    patternSequence.push(CODE128B_PATTERNS[STOP]);

    const fullPattern = patternSequence.join("");
    let x = 0;
    const barHeight = 40;
    let rects = "";

    for (let i = 0; i < fullPattern.length; i++) {
        const width = parseInt(fullPattern[i], 10);
        if (i % 2 === 0) {
            rects += `<rect x="${x}" y="0" width="${width}" height="${barHeight}" fill="#000000"/>`;
        }
        x += width;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} ${barHeight}" width="100%" height="${barHeight}px" preserveAspectRatio="none">${rects}</svg>`;
}

/**
 * Generates an official Thermal Outsource Transfer Label PDF Buffer (100mm x 150mm / 4" x 6")
 * @param {Object} record Patient registration document
 * @param {Object} [hospitalDoc] Destination hospital document (if matched)
 * @returns {Promise<Buffer>} PDF Buffer
 */
async function generateTransferLabelPDF(record, hospitalDoc = null) {
    const transfer = record.sampleTransfer || {};
    const refLabName = (transfer.referenceLab || "REFERENCE LABORATORY").toUpperCase();

    // Address & Contact info resolution
    let labAddress = "Diagnostic Outsource Center";
    let labPhone = transfer.contactNumber || "N/A";
    let pocName = transfer.contactPersonName || "Lab In-Charge";

    if (!hospitalDoc && transfer.referenceLab) {
        try {
            const Hospital = require("../models/Hospital");
            hospitalDoc = await Hospital.findOne({
                $or: [
                    { hospitalName: new RegExp(`^${transfer.referenceLab.trim()}$`, "i") },
                    { "labs.labName": new RegExp(`^${transfer.referenceLab.trim()}$`, "i") }
                ]
            });
        } catch (err) { }
    }

    if (hospitalDoc) {
        if (hospitalDoc.pocName) pocName = hospitalDoc.pocName;
        if (hospitalDoc.telephoneNumber) labPhone = hospitalDoc.telephoneNumber;
        if (hospitalDoc.address) {
            const addrParts = [
                hospitalDoc.address.doorNo,
                hospitalDoc.address.completeAddress,
                hospitalDoc.address.city || hospitalDoc.address.village,
                hospitalDoc.address.district,
                hospitalDoc.address.state,
                hospitalDoc.address.pincode ? `PIN: ${hospitalDoc.address.pincode}` : ""
            ].filter(Boolean);
            if (addrParts.length > 0) labAddress = addrParts.join(", ");
        }
    }

    const dateStr = transfer.transferredAt ? new Date(transfer.transferredAt).toLocaleString("en-GB") : new Date().toLocaleString("en-GB");

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8" />
        <title>Sample Transfer Label - ${refLabName}</title>
        <style>
            @page {
                size: 100mm 150mm;
                margin: 0;
            }
            * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }
            body {
                width: 100mm;
                height: 150mm;
                font-family: Arial, Helvetica, sans-serif;
                background-color: #ffffff;
                color: #000000;
                padding: 4mm;
                font-size: 11px;
                line-height: 1.35;
            }
            .label-box {
                border: 2.5px solid #000000;
                height: 100%;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                padding: 4mm;
            }
            .header-banner {
                background-color: #000000;
                color: #ffffff;
                text-align: center;
                padding: 6px 0;
                font-weight: 900;
                font-size: 12px;
                letter-spacing: 1.5px;
                text-transform: uppercase;
            }
            .card-section {
                border: 1.5px solid #000000;
                border-radius: 4px;
                padding: 10px 12px;
                margin-top: 10px;
                background-color: #ffffff;
            }
            .badge-header {
                font-size: 10px;
                font-weight: 900;
                text-transform: uppercase;
                letter-spacing: 0.8px;
                padding-bottom: 4px;
                margin-bottom: 6px;
                border-bottom: 1.5px solid #000000;
            }
            .from-badge {
                color: #000000;
            }
            .to-badge {
                color: #000000;
                font-size: 11px;
            }
            .lab-name-from {
                font-size: 13px;
                font-weight: 900;
                text-transform: uppercase;
                color: #000000;
                margin-bottom: 2px;
            }
            .lab-name-to {
                font-size: 16px;
                font-weight: 900;
                text-transform: uppercase;
                color: #000000;
                line-height: 1.25;
                margin-bottom: 4px;
            }
            .sub-text {
                font-size: 10px;
                font-weight: 600;
                color: #334155;
                margin-bottom: 4px;
            }
            .address-text {
                font-size: 11px;
                font-weight: 700;
                color: #000000;
                line-height: 1.4;
                margin-top: 4px;
            }
            .contact-row {
                font-size: 10.5px;
                font-weight: 700;
                color: #000000;
                margin-top: 5px;
            }
            .footer-warning {
                font-size: 8.5px;
                font-weight: 900;
                text-align: center;
                border-top: 1.5px solid #000000;
                padding-top: 5px;
                text-transform: uppercase;
                letter-spacing: 0.5px;
            }
        </style>
    </head>
    <body>
        <div class="label-box">
            <div>
                <!-- Header Banner -->
                <div class="header-banner">
                    SAMPLE TRANSFER DISPATCH LABEL
                </div>

                <!-- FROM ADDRESS (SENDER LAB) -->
                <div class="card-section" style="background-color: #f8fafc;">
                    <div class="badge-header from-badge">FROM (SENDER LAB):</div>
                    <div class="lab-name-from">MEDORAA LABS & DIAGNOSTICS</div>
                    <div class="sub-text">Diagnostic & Pathology Clinical Services</div>
                    <div class="address-text">
                        Main Center, Eluru Road, Eluru<br/>
                        Andhra Pradesh - 534001
                    </div>
                    <div class="contact-row" style="margin-top: 6px;">
                        <strong>Phone:</strong> +91 40 2345 6789 / +91 98765 43210
                    </div>
                    <div class="contact-row">
                        <strong>Email:</strong> contact@medoraalabs.com
                    </div>
                    <div class="contact-row" style="font-size: 9.5px; color: #475569; margin-top: 4px;">
                        <strong>Dispatch Date:</strong> ${dateStr}
                    </div>
                </div>

                <!-- TO ADDRESS (DESTINATION REFERENCE LAB) -->
                <div class="card-section" style="margin-top: 12px; border-width: 2px;">
                    <div class="badge-header to-badge">TO (DESTINATION / REFERENCE LAB):</div>
                    <div class="lab-name-to">${refLabName}</div>
                    ${hospitalDoc?.branch ? `<div class="sub-text" style="font-size: 11px; font-weight: 800;">Branch: ${hospitalDoc.branch}</div>` : ""}
                    <div class="contact-row" style="margin-top: 6px;">
                        <strong>Attn / Contact Person:</strong> ${pocName}
                    </div>
                    <div class="address-text" style="margin-top: 6px;">
                        <strong>Delivery Address:</strong><br/>
                        ${labAddress}
                    </div>
                    <div class="contact-row" style="margin-top: 6px; font-size: 11px;">
                        <strong>Contact Number:</strong> ${labPhone}
                    </div>
                </div>
            </div>

            <!-- Footer Warning Banner -->
            <div class="footer-warning">
                ★ CAUTION: BIOLOGICAL DIAGNOSTIC SPECIMEN — HANDLE WITH CARE ★
            </div>
        </div>
    </body>
    </html>
    `;

    let browser;
    let page;
    try {
        browser = await getBrowser();
        page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: "domcontentloaded", timeout: 60000 });
        const pdfBuffer = await page.pdf({
            width: "100mm",
            height: "150mm",
            printBackground: true,
            margin: {
                top: "2mm",
                bottom: "2mm",
                left: "2mm",
                right: "2mm"
            }
        });
        return pdfBuffer;
    } catch (err) {
        await resetBrowser();
        throw err;
    } finally {
        if (page) await page.close().catch(() => { });
    }
}

/**
 * Generates an official Patient Registration & Payment Receipt PDF Buffer
 * Classic diagnostic lab receipt layout design.
 * @param {Object} record Patient registration document
 * @returns {Promise<Buffer>} PDF Buffer
 */

/**
 * Cleans the referredBy string to extract and display ONLY the doctor's name,
 * removing (Ref: ...), hospital, clinic, or lab parenthetical annotations.
 * e.g., "Dr.Harinath (Ref: DOC000008) (aksitha nursing home)" -> "Dr.Harinath"
 */
function cleanDoctorName(referredBy) {
    if (!referredBy || typeof referredBy !== "string") return "Self";
    const trimmed = referredBy.trim();
    const lower = trimmed.toLowerCase();
    if (
        !trimmed ||
        lower === "self" ||
        lower === "walk-in" ||
        lower === "walkin" ||
        lower === "walk in" ||
        lower === "walking" ||
        lower === "self / walk-in" ||
        lower === "self/walk-in" ||
        lower === "self / walking" ||
        lower === "self/walking"
    ) {
        return "Self";
    }
    // Remove all parenthesized annotations like (Ref: ...), (Hospital Name), (Lab Name), etc.
    const cleaned = trimmed.replace(/\s*\([^)]*\)/g, "").trim();
    return cleaned || trimmed;
}

function formatReferredByWithDegree(referredBy, doctorDegree = "") {
    const name = cleanDoctorName(referredBy);
    if (!name || name === "Self") return name || "Self";
    const deg = String(doctorDegree || "").trim();
    if (!deg) return name;
    const baseName = name.replace(/\.+$/, "");
    if (baseName.toLowerCase().endsWith(`.${deg.toLowerCase()}`)) return baseName;
    return `${baseName}.${deg}`;
}

/**
 * Resolves doctor vs standard patient price for a sample test or profile.
 * Respects doctorPricing array populated with doctorId or doctorId as string/ObjectId.
 */
function resolveEntityPricing(entity, record) {
    if (!entity) return { price: 0, isDoctorRate: false, doctorName: "", rateType: "standard" };
    if (typeof entity === "number") return { price: entity, isDoctorRate: false, doctorName: "", rateType: "standard" };

    const referredBy = (record?.referredBy || "").trim().toLowerCase();
    const referredDoctorId = record?.doctorId ? String(record.doctorId) : "";

    let matchedDocPrice = null;
    let matchedDocName = "";

    if (entity.doctorPricing && Array.isArray(entity.doctorPricing) && (referredBy || referredDoctorId)) {
        for (const dp of entity.doctorPricing) {
            if (!dp) continue;
            const docObj = dp.doctorId;
            let isMatch = false;

            if (docObj && typeof docObj === "object") {
                const docIdStr = String(docObj._id || "");
                const docNameStr = (docObj.doctorName || "").trim().toLowerCase();
                const docCodeStr = (docObj.doctorCode || "").trim().toLowerCase();

                if (referredDoctorId && docIdStr && referredDoctorId === docIdStr) {
                    isMatch = true;
                } else if (docNameStr && referredBy.includes(docNameStr)) {
                    isMatch = true;
                } else if (docCodeStr && referredBy.includes(docCodeStr)) {
                    isMatch = true;
                }
                if (isMatch) {
                    matchedDocName = docObj.doctorName || docObj.doctorCode || "";
                }
            } else if (docObj) {
                const docIdStr = String(docObj);
                if (referredDoctorId && referredDoctorId === docIdStr) {
                    isMatch = true;
                }
            }

            if (isMatch) {
                if (dp.patientPrice !== undefined && dp.patientPrice !== null && dp.patientPrice !== "") {
                    const parsed = parseFloat(dp.patientPrice);
                    if (!isNaN(parsed) && parsed >= 0) {
                        matchedDocPrice = parsed;
                        break;
                    }
                }
            }
        }
    }

    if (matchedDocPrice !== null) {
        return {
            price: matchedDocPrice,
            isDoctorRate: true,
            doctorName: matchedDocName || cleanDoctorName(record?.referredBy) || "Doctor",
            rateType: "doctor"
        };
    }

    const defaultPrice = parseFloat(entity.patientPrice);
    return {
        price: !isNaN(defaultPrice) ? defaultPrice : 0,
        isDoctorRate: false,
        doctorName: "",
        rateType: "standard"
    };
}

function getTestPatientPrice(entity, record) {
    return resolveEntityPricing(entity, record).price;
}

function estimateReceiptTestRowPx(t, record) {
    const pricing = resolveEntityPricing(t, record);
    const tName = typeof t === "string" ? t : (t.testName || t.name || "");
    const tCat = (typeof t === "object" && t.category) ? t.category : "General";
    const nameLen = String(tName).length + (pricing.isDoctorRate ? 11 : 0);
    const nameLines = Math.max(1, Math.ceil(nameLen / 42));
    const catLines = Math.max(1, Math.ceil(String(tCat).length / 18));
    const lines = Math.max(nameLines, catLines);
    return 12 + lines * 16;
}

function estimateReceiptProfileRowPx(p) {
    const pName = typeof p === "string" ? p : (p.profileName || p.name || "Health Profile");
    const pCode = (typeof p === "object" && p.code) ? p.code : "";
    const includedTestNames = (typeof p === "object" && Array.isArray(p.tests))
        ? p.tests.map((t) => (typeof t === "object" ? (t.testName || t.name) : String(t))).filter(Boolean)
        : [];
    const includedStr = includedTestNames.length > 0 ? includedTestNames.join(" • ") : "All panel tests included";
    const nameLines = Math.max(1, Math.ceil(String(pName).length / 32)) + (pCode ? 1 : 0);
    const includedLines = Math.max(1, Math.ceil(includedStr.length / 32));
    const lines = Math.max(nameLines, includedLines);
    return 14 + lines * 14.5;
}

/**
 * Paginates receipt rows dynamically by estimated pixel height so pages display as many tests
 * as fit comfortably without overlapping summary totals, signatures, or the footer.
 */
function paginateReceiptItems(items, estimateFn, maxPageRowsPx, maxLastPageRowsPx) {
    if (!items || items.length === 0) return [];

    const chunks = [];
    let currentRows = [];
    let currentPx = 0;

    items.forEach((item) => {
        const rowPx = estimateFn(item);
        if (currentRows.length > 0 && currentPx + rowPx > maxPageRowsPx) {
            chunks.push({ rows: currentRows, rowsPx: currentPx });
            currentRows = [item];
            currentPx = rowPx;
        } else {
            currentRows.push(item);
            currentPx += rowPx;
        }
    });

    if (currentRows.length > 0) {
        chunks.push({ rows: currentRows, rowsPx: currentPx });
    }

    let needSummaryOnlyPage = false;
    const last = chunks[chunks.length - 1];
    if (last && last.rowsPx > maxLastPageRowsPx) {
        const spillRows = [];
        while (last.rows.length > 1 && last.rowsPx > maxLastPageRowsPx) {
            const moved = last.rows.pop();
            last.rowsPx -= estimateFn(moved);
            spillRows.unshift(moved);
        }
        if (spillRows.length > 0) {
            const extraChunks = paginateReceiptItems(spillRows, estimateFn, maxPageRowsPx, maxLastPageRowsPx);
            chunks.push(...extraChunks);
        } else if (last.rowsPx > maxLastPageRowsPx) {
            needSummaryOnlyPage = true;
        }
    }

    const result = chunks.map((c, idx) => ({
        rows: c.rows,
        isSummaryOnly: false,
        showSummary: !needSummaryOnlyPage && idx === chunks.length - 1,
    }));

    if (needSummaryOnlyPage) {
        result.push({ rows: [], isSummaryOnly: true, showSummary: true });
    }

    return result;
}

function renderReceiptPatientCard(record, regNo, dateStr, timeStr, containerAliases = {}) {
    const meta = extractPatientMeta(record, dateStr, containerAliases);
    return renderPatientInfoTable(record, meta, regNo);
}

function renderReceiptSummaryAndSignatures(subtotal, discount, totalAmount, paidAmount, balanceDue, paymentMethod) {
    return `
        <div>
            <!-- Billing Totals Summary -->
            <table class="summary-table">
                <tr>
                    <td class="summary-label">Subtotal Amount:</td>
                    <td class="summary-val">₹${parseFloat(subtotal).toFixed(2)}</td>
                </tr>
                <tr>
                    <td class="summary-label">Discount:</td>
                    <td class="summary-val" style="color: #16a34a;">${discount > 0 ? `- ₹${parseFloat(discount).toFixed(2)}` : `₹0.00`}</td>
                </tr>
                <tr class="total-row">
                    <td class="summary-label" style="font-weight: 900; color: #0f172a;">Total Net Amount:</td>
                    <td class="summary-val" style="font-weight: 900; font-size: 12.5px;">₹${parseFloat(totalAmount).toFixed(2)}</td>
                </tr>
                <tr>
                    <td class="summary-label" style="font-weight: 800; color: #1e40af;">Amount Paid by Patient:</td>
                    <td class="summary-val" style="font-weight: 900; color: #1e40af;">₹${parseFloat(paidAmount).toFixed(2)}</td>
                </tr>
                ${balanceDue > 0 ? `
                <tr>
                    <td class="summary-label" style="color: #dc2626; font-weight: 800;">Balance Due:</td>
                    <td class="summary-val" style="color: #dc2626; font-weight: 900;">₹${parseFloat(balanceDue).toFixed(2)}</td>
                </tr>
                ` : ""}
                <tr>
                    <td class="summary-label">Payment Mode:</td>
                    <td class="summary-val" style="text-transform: uppercase;">${paymentMethod}</td>
                </tr>
            </table>

            <!-- Signatures -->
            <div class="signature-section">
                <div class="sig-box">
                    <div class="sig-line"></div>
                    <div>ISSUED BY DESK OPERATOR</div>
                </div>
                <div class="sig-box">
                    <div class="sig-line"></div>
                    <div>AUTHORIZED SIGNATURE</div>
                </div>
            </div>

            <!-- Footer Disclaimer -->
            <div class="footer-note">
                Thank you for choosing Medoraa Labs. Please bring this receipt for sample status queries.
            </div>
        </div>
    `;
}

/**
 * Builds the receipt HTML string for a given patient record (sync, no Puppeteer).
 * Shared by both the HTML preview endpoint and the PDF generator.
 * @param {Object} record Patient registration document
 * @returns {string} HTML string
 */
function buildReceiptHTML(record, autoPrint = false, options = {}) {
    const includeHeaderFooter = options.includeHeaderFooter !== false;
    const includeWatermark = options.watermark !== false;
    const containerAliases = options.containerAliases || {};
    const { headerBase64, footerBase64, logoBase64 } = getLetterheadAssets();
    const regNo = record.registrationNumber || record._id;
    const dateStr = record.registrationDate || new Date().toLocaleDateString("en-GB");
    const timeStr = record.registrationTime || new Date().toLocaleTimeString();

    // 1. Separate profiles and tests
    const profiles = Array.isArray(record.profiles) ? record.profiles : [];

    // Track tests that belong to selected profiles to avoid duplicates in standalone tests
    const profileTestsIdSet = new Set();
    const profileTestsNameSet = new Set();
    profiles.forEach((p) => {
        (p?.tests || []).forEach((t) => {
            if (!t) return;
            if (typeof t === "object") {
                if (t._id) profileTestsIdSet.add(String(t._id));
                if (t.testName) profileTestsNameSet.add(t.testName.trim().toLowerCase());
            } else {
                profileTestsIdSet.add(String(t));
            }
        });
    });

    const allTests = Array.isArray(record.tests) ? record.tests : [];
    const standaloneTests = allTests.filter((t) => {
        const tid = typeof t === "object" ? String(t._id || "") : String(t || "");
        const tname = typeof t === "object" ? (t.testName || t.name || "").trim().toLowerCase() : String(t).trim().toLowerCase();
        if (tid && profileTestsIdSet.has(tid)) return false;
        if (tname && profileTestsNameSet.has(tname)) return false;
        return true;
    });

    // 2. Calculate subtotal & charges
    let computedSubtotal = 0;
    profiles.forEach((p) => {
        computedSubtotal += resolveEntityPricing(p, record).price;
    });
    standaloneTests.forEach((t) => {
        computedSubtotal += resolveEntityPricing(t, record).price;
    });

    const subtotal = (record.subtotal !== undefined && record.subtotal > 0) ? record.subtotal : computedSubtotal;

    let rawDiscount = record.discount || 0;
    let discount = rawDiscount;
    if (record.discountType === "percentage" && rawDiscount > 0 && rawDiscount <= 100) {
        discount = (subtotal * rawDiscount) / 100;
    }
    discount = Math.min(subtotal, Math.max(0, discount));

    const computedTotalAmount = Math.max(0, subtotal - discount);
    const totalAmount = (record.totalAmount !== undefined && record.totalAmount > 0 && record.totalAmount !== subtotal)
        ? record.totalAmount
        : computedTotalAmount;
    const paidAmount = record.paidAmount !== undefined ? Number(record.paidAmount) : (record.paid !== undefined ? Number(record.paid) : totalAmount);
    const balanceDue = Math.max(0, totalAmount - paidAmount);
    const paymentMethod = record.paymentMethod || "Cash";

    const hasProfiles = profiles.length > 0;
    const hasIndividualTests = standaloneTests.length > 0;

    const receiptMeta = extractPatientMeta(record, dateStr, containerAliases);
    const sampleTypeExtraLines = Math.max(0, Math.ceil((receiptMeta.sampleTypeText || "").length / 26) - 1);
    const referredExtraLines = Math.max(0, Math.ceil(cleanDoctorName(record.referredBy).length / 32) - 1);
    const extraCardPx = (sampleTypeExtraLines + referredExtraLines) * 14;

    const MAX_RECEIPT_ROWS_PX = Math.max(220, 620 - extraCardPx);
    const MAX_RECEIPT_LAST_ROWS_PX = Math.max(180, 410 - extraCardPx);

    const standaloneChunks = hasIndividualTests
        ? paginateReceiptItems(
            standaloneTests,
            (t) => estimateReceiptTestRowPx(t, record),
            MAX_RECEIPT_ROWS_PX,
            hasProfiles ? MAX_RECEIPT_ROWS_PX : MAX_RECEIPT_LAST_ROWS_PX
        )
        : [];
    const profileChunks = hasProfiles
        ? paginateReceiptItems(
            profiles,
            (p) => estimateReceiptProfileRowPx(p),
            MAX_RECEIPT_ROWS_PX,
            MAX_RECEIPT_LAST_ROWS_PX
        )
        : [];

    const pages = [];

    if (hasIndividualTests && hasProfiles) {
        // HYBRID: Individual tests on Page 1..N, Profiles on separate Page(s)
        let testSnoOffset = 0;
        standaloneChunks.forEach((chunkObj) => {
            const chunk = chunkObj.rows;
            const currentStartSno = testSnoOffset + 1;
            testSnoOffset += chunk.length;
            const contentHTML = `
                <div>
                    ${renderReceiptPatientCard(record, regNo, dateStr, timeStr, containerAliases)}
                    <div class="section-title">
                        Prescribed Individual Investigations &amp; Charges
                    </div>
                    <table class="items-table">
                        <thead>
                            <tr>
                                <th style="width: 8%; text-align: center;">S.No</th>
                                <th style="width: 52%;">Test / Parameter Name</th>
                                <th style="width: 22%;">Category</th>
                                <th style="width: 18%; text-align: right;">Price (₹)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${chunk.map((t, idx) => {
                const pricing = resolveEntityPricing(t, record);
                const tName = typeof t === "string" ? t : (t.testName || t.name);
                const tCat = (typeof t === "object" && t.category) ? t.category : "General";
                return `
                                    <tr>
                                        <td style="text-align: center; font-weight: 700;">${currentStartSno + idx}</td>
                                        <td style="font-weight: 700;">
                                            ${tName}
                                            ${pricing.isDoctorRate ? `<span style="margin-left: 5px; font-size: 8.5px; background: #e0f2fe; color: #0284c7; padding: 1px 5px; border-radius: 3px; font-weight: 700;">(Dr. Rate)</span>` : ""}
                                        </td>
                                        <td style="text-transform: uppercase; font-size: 9.5px; color: #475569;">${tCat}</td>
                                        <td style="text-align: right; font-weight: 800; font-family: monospace;">₹${pricing.price.toFixed(2)}</td>
                                    </tr>
                                `;
            }).join("")}
                        </tbody>
                    </table>
                </div>
                <div></div>
            `;
            pages.push({ contentHTML, isPageBreak: true });
        });

        // Profiles separate page(s)
        let profileSnoOffset = 0;
        profileChunks.forEach((pChunkObj, pChunkIdx) => {
            const pChunk = pChunkObj.rows;
            const currentStartSno = profileSnoOffset + 1;
            profileSnoOffset += pChunk.length;
            const isLastProfilePage = pChunkIdx === profileChunks.length - 1;
            const contentHTML = `
                <div>
                    ${renderReceiptPatientCard(record, regNo, dateStr, timeStr, containerAliases)}
                    ${!pChunkObj.isSummaryOnly ? `
                    <div class="section-title">
                        Prescribed Health Packages &amp; Profiles
                    </div>
                    <table class="items-table">
                        <thead>
                            <tr>
                                <th style="width: 8%; text-align: center;">S.No</th>
                                <th style="width: 44%;">Profile / Package Details</th>
                                <th style="width: 30%;">Included Tests</th>
                                <th style="width: 18%; text-align: right;">Package Rate (₹)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${pChunk.map((p, idx) => {
                const pricing = resolveEntityPricing(p, record);
                const pName = typeof p === "string" ? p : (p.profileName || p.name || "Health Profile");
                const pCode = (typeof p === "object" && p.code) ? p.code : "";
                const includedTestNames = (typeof p === "object" && Array.isArray(p.tests))
                    ? p.tests.map((t) => (typeof t === "object" ? (t.testName || t.name) : String(t))).filter(Boolean)
                    : [];
                return `
                                    <tr>
                                        <td style="text-align: center; font-weight: 700;">${currentStartSno + idx}</td>
                                        <td>
                                            <div style="font-weight: 800; font-size: 11.5px; color: #0f172a;">${pName}</div>
                                            ${pCode ? `<div style="font-size: 9.5px; color: #64748b; font-family: monospace; margin-top: 2px;">CODE: ${pCode}</div>` : ""}
                                        </td>
                                        <td style="font-size: 9.5px; color: #334155; line-height: 1.35;">
                                            ${includedTestNames.length > 0 ? includedTestNames.join(" • ") : "All panel tests included"}
                                        </td>
                                        <td style="text-align: right; font-weight: 800; font-size: 12px; font-family: monospace; color: #0f172a;">
                                            ₹${pricing.price.toFixed(2)}
                                        </td>
                                    </tr>
                                `;
            }).join("")}
                        </tbody>
                    </table>
                    ` : ""}
                </div>
                ${pChunkObj.showSummary
                    ? renderReceiptSummaryAndSignatures(subtotal, discount, totalAmount, paidAmount, balanceDue, paymentMethod)
                    : `<div></div>`
                }
            `;
            pages.push({ contentHTML, isPageBreak: !isLastProfilePage });
        });

    } else if (hasProfiles) {
        // ONLY profiles (no standalone tests)
        let profileSnoOffset = 0;
        profileChunks.forEach((pChunkObj, pChunkIdx) => {
            const pChunk = pChunkObj.rows;
            const currentStartSno = profileSnoOffset + 1;
            profileSnoOffset += pChunk.length;
            const isLastProfilePage = pChunkIdx === profileChunks.length - 1;
            const contentHTML = `
                <div>
                    ${renderReceiptPatientCard(record, regNo, dateStr, timeStr, containerAliases)}
                    ${!pChunkObj.isSummaryOnly ? `
                    <div class="section-title">
                        Prescribed Health Packages &amp; Profiles
                    </div>
                    <table class="items-table">
                        <thead>
                            <tr>
                                <th style="width: 8%; text-align: center;">S.No</th>
                                <th style="width: 44%;">Profile / Package Details</th>
                                <th style="width: 30%;">Included Tests</th>
                                <th style="width: 18%; text-align: right;">Package Rate (₹)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${pChunk.map((p, idx) => {
                const pricing = resolveEntityPricing(p, record);
                const pName = typeof p === "string" ? p : (p.profileName || p.name || "Health Profile");
                const pCode = (typeof p === "object" && p.code) ? p.code : "";
                const includedTestNames = (typeof p === "object" && Array.isArray(p.tests))
                    ? p.tests.map((t) => (typeof t === "object" ? (t.testName || t.name) : String(t))).filter(Boolean)
                    : [];
                return `
                                    <tr>
                                        <td style="text-align: center; font-weight: 700;">${currentStartSno + idx}</td>
                                        <td>
                                            <div style="font-weight: 800; font-size: 11.5px; color: #0f172a;">${pName}</div>
                                            ${pCode ? `<div style="font-size: 9.5px; color: #64748b; font-family: monospace; margin-top: 2px;">CODE: ${pCode}</div>` : ""}
                                        </td>
                                        <td style="font-size: 9.5px; color: #334155; line-height: 1.35;">
                                            ${includedTestNames.length > 0 ? includedTestNames.join(" • ") : "All panel tests included"}
                                        </td>
                                        <td style="text-align: right; font-weight: 800; font-size: 12px; font-family: monospace; color: #0f172a;">
                                            ₹${pricing.price.toFixed(2)}
                                        </td>
                                    </tr>
                                `;
            }).join("")}
                        </tbody>
                    </table>
                    ` : ""}
                </div>
                ${pChunkObj.showSummary
                    ? renderReceiptSummaryAndSignatures(subtotal, discount, totalAmount, paidAmount, balanceDue, paymentMethod)
                    : `<div></div>`
                }
            `;
            pages.push({ contentHTML, isPageBreak: !isLastProfilePage });
        });

    } else {
        // ONLY individual tests (or empty)
        const chunks = standaloneChunks.length > 0
            ? standaloneChunks
            : [{ rows: [], isSummaryOnly: false, showSummary: true }];
        let testSnoOffset = 0;
        chunks.forEach((chunkObj, chunkIdx) => {
            const chunk = chunkObj.rows;
            const currentStartSno = testSnoOffset + 1;
            testSnoOffset += chunk.length;
            const isLastPage = chunkIdx === chunks.length - 1;
            const contentHTML = `
                <div>
                    ${renderReceiptPatientCard(record, regNo, dateStr, timeStr, containerAliases)}
                    ${!chunkObj.isSummaryOnly ? `
                    <div class="section-title">
                        Prescribed Investigations &amp; Charges
                    </div>
                    <table class="items-table">
                        <thead>
                            <tr>
                                <th style="width: 8%; text-align: center;">S.No</th>
                                <th style="width: 52%;">Test / Parameter Name</th>
                                <th style="width: 22%;">Category</th>
                                <th style="width: 18%; text-align: right;">Price (₹)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${chunk.length > 0 ? chunk.map((t, idx) => {
                const pricing = resolveEntityPricing(t, record);
                const tName = typeof t === "string" ? t : (t.testName || t.name);
                const tCat = (typeof t === "object" && t.category) ? t.category : "General";
                return `
                                    <tr>
                                        <td style="text-align: center; font-weight: 700;">${currentStartSno + idx}</td>
                                        <td style="font-weight: 700;">
                                            ${tName}
                                            ${pricing.isDoctorRate ? `<span style="margin-left: 5px; font-size: 8.5px; background: #e0f2fe; color: #0284c7; padding: 1px 5px; border-radius: 3px; font-weight: 700;">(Dr. Rate)</span>` : ""}
                                        </td>
                                        <td style="text-transform: uppercase; font-size: 9.5px; color: #475569;">${tCat}</td>
                                        <td style="text-align: right; font-weight: 800; font-family: monospace;">₹${pricing.price.toFixed(2)}</td>
                                    </tr>
                                `;
            }).join("") : `
                                <tr>
                                    <td colspan="4" style="text-align: center; color: #64748b; font-style: italic; padding: 12px;">
                                        No tests selected for this registration.
                                    </td>
                                </tr>
                            `}
                        </tbody>
                    </table>
                    ` : ""}
                </div>
                ${chunkObj.showSummary
                    ? renderReceiptSummaryAndSignatures(subtotal, discount, totalAmount, paidAmount, balanceDue, paymentMethod)
                    : `<div></div>`
                }
            `;
            pages.push({ contentHTML, isPageBreak: !isLastPage });
        });
    }

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8" />
        <title>Receipt - ${regNo}</title>
        <style>
            @page {
                size: A4;
                margin: 0;
            }
            * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }
            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
                color: #0f172a;
                background-color: #ffffff;
                padding: 0;
                margin: 0;
                font-size: 11.5px;
                line-height: 1.4;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
            }
            @media print {
                body {
                    background-color: #ffffff;
                    padding: 0;
                    margin: 0;
                }
                .no-print { display: none !important; }
                .page-break { page-break-after: always; break-after: page; }
            }
            .page-wrapper {
                display: flex;
                flex-direction: column;
                min-height: 297mm;
                max-height: 297mm;
                height: 297mm;
                position: relative;
                box-sizing: border-box;
                background: #ffffff;
                overflow: hidden;
            }
            .page-wrapper.page-break {
                page-break-after: always;
                break-after: page;
            }
            .page-header-banner {
                width: 100%;
                flex-shrink: 0;
                margin: 0;
                padding: 0;
                line-height: 0;
            }
            .page-header-banner img {
                width: 100%;
                display: block;
            }
            .page-footer-banner {
                width: 100%;
                flex-shrink: 0;
                margin-top: auto;
            }
            .page-footer-banner img {
                width: 100%;
                display: block;
            }
            .page-letterhead-clearance-top {
                height: 32mm;
                flex-shrink: 0;
            }
            .page-letterhead-clearance-bottom {
                height: 22mm;
                flex-shrink: 0;
                margin-top: auto;
            }
            .receipt-body {
                flex: 1;
                min-height: 0;
                position: relative;
                z-index: 1;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                padding: 0;
            }
            .receipt-watermark {
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                width: 300px;
                height: 300px;
                opacity: 0.07;
                pointer-events: none;
                z-index: 0;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .receipt-watermark img {
                width: 100%;
                height: 100%;
                object-fit: contain;
            }
            .receipt-content-inner {
                position: relative;
                z-index: 1;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                flex: 1;
                min-height: 0;
                overflow: hidden;
                padding: 0 7.5%;
            }
            ${PATIENT_INFO_TABLE_CSS}
            .receipt-content-inner .patient-info-table {
                font-size: 10.5px;
            }
            .receipt-content-inner .patient-info-table td {
                padding: 4.5px 6px;
            }
            .section-title {
                font-size: 10.5px;
                font-weight: 800;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                color: #1e293b;
                margin-bottom: 6px;
            }
            .items-table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 14px;
                font-size: 10.5px;
            }
            .items-table th {
                background-color: #f8fafc;
                border-top: 1.5px solid #cbd5e1;
                border-bottom: 1.5px solid #cbd5e1;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
                font-size: 9.5px;
                text-transform: uppercase;
                color: #475569;
            }
            .items-table td {
                padding: 6px 8px;
                border-bottom: 1px solid #e2e8f0;
                vertical-align: middle;
                color: #0f172a;
            }
            .summary-table {
                width: 48%;
                margin-left: auto;
                border-collapse: collapse;
                margin-bottom: 14px;
                border: 1px solid #cbd5e1;
                border-radius: 6px;
                overflow: hidden;
            }
            .summary-table td {
                padding: 5px 10px;
                border-bottom: 1px solid #e2e8f0;
                font-size: 10.5px;
            }
            .summary-label {
                font-weight: 700;
                text-align: right;
                text-transform: uppercase;
                font-size: 9.5px;
                color: #475569;
            }
            .summary-val {
                text-align: right;
                font-weight: 800;
                font-size: 11px;
                color: #0f172a;
            }
            .total-row td {
                background-color: #f1f5f9;
                font-size: 11.5px;
            }
            .signature-section {
                display: flex;
                justify-content: space-between;
                align-items: flex-end;
                margin-top: 20px;
                padding-top: 8px;
                font-size: 9.5px;
                font-weight: 700;
                color: #334155;
            }
            .sig-box {
                text-align: center;
                width: 190px;
            }
            .sig-line {
                border-top: 1px solid #94a3b8;
                margin-bottom: 4px;
            }
            .footer-note {
                font-size: 9px;
                text-align: center;
                color: #64748b;
                border-top: 1px dashed #cbd5e1;
                padding-top: 6px;
                margin-top: 12px;
                margin-bottom: 8px;
            }
        </style>
    </head>
    <body>
        ${pages.map((p) => `
        <div class="page-wrapper ${p.isPageBreak ? 'page-break' : ''}">

            <!-- FULL-WIDTH HEADER BANNER -->
            ${includeHeaderFooter && headerBase64 ? `
            <div class="page-header-banner">
                <img src="${headerBase64}" alt="Medoraa Labs" />
            </div>
            ` : `
            <div class="page-letterhead-clearance-top"></div>
            `}

            <!-- RECEIPT BODY -->
            <div class="receipt-body">
                ${includeWatermark && logoBase64 ? `
                <div class="receipt-watermark">
                    <img src="${logoBase64}" alt="Watermark" />
                </div>
                ` : ""}

                <div class="receipt-content-inner">
                    ${p.contentHTML}
                </div>
            </div>

            <!-- FULL-WIDTH FOOTER BANNER -->
            ${includeHeaderFooter && footerBase64 ? `
            <div class="page-footer-banner">
                <img src="${footerBase64}" alt="Medoraa Labs Footer" />
            </div>
            ` : `
            <div class="page-letterhead-clearance-bottom"></div>
            `}

        </div>
        `).join("")}
        ${autoPrint ? `<script>
            window.onload = function() {
                window.print();
            };
        </script>` : ''}
    </body>
    </html>
    `;
    return htmlContent;
}

async function generateReceiptPDF(record, options = {}) {
    const isDirectTiming = !options._timing && process.env.PDF_TIMING === "true";
    const timing = options._timing || (isDirectTiming ? {
        reqId: crypto.randomBytes(4).toString("hex"),
        type: "receipt",
        stages: {},
        currentStage: "htmlBuild",
        browserStatus: null,
        duplexRan: false,
        htmlSizeKb: null,
        pdfSizeKb: null,
        pageCount: null,
        failedStage: null,
        tTotalStart: performance.now(),
        isStandalone: true,
    } : null);

    let browser;
    let page;
    try {
        if (timing) timing.currentStage = "htmlBuild";
        const tHtmlStart = timing ? performance.now() : 0;
        const htmlContent = buildReceiptHTML(record, false, { ...options, _timing: timing, forPdf: true });
        if (timing) {
            timing.stages.htmlBuild = performance.now() - tHtmlStart;
            timing.htmlSizeKb = (Buffer.byteLength(htmlContent, "utf8") / 1024).toFixed(1);
        }

        if (timing) timing.currentStage = "getBrowser";
        const tBrowserStart = timing ? performance.now() : 0;
        const wasConnected = !!(browserInstance && browserInstance.isConnected());

        browser = await getBrowser();

        if (timing) {
            timing.stages.getBrowser = performance.now() - tBrowserStart;
            timing.browserStatus = wasConnected ? "reused" : "launched";
        }

        if (timing) timing.currentStage = "newPage";
        const tNewPageStart = timing ? performance.now() : 0;

        page = await browser.newPage();

        if (timing) {
            timing.stages.newPage = performance.now() - tNewPageStart;
        }

        if (timing) timing.currentStage = "setContent";
        const tSetContentStart = timing ? performance.now() : 0;

        await page.setContent(htmlContent, { waitUntil: "domcontentloaded", timeout: 60000 });

        if (timing) {
            timing.stages.setContent = performance.now() - tSetContentStart;
        }

        if (timing) timing.currentStage = "pdf";
        const tPdfStart = timing ? performance.now() : 0;

        const receiptPdfBuffer = await page.pdf({
            format: "A4",
            printBackground: true,
            margin: {
                top: "0mm",
                bottom: "0mm",
                left: "0mm",
                right: "0mm"
            }
        });

        if (timing) {
            timing.stages.pdf = performance.now() - tPdfStart;
        }

        if (timing) timing.currentStage = "duplex";
        const tDuplexStart = timing ? performance.now() : 0;

        const receiptDuplex = options.duplex === true;
        const finalReceiptPdfBuffer = await attachDuplexBackside(receiptPdfBuffer, { ...options, duplex: receiptDuplex, _timing: timing });

        if (timing) {
            timing.stages.duplex = performance.now() - tDuplexStart;
            timing.pdfSizeKb = (finalReceiptPdfBuffer.length / 1024).toFixed(1);
        }

        if (timing && timing.isStandalone) {
            logPdfTimingSummary(timing, timing.tTotalStart);
        }

        return finalReceiptPdfBuffer;
    } catch (err) {
        if (timing) {
            if (!timing.failedStage) {
                timing.failedStage = timing.currentStage || "receiptPdfGeneration";
            }
            if (timing.isStandalone) {
                logPdfTimingSummary(timing, timing.tTotalStart);
            }
        }
        await resetBrowser();
        throw err;
    } finally {
        if (page) await page.close().catch(() => { });
    }
}

/**
 * Builds the standalone 50x15mm Bottle/Vial Label HTML string for a given patient record.
 * Displays ONLY:
 * 1. NAME: [Patient Name]
 * 2. AGE: [Age] • GENDER: [Gender]
 * 3. TEST: [Prescribed Test]
 * Centered horizontally and vertically on a single 50x15mm sticker.
 * @param {Object} record Patient registration document
 * @param {boolean} autoPrint Automatically trigger window.print() on load
 * @returns {string} HTML string
 */
function buildBottleLabelHTML(record, autoPrint = false, rotation = 0) {
    const pageW = "50mm";
    const pageH = "15mm";

    const patientId = (record.registrationNumber || record.patientId || "").toUpperCase().trim();
    const patientName = (record.patientName || "").toUpperCase().trim() || "PATIENT";
    const ageVal = record.age?.value || "";
    let ageType = "Y";
    if (record.age?.type) {
        ageType = record.age.type.toLowerCase().startsWith("y") ? "Y" : record.age.type.substring(0, 1).toUpperCase();
    }
    const ageDisplay = ageVal ? `${ageVal} ${ageType}` : "N/A";
    const genderDisplay = (record.gender || "N/A").toUpperCase();

    // Dynamic scaling for name (+2px larger: base 8.0px)
    const nameLen = patientName.length;
    let nameFontSize = "7.2px";
    if (nameLen > 28) {
        nameFontSize = "6.2px";
    } else if (nameLen > 20) {
        nameFontSize = "6.8px";
    }

    // Extract all test names into a single list
    let rawTests = [];
    if (Array.isArray(record.tests) && record.tests.length > 0) {
        rawTests = record.tests;
    } else if (Array.isArray(record.testResults) && record.testResults.length > 0) {
        rawTests = record.testResults;
    }

    const testNamesList = rawTests.map(t => {
        if (typeof t === "object" && t !== null) {
            return (t.testName || t.name || "").trim();
        }
        return String(t || "").trim();
    }).filter(Boolean);

    const uniqueTests = Array.from(new Set(testNamesList.length > 0 ? testNamesList : ["ROUTINE TEST"]));
    const testsJoined = uniqueTests.join(", ").toUpperCase();
    const testsLen = testsJoined.length;

    // Normal patients (1-4 tests): stays large at 6.0px
    // Extreme orders (10-13+ tests): automatically scales down to 4.0px with zero bottom cutoff
    let testFontSize = "6.0px";
    let testLineHeight = "1.15";
    if (testsLen > 180) {
        testFontSize = "4.0px";
        testLineHeight = "0.95";
    } else if (testsLen > 120) {
        testFontSize = "4.6px";
        testLineHeight = "1.02";
    } else if (testsLen > 70) {
        testFontSize = "5.2px";
        testLineHeight = "1.08";
    }

    const topPadding = testsLen > 180 ? "2.2mm" : testsLen > 70 ? "2.8mm" : "3.2mm";
    const rowMargin = testsLen > 180 ? "0.06mm" : "0.15mm";

    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8" />
        <title>Sample Label - ${record.patientName || 'Specimen'}</title>
        <style>
            @page {
                size: ${pageW} ${pageH};
                margin: 0;
            }
            * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }
            html, body {
                width: ${pageW};
                height: ${pageH};
                margin: 0;
                padding: 0;
                overflow: hidden;
                background: #ffffff;
                color: #000000;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                font-size: 5.0px;
                line-height: 1.1;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
            }
            .label-page {
                width: ${pageW};
                height: ${pageH};
                box-sizing: border-box;
                position: relative;
                page-break-after: avoid;
                break-after: avoid;
                page-break-inside: avoid;
                break-inside: avoid;
                overflow: hidden;
                background: #ffffff;
                font-size: 5.0px;
                line-height: 1.1;
                padding: 0;
                margin: 0;
            }
            .label-content {
                width: 48.5mm;
                box-sizing: border-box;
                text-align: left;
                font-size: 5.0px;
                line-height: 1.1;
                padding: ${topPadding} 0.8mm 0 0.8mm;
                margin: 0;
                background: #ffffff;
            }
            .label-row {
                width: 100%;
                box-sizing: border-box;
                display: flex;
                align-items: baseline;
                justify-content: flex-start;
                text-align: left;
                font-size: 5.0px;
                line-height: 1.1;
                margin: 0;
                padding: 0;
            }
            .name-row {
                white-space: nowrap;
                line-height: 1.1;
                margin: 0 0 ${rowMargin} 0;
                padding: 0;
            }
            .demo-row {
                white-space: nowrap;
                line-height: 1.1;
                margin: 0 0 ${rowMargin} 0;
                padding: 0;
                gap: 1.8mm;
            }
            .id-val {
                font-size: 6.2px;
                font-weight: 700;
                color: #000000;
                letter-spacing: 0.1px;
            }
            .test-row {
                display: block;
                width: 100%;
                line-height: ${testLineHeight};
                word-break: break-word;
                white-space: normal;
                margin: 0;
                padding: 0;
            }
            .lbl-key {
                font-size: 6.8px;
                font-weight: 700;
                color: #000000;
                letter-spacing: 0.05px;
                flex-shrink: 0;
                white-space: nowrap;
            }
            .test-key {
                font-size: 6.0px;
                font-weight: 700;
                color: #000000;
                letter-spacing: 0.05px;
            }
            .lbl-val {
                font-size: 7.2px;
                font-weight: 600;
                color: #000000;
            }
            .name-val {
                font-size: 8.0px;
                font-weight: 700;
                text-transform: uppercase;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                max-width: 44mm;
            }
            .test-val {
                font-weight: 600;
                text-transform: uppercase;
                color: #000000;
                word-break: break-word;
                font-size: 6.0px;
            }
        </style>
    </head>
    <body>
        <div class="label-page">
            <div class="label-content">
                <!-- Line 1: N: Patient Name -->
                <div class="label-row name-row">
                    <span class="lbl-key">N:</span>&nbsp;<span class="lbl-val name-val" style="font-size: ${nameFontSize};">${patientName}</span>
                </div>
                <!-- Line 2: ID, AGE: and G: -->
                <div class="label-row demo-row">
                    <div><span class="lbl-key">ID:</span>&nbsp;<span class="lbl-val id-val">${patientId || 'N/A'}</span></div>
                    <div><span class="lbl-key">AGE:</span>&nbsp;<span class="lbl-val">${ageDisplay}</span></div>
                    <div><span class="lbl-key">G:</span>&nbsp;<span class="lbl-val">${genderDisplay}</span></div>
                </div>
                <!-- Line 3: TT: All Test Names -->
                <div class="test-row">
                    <span class="lbl-key test-key" style="font-size: ${testFontSize};">TT:</span>&nbsp;<span class="lbl-val test-val" style="font-size: ${testFontSize};">${testsJoined}</span>
                </div>
            </div>
        </div>
        ${autoPrint ? `
        <script>
            window.onload = function() {
                window.focus();
                window.print();
            };
        </script>
        ` : ''}
    </body>
    </html>
    `;
}

module.exports = { buildPathologyReportHTML, generatePathologyPDF, generateTransferLabelPDF, generateReceiptPDF, buildReceiptHTML, buildBottleLabelHTML, attachDuplexBackside, getBrowser, logPdfTimingSummary };



