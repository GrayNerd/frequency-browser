package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

// scheduleListLayoutFile stores the schedule list's persisted column order and
// widths. It is runtime layout state (like WindowGeometry.json) rather than a
// preference, so it lives outside settings.config and survives restarts.
const scheduleListLayoutFile = "ScheduleListLayout.json"

// defaultScheduleFieldOrder matches the schedule grid's default column order.
// It is only needed when migrating a legacy settings.config that saved widths
// without an explicit order.
var defaultScheduleFieldOrder = []string{
	"khz", "startTime", "endTime", "days", "country",
	"station", "language", "target", "transmitter", "source",
}

// ScheduleListColumn is one column in the persisted schedule list layout.
type ScheduleListColumn struct {
	Field string `json:"field"`
	Width int    `json:"width"`
}

// ScheduleListLayout is the saved order and widths of the schedule list
// columns, plus the persisted sort order. Columns are ordered left to right;
// Width is in pixels and 0 means no width was saved for that field. Sorters
// keep Tabulator's sort priority order.
type ScheduleListLayout struct {
	Columns []ScheduleListColumn `json:"columns"`
	Sorters []TableSort          `json:"sorters"`
}

var scheduleListLayoutMu sync.Mutex

func scheduleListLayoutPath() (string, error) {
	return appDataPath(scheduleListLayoutFile)
}

// normalizeScheduleListLayout trims field names, drops empty or duplicate
// entries, and keeps widths non-negative so a malformed file or request cannot
// produce an unusable layout.
func normalizeScheduleListLayout(layout ScheduleListLayout) ScheduleListLayout {
	out := ScheduleListLayout{
		Columns: make([]ScheduleListColumn, 0, len(layout.Columns)),
		Sorters: normalizeTableSorts(layout.Sorters),
	}
	seen := make(map[string]bool, len(layout.Columns))
	for _, column := range layout.Columns {
		field := strings.TrimSpace(column.Field)
		if field == "" || seen[field] {
			continue
		}
		seen[field] = true
		width := column.Width
		if width < 0 {
			width = 0
		}
		out.Columns = append(out.Columns, ScheduleListColumn{Field: field, Width: width})
	}
	return out
}

func readScheduleListLayout() (ScheduleListLayout, error) {
	path, err := scheduleListLayoutPath()
	if err != nil {
		return ScheduleListLayout{Columns: []ScheduleListColumn{}, Sorters: []TableSort{}}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ScheduleListLayout{Columns: []ScheduleListColumn{}, Sorters: []TableSort{}}, nil
		}
		return ScheduleListLayout{Columns: []ScheduleListColumn{}, Sorters: []TableSort{}}, err
	}
	var layout ScheduleListLayout
	if err := json.Unmarshal(data, &layout); err != nil {
		return ScheduleListLayout{Columns: []ScheduleListColumn{}, Sorters: []TableSort{}}, nil
	}
	return normalizeScheduleListLayout(layout), nil
}

func writeScheduleListLayout(layout ScheduleListLayout) error {
	path, err := scheduleListLayoutPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(normalizeScheduleListLayout(layout), "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		os.Remove(tmp)
		return err
	}
	return nil
}

// GetScheduleListLayout returns the persisted schedule list column order and
// widths. It is empty until a Persistent layout has been saved.
func (a *App) GetScheduleListLayout() (ScheduleListLayout, error) {
	scheduleListLayoutMu.Lock()
	defer scheduleListLayoutMu.Unlock()
	return readScheduleListLayout()
}

// SaveScheduleListLayout records the schedule list column order and widths so
// a Persistent layout (and any reordering) survives a restart.
func (a *App) SaveScheduleListLayout(layout ScheduleListLayout) error {
	scheduleListLayoutMu.Lock()
	defer scheduleListLayoutMu.Unlock()
	return writeScheduleListLayout(layout)
}

// legacyScheduleListLayout is the old settings.config shape that stored column
// widths and order inline. It is read once so an existing user's layout is
// carried over to ScheduleListLayout.json instead of being lost.
type legacyScheduleListLayout struct {
	ColumnWidths map[string]int `json:"columnWidths"`
	ColumnOrder  []string       `json:"columnOrder"`
}

func migrateLegacyScheduleListLayout(settingsData []byte) {
	var legacy legacyScheduleListLayout
	if err := json.Unmarshal(settingsData, &legacy); err != nil {
		return
	}
	if len(legacy.ColumnWidths) == 0 && len(legacy.ColumnOrder) == 0 {
		return
	}

	scheduleListLayoutMu.Lock()
	defer scheduleListLayoutMu.Unlock()
	path, err := scheduleListLayoutPath()
	if err != nil {
		return
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		return
	}

	seen := make(map[string]bool)
	fields := make([]string, 0, len(defaultScheduleFieldOrder)+len(legacy.ColumnWidths))
	add := func(raw string) {
		field := strings.TrimSpace(raw)
		if field == "" || seen[field] {
			return
		}
		seen[field] = true
		fields = append(fields, field)
	}
	for _, field := range legacy.ColumnOrder {
		add(field)
	}
	for _, field := range defaultScheduleFieldOrder {
		add(field)
	}
	extra := make([]string, 0, len(legacy.ColumnWidths))
	for field := range legacy.ColumnWidths {
		if !seen[strings.TrimSpace(field)] {
			extra = append(extra, field)
		}
	}
	sort.Strings(extra)
	for _, field := range extra {
		add(field)
	}

	columns := make([]ScheduleListColumn, 0, len(fields))
	for _, field := range fields {
		columns = append(columns, ScheduleListColumn{
			Field: field,
			Width: legacy.ColumnWidths[field],
		})
	}
	_ = writeScheduleListLayout(ScheduleListLayout{Columns: columns})
}
