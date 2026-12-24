package main

import "strings"

// TableSort is one saved Tabulator column sort. Field is the column field
// name and Dir is "asc" or "desc". Multiple entries keep Tabulator's
// multi-column sort priority order.
type TableSort struct {
	Field string `json:"field"`
	Dir   string `json:"dir"`
}

// normalizeTableSorts trims field names, lowercases directions, drops empty,
// duplicate or invalid entries, and preserves the remaining sort priority.
func normalizeTableSorts(sorts []TableSort) []TableSort {
	out := make([]TableSort, 0, len(sorts))
	seen := make(map[string]bool, len(sorts))
	for _, sort := range sorts {
		field := strings.TrimSpace(sort.Field)
		dir := strings.ToLower(strings.TrimSpace(sort.Dir))
		if field == "" || seen[field] || (dir != "asc" && dir != "desc") {
			continue
		}
		seen[field] = true
		out = append(out, TableSort{Field: field, Dir: dir})
	}
	return out
}
