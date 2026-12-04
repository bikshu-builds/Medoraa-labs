export function normalizeContainerKey(raw?: string | null): string {
  if (raw === null || raw === undefined) return "";
  return String(raw).trim().toLowerCase().replace(/\s+/g, " ");
}

export function resolveContainerDisplay(
  raw?: string | null,
  aliasMap?: Record<string, string> | null
): string {
  if (raw === null || raw === undefined) return "";
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return trimmed;

  if (aliasMap && typeof aliasMap === "object") {
    const normKey = normalizeContainerKey(trimmed);
    const alias = aliasMap[normKey] ?? aliasMap[trimmed];
    if (alias && String(alias).trim() !== "") {
      return String(alias).trim();
    }
  }

  return trimmed;
}

export function hasContainerAlias(
  raw?: string | null,
  aliasMap?: Record<string, string> | null
): boolean {
  if (!raw || !aliasMap) return false;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return false;
  const normKey = normalizeContainerKey(trimmed);
  const alias = aliasMap[normKey] ?? aliasMap[trimmed];
  return Boolean(alias && String(alias).trim() !== "" && String(alias).trim() !== trimmed);
}
