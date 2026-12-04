/**
 * Helpers for normalizing raw Sample.container values and resolving condensed display nicknames.
 */

function normalizeContainerKey(raw) {
  if (raw === null || raw === undefined) return "";
  return String(raw).trim().toLowerCase().replace(/\s+/g, " ");
}

function cleanContainerAliasesMap(inputMap) {
  const cleaned = {};
  if (!inputMap || typeof inputMap !== "object") return cleaned;

  Object.entries(inputMap).forEach(([rawKey, displayVal]) => {
    const normKey = normalizeContainerKey(rawKey);
    if (!normKey || normKey === "-" || normKey === "none") return;

    const trimmedDisplay = displayVal === null || displayVal === undefined ? "" : String(displayVal).trim();
    if (!trimmedDisplay || trimmedDisplay === "-") return;

    cleaned[normKey] = trimmedDisplay;
  });

  return cleaned;
}

function resolveContainerDisplay(raw, aliasMap) {
  if (raw === null || raw === undefined) return "";
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return trimmed;

  if (aliasMap && typeof aliasMap === "object") {
    const normKey = normalizeContainerKey(trimmed);
    const exactOrNorm = aliasMap[normKey] ?? aliasMap[trimmed];
    if (exactOrNorm && String(exactOrNorm).trim() !== "") {
      return String(exactOrNorm).trim();
    }
  }

  return trimmed;
}

module.exports = {
  normalizeContainerKey,
  cleanContainerAliasesMap,
  resolveContainerDisplay,
};
