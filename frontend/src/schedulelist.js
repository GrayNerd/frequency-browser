// Schedule list layout modes shared by the Settings window and the main window.
// Dynamic fits the columns to the table width and locks them; Persistent lets
// the user reorder and resize columns and remembers that layout.
import { writable } from "svelte/store";
import { GetSettings } from "../bindings/frequency-browser/app";

export const SCHEDULE_LIST_DYNAMIC = "dynamic";
export const SCHEDULE_LIST_PERSISTENT = "persistent";
export const DEFAULT_SCHEDULE_LIST_MODE = SCHEDULE_LIST_DYNAMIC;

// Labels shown in Settings > Appearance.
export const SCHEDULE_LIST_MODE_OPTIONS = [
  { value: SCHEDULE_LIST_DYNAMIC, label: "Dynamic" },
  { value: SCHEDULE_LIST_PERSISTENT, label: "Persistent" },
];

const validModes = new Set(SCHEDULE_LIST_MODE_OPTIONS.map((option) => option.value));

export function normalizeScheduleListMode(value) {
  return validModes.has(value) ? value : DEFAULT_SCHEDULE_LIST_MODE;
}

// scheduleListMode holds the active mode so the schedule grid reacts to a
// changed setting without threading it through every component.
export const scheduleListMode = writable(DEFAULT_SCHEDULE_LIST_MODE);

export function setScheduleListMode(value) {
  scheduleListMode.set(normalizeScheduleListMode(value));
}

// loadScheduleListMode reads the persisted mode. It is called once by each
// window on startup; a failed read leaves the default.
export async function loadScheduleListMode() {
  try {
    const settings = await GetSettings();
    const mode = normalizeScheduleListMode(settings?.scheduleListMode);
    scheduleListMode.set(mode);
    return mode;
  } catch (err) {
    scheduleListMode.set(DEFAULT_SCHEDULE_LIST_MODE);
    return DEFAULT_SCHEDULE_LIST_MODE;
  }
}
