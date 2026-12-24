package main

import (
	"os"
	"path/filepath"
	"testing"
)

// TestScheduleListLayoutRoundTrip checks that column order and widths survive
// saving and reading, with malformed duplicates and negative widths repaired.
func TestScheduleListLayoutRoundTrip(t *testing.T) {
	t.Setenv("XDG_DATA_HOME", t.TempDir())
	app := &App{}

	initial, err := app.GetScheduleListLayout()
	if err != nil {
		t.Fatalf("GetScheduleListLayout on empty data dir returned an error: %v", err)
	}
	if len(initial.Columns) != 0 {
		t.Errorf("initial layout = %v, want no columns", initial.Columns)
	}
	if len(initial.Sorters) != 0 {
		t.Errorf("initial sorters = %v, want none", initial.Sorters)
	}

	layout := ScheduleListLayout{Columns: []ScheduleListColumn{
		{Field: "khz", Width: 90},
		{Field: " station ", Width: 150},
		{Field: "", Width: 80},
		{Field: "khz", Width: 999},
		{Field: "source", Width: -5},
	},
		Sorters: []TableSort{
			{Field: " khz ", Dir: "DESC"},
			{Field: "", Dir: "asc"},
			{Field: "khz", Dir: "asc"},
			{Field: "station", Dir: "sideways"},
			{Field: "startTime", Dir: "asc"},
		},
	}
	if err := app.SaveScheduleListLayout(layout); err != nil {
		t.Fatalf("SaveScheduleListLayout returned an error: %v", err)
	}

	got, err := app.GetScheduleListLayout()
	if err != nil {
		t.Fatalf("GetScheduleListLayout returned an error: %v", err)
	}
	want := []ScheduleListColumn{
		{Field: "khz", Width: 90},
		{Field: "station", Width: 150},
		{Field: "source", Width: 0},
	}
	if len(got.Columns) != len(want) {
		t.Fatalf("layout columns = %v, want %v", got.Columns, want)
	}
	for i := range want {
		if got.Columns[i] != want[i] {
			t.Errorf("column %d = %+v, want %+v", i, got.Columns[i], want[i])
		}
	}

	wantSorters := []TableSort{{Field: "khz", Dir: "desc"}, {Field: "startTime", Dir: "asc"}}
	if len(got.Sorters) != len(wantSorters) {
		t.Fatalf("layout sorters = %v, want %v", got.Sorters, wantSorters)
	}
	for i := range wantSorters {
		if got.Sorters[i] != wantSorters[i] {
			t.Errorf("sorter %d = %+v, want %+v", i, got.Sorters[i], wantSorters[i])
		}
	}

	// The layout is stored beside the other per-user data files.
	path, err := appDataPath(scheduleListLayoutFile)
	if err != nil {
		t.Fatalf("appDataPath returned an error: %v", err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Errorf("saved layout file %s is missing: %v", path, err)
	}

	// A malformed file reads as an empty layout instead of breaking startup.
	if err := os.WriteFile(filepath.Join(filepath.Dir(path), scheduleListLayoutFile), []byte("{not json"), 0o644); err != nil {
		t.Fatalf("could not write malformed layout: %v", err)
	}
	if got, err := app.GetScheduleListLayout(); err != nil || len(got.Columns) != 0 || len(got.Sorters) != 0 {
		t.Errorf("malformed layout = %v, %v; want empty layout", got, err)
	}
}

// TestLegacyScheduleLayoutMigrates checks that column order and widths saved
// by older versions inside settings.config are carried into the layout file.
func TestLegacyScheduleLayoutMigrates(t *testing.T) {
	t.Setenv("XDG_DATA_HOME", t.TempDir())
	resetSettingsPathCache()
	t.Cleanup(resetSettingsPathCache)

	path, err := settingsPath()
	if err != nil {
		t.Fatalf("settingsPath: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	legacy := []byte(`{
  "theme": "dark",
  "columnOrder": ["station", "khz"],
  "columnWidths": {"station": 180, "khz": 95}
}`)
	if err := os.WriteFile(path, legacy, 0o644); err != nil {
		t.Fatal(err)
	}

	if got := loadSettings(); got.Theme != ThemeDark {
		t.Fatalf("loaded theme = %q, want dark", got.Theme)
	}

	app := &App{}
	got, err := app.GetScheduleListLayout()
	if err != nil {
		t.Fatalf("GetScheduleListLayout: %v", err)
	}
	if len(got.Columns) != len(defaultScheduleFieldOrder) {
		t.Fatalf("migrated columns = %v, want %d columns", got.Columns, len(defaultScheduleFieldOrder))
	}
	if got.Columns[0] != (ScheduleListColumn{Field: "station", Width: 180}) ||
		got.Columns[1] != (ScheduleListColumn{Field: "khz", Width: 95}) {
		t.Errorf("migrated order/widths = %+v, want station 180 then khz 95", got.Columns[:2])
	}

	// An existing layout file is never overwritten by a later migration pass.
	if err := app.SaveScheduleListLayout(ScheduleListLayout{Columns: []ScheduleListColumn{{Field: "source", Width: 140}}}); err != nil {
		t.Fatal(err)
	}
	loadSettings()
	got, err = app.GetScheduleListLayout()
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Columns) != 1 || got.Columns[0].Field != "source" {
		t.Errorf("existing layout was overwritten: %+v", got.Columns)
	}
}
