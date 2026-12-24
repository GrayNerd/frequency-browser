// Helpers for persisting and restoring Tabulator column sort order. Saved
// sorters use { field, dir }; setSort expects { column, dir }.

function sorterField(sorter) {
  let field = sorter?.field;
  if (!field && sorter?.column) {
    field =
      typeof sorter.column === "string"
        ? sorter.column
        : sorter.column.getField?.();
  }
  return String(field ?? "").trim();
}

export function normalizeSorters(sorters, allowedFields = null) {
  const allowed = allowedFields
    ? allowedFields instanceof Set
      ? allowedFields
      : new Set(allowedFields)
    : null;
  const seen = new Set();
  const out = [];
  for (const sorter of Array.isArray(sorters) ? sorters : []) {
    const field = sorterField(sorter);
    const dir = String(sorter?.dir ?? "").trim().toLowerCase();
    if (!field || seen.has(field)) continue;
    if (allowed && !allowed.has(field)) continue;
    if (dir !== "asc" && dir !== "desc") continue;
    seen.add(field);
    out.push({ field, dir });
  }
  return out;
}

export function sortersEqual(a, b) {
  const left = normalizeSorters(a);
  const right = normalizeSorters(b);
  if (left.length !== right.length) return false;
  return left.every(
    (sorter, index) =>
      sorter.field === right[index].field && sorter.dir === right[index].dir
  );
}

export function captureSorters(tabulator) {
  if (!tabulator) return [];
  try {
    return normalizeSorters(tabulator.getSorters());
  } catch (err) {
    return [];
  }
}

export function applyTableSorters(tabulator, sorters) {
  if (!tabulator) return;
  let fields;
  try {
    fields = new Set(
      tabulator
        .getColumns()
        .map((column) => column.getField())
        .filter(Boolean)
    );
  } catch (err) {
    return;
  }
  const next = normalizeSorters(sorters, fields).map((sorter) => ({
    column: sorter.field,
    dir: sorter.dir,
  }));
  if (!next.length) return;
  try {
    const result = tabulator.setSort(next);
    if (result && typeof result.catch === "function") {
      result.catch((err) => {
        console.warn("Could not restore table sort order:", err);
      });
    }
  } catch (err) {
    console.warn("Could not restore table sort order:", err);
  }
}
