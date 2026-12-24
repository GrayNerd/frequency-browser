<script>
  import { onMount, tick } from "svelte";
  import { Events } from "@wailsio/runtime";
  import { TabulatorFull as Tabulator } from "tabulator-tables";
  import "tabulator-tables/dist/css/tabulator.min.css";
  import {
    ImportEiBi,
    LoadEIBIList,
    SaveEIBIList,
    ImportAOKI,
    LoadAokiList,
    SaveAokiList,
    ImportHFCC,
    LoadHfccList,
    SaveHfccList,
    GetCurrentFrequency,
    SetFrequency,
    GetMode,
    GetRadioStatus,
    GetDaemonStatus,
    SendCustomCommand,
    GetFrequencyRange,
    GetSettings,
    GetScheduleListLayout,
    SaveScheduleListLayout,
    SaveFilterOptions,
  } from "../bindings/frequency-browser/app";
  import {
    normalizeSorters,
    captureSorters,
    sortersEqual,
    applyTableSorters,
  } from "./tablesort.js";
  import {
    scheduleListMode,
    loadScheduleListMode,
    normalizeScheduleListMode,
    setScheduleListMode,
    SCHEDULE_LIST_DYNAMIC,
    SCHEDULE_LIST_PERSISTENT,
    DEFAULT_SCHEDULE_LIST_MODE,
  } from "./schedulelist.js";

  // UI State and Components
  let table;
  let tableContainer;
  let tabulatorInitialized = false;
  // Tabulator 6 delays building the table by a tick, and setData() before
  // tableBuilt throws or corrupts the initial layout. Track the event and wait
  // for it before touching the data.
  let tableBuilt = false;
  let hasMounted = false;

  // Schedule list layout (order, widths and sort order) and layout mode. The
  // order is used in both modes; widths are used in Persistent mode and
  // ignored while Dynamic fits the table. Sorters persist in both modes.
  let savedColumns = [];
  let savedSorters = [];
  let desiredMode = null;
  let appliedMode = null;
  let modeReady = false;
  let reconciling = null;
  let tableGeneration = 0;
  let destroyed = false;
  let saveChain = Promise.resolve();

  // Data State
  let allData = [];
  let loading = false;
  let loadingEiBi = false;
  let loadingAoki = false;
  let loadingHfcc = false;

  // Status and Messages
  let statusMessage = "Connecting to radio...";
  let errorMessage = "";
  let successMessage = "";
  let debugInfo = "";
  let connected = false;

  // How long a message shown at the bottom of the window stays there. Failures
  // are kept longer so an error is not missed.
  const MESSAGE_TIMEOUT_MS = 5000;
  const ERROR_TIMEOUT_MS = 10000;
  // How long typing in the manual frequency box waits before the grid is
  // re-filtered: table.setData() rebuilds every row, so doing it on every
  // keystroke is wasteful and visibly flickers.
  const MANUAL_INPUT_DEBOUNCE_MS = 150;
  let messageTimer = null;

  // Clears the messages and cancels the pending countdown. Called when a new
  // operation starts so an old message cannot be mistaken for its result, and
  // again by the countdown itself when the message expires.
  function clearMessages() {
    if (messageTimer !== null) {
      clearTimeout(messageTimer);
      messageTimer = null;
    }
    errorMessage = "";
    successMessage = "";
    debugInfo = "";
  }

  function clearManualInputDebounce() {
    if (manualInputDebounceTimer !== null) {
      clearTimeout(manualInputDebounceTimer);
      manualInputDebounceTimer = null;
    }
  }

  // Radio Configuration and State
  let config = {
    address: "localhost:4532",
  };
  let mode = "Unknown";
  let frequency = 0;

  // Frequency Filtering
  let frequencyFilterMode = "near"; // "exact", "near", "all", or "manual"
  let frequencyFilterTimeout;
  let exactFrequency = false;
  let manualFrequency = false;
  let editableFrequency = "";
  let showManualInput = false;
  // The manual frequency is debounced: the field shows each keystroke at once,
  // while the value the filters use follows a beat behind so typing does not
  // rebuild the grid for every character.
  let debouncedEditableFrequency = "";
  let manualInputDebounceTimer = null;
  // True once the user has typed in the current manual session. Prevents the
  // startup/radio refresh from replacing an edit with the radio frequency.
  let manualFrequencyUserEdited = false;
  // Bound to the manual frequency input so focusing waits for Svelte's DOM
  // update instead of relying on a fixed timeout.
  let manualFrequencyInput = null;
  // Invalidates an in-flight restore-from-radio when the mode changes again.
  let frequencyFilterChangeSeq = 0;

  // Time Filtering
  let currentTimeFilter = "now";
  let currentUTCTime = "0000";
  let manualTimeInput = "";
  let showManualTimeInput = false;
  let manualTimeMode = false;
  let timeInterval;

  // Command Handling
  let customCommand = "";
  let commandResponse = "";

  // Frequency of the last row the user clicked, kept visible across refilters
  let pinnedKhz = null;

  // Tuning range of the connected rig (kHz). Entries outside it are hidden
  // because the radio physically cannot receive them.
  let rigMinKhz = null;
  let rigMaxKhz = null;

  // When true, only show frequencies the radio can receive (within its tuning
  // range). When false, show all frequencies regardless of the radio's limits.
  let restrictFrequency = false;

  // Input filtering functions
  let filterSeq = 0;
  let lastFilteredRows = null;

  // Re-apply the pinned-row highlight without rebuilding the table.
  function refreshPinnedHighlight() {
    if (!table) return;
    table.getRows("display").forEach((row) => {
      const el = row.getElement();
      if (el) {
        const isPinned =
          pinnedKhz !== null && parseFloat(row.getData().khz) === pinnedKhz;
        el.classList.toggle("row-pinned", isPinned);
      }
    });
  }

  // True when two filter results contain the same row objects in the same order.
  function sameRows(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  // True when the entry falls inside the rig's tuning range. Entries outside
  // it are dropped from the list because the radio cannot receive them.
  function withinRigRange(row) {
    if (rigMinKhz === null || rigMaxKhz === null) return true;
    const khz = parseFloat(row.khz);
    if (isNaN(khz)) return false;
    return khz >= rigMinKhz && khz <= rigMaxKhz;
  }

  // True when the daemon is reachable. `connected` is based on the poll loop,
  // which is intentionally off for "Never"; the daemon probe keeps startup
  // reads working with polling disabled while avoiding binding errors when no
  // daemon is running at all.
  async function radioReady() {
    if (connected) return true;
    try {
      const status = await GetDaemonStatus();
      return Boolean(status && status.running);
    } catch (err) {
      return false;
    }
  }

  // Ask the backend for the connected rig's tuning range.
  async function loadRigRange() {
    if (!(await radioReady())) return;
    try {
      const range = await GetFrequencyRange();
      if (range && isFinite(range.minKhz) && isFinite(range.maxKhz)) {
        rigMinKhz = range.minKhz;
        rigMaxKhz = range.maxKhz;
        // Invalidate the cached filter result so the new range is applied.
        lastFilteredRows = null;
        console.log(`Rig tuning range: ${rigMinKhz} kHz - ${rigMaxKhz} kHz`);
      }
    } catch (err) {
      // Leave the range unset so the list is shown unfiltered.
      console.warn("Could not determine rig tuning range:", err);
    }
  }

  // Computes the rows that pass the active filters. Kept separate from
  // applyAllFilters() so the startup path can filter before the grid exists.
  function computeFilteredRows() {
    if (allData.length === 0) {
      return [];
    }

    let filteredData = [...allData];

    // Drop entries the connected radio cannot receive at all, but only when
    // the user asked for it.
    if (restrictFrequency && rigMinKhz !== null && rigMaxKhz !== null) {
      filteredData = filteredData.filter(withinRigRange);
    }

    // Apply frequency filtering
    if (frequencyFilterMode !== "all") {
      if (frequencyFilterMode === "exact") {
        filteredData = filteredData.filter((row) => {
          const rowFrequency = parseFloat(row.khz);
          return Math.abs(rowFrequency - frequency) < 0.001;
        });
      } else if (frequencyFilterMode === "near") {
        filteredData = filteredData.filter((row) => {
          const rowFrequency = parseFloat(row.khz);
          return Math.abs(rowFrequency - frequency) <= 2.5;
        });
      } else if (frequencyFilterMode === "manual") {
        // The debounced value, not the raw field, so every filter pass sees
        // the same settled input even when another trigger (say, a rig
        // frequency update) re-filters while the user is still typing.
        const manualFreq = parseFloat(debouncedEditableFrequency);
        if (!isNaN(manualFreq)) {
          filteredData = filteredData.filter((row) => {
            const rowFrequency = parseFloat(row.khz);
            return Math.abs(rowFrequency - manualFreq) <= 2.5;
          });
        }
      }
    }

    // Apply time filtering
    if (currentTimeFilter !== "all") {
      let timeToUse = currentUTCTime;

      if (currentTimeFilter === "manual" && manualTimeInput.length === 4) {
        timeToUse = manualTimeInput;
      }

      const filterMinutes = timeToMinutes(timeToUse);
      if (filterMinutes === null) {
        // Nothing sensible to filter against: leave the list untouched rather
        // than blanking the grid while the user is still typing a time.
        console.warn("Ignoring time filter: unusable time", timeToUse);
      } else if (currentTimeFilter === "now" || currentTimeFilter === "manual") {
        // Rows whose start or end time is malformed are skipped individually:
        // they must not prevent the remaining rows from being filtered.
        let skipped = 0;
        filteredData = filteredData.filter((row) => {
          if (timeToMinutes(row.startTime) === null || timeToMinutes(row.endTime) === null) {
            skipped++;
            return false;
          }
          return isOnAir(row.startTime, row.endTime, filterMinutes);
        });
        if (skipped > 0) {
          console.log(`Time filter skipped ${skipped} rows with invalid times`);
        }
      } else if (currentTimeFilter === "soon") {
        let skipped = 0;
        filteredData = filteredData.filter((row) => {
          const startMinutes = timeToMinutes(row.startTime);
          const endMinutes = timeToMinutes(row.endTime);
          if (startMinutes === null || endMinutes === null) {
            skipped++;
            return false;
          }

          // Already on air, or starting within the next half hour.
          const isSoon =
            ((startMinutes - filterMinutes + 1440) % 1440) <= 30;

          return isOnAir(row.startTime, row.endTime, filterMinutes) || isSoon;
        });
        if (skipped > 0) {
          console.log(`Time filter skipped ${skipped} rows with invalid times`);
        }
      }
    }

    console.log(`Filtered to ${filteredData.length} records`);
    return filteredData;
  }

  // Resolves once the current table has finished building; resolves
  // immediately when it is already built.
  function waitForTableBuilt() {
    if (!table || tableBuilt) return Promise.resolve();
    const target = table;
    return new Promise((resolve) => {
      const handler = () => {
        target.off("tableBuilt", handler);
        resolve();
      };
      target.on("tableBuilt", handler);
    });
  }

  // Re-applies the active filters to the grid.
  async function applyAllFilters() {
    console.log(
      "Applying filters - Frequency mode:",
      frequencyFilterMode,
      "Time mode:",
      currentTimeFilter,
    );

    if (!table) {
      console.warn("Table not initialized yet");
      return;
    }

    // Tabulator 6 builds asynchronously; wait for its tableBuilt event before
    // calling setData(). Re-check `table` in case it was destroyed meanwhile.
    if (!tableBuilt) {
      await waitForTableBuilt();
      if (!table) return;
    }

    const seq = ++filterSeq;
    const filteredData = computeFilteredRows();

    if (allData.length === 0) {
      console.warn("No data to filter");
      await table.setData([]);
      lastFilteredRows = null;
      return;
    }

    // table.setData() destroys and rebuilds every row, which resets the
    // scroll offset to the top and causes a visible flicker. Only rebuild
    // when the filter result actually changed; otherwise just refresh the
    // highlight and leave the grid exactly where it is.
    if (sameRows(lastFilteredRows, filteredData)) {
      refreshPinnedHighlight();
      return;
    }
    lastFilteredRows = filteredData;

    // Remember the scroll offset so the view stays put across the rebuild.
    const scrollEl = table.rowManager?.element;
    const savedScrollTop = scrollEl ? scrollEl.scrollTop : 0;

    await table.setData(filteredData);

    // Abandon this pass if a newer filter run has started meanwhile.
    if (seq !== filterSeq) return;

    // setData() resolves before the rows are painted, so let the renderer
    // finish a frame before restoring the view.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (seq !== filterSeq) return;

    // Restore the offset we were at before the refilter. Never scroll to the
    // clicked row: the grid should stay exactly where the user left it.
    if (scrollEl && savedScrollTop > 0) {
      scrollEl.scrollTop = savedScrollTop;
    }
  }
  // Add this debug code to see which rows have invalid time formats
  function logInvalidTimeData(data) {
    data.forEach((row, index) => {
      if (!row.startTime || !/^\d{4}$/.test(row.startTime)) {
        console.warn(`Row ${index} has invalid startTime:`, row.startTime, row);
      }
      if (!row.endTime || !/^\d{4}$/.test(row.endTime)) {
        console.warn(`Row ${index} has invalid endTime:`, row.endTime, row);
      }
    });
  }

  function handleManualInput(event) {
    manualFrequencyUserEdited = true;
    const input = event.target.value;
    const filteredInput = input.replace(/[^0-9.]/g, "");

    const decimalCount = (filteredInput.match(/\./g) || []).length;
    if (decimalCount > 1) {
      const firstDecimalIndex = filteredInput.indexOf(".");
      editableFrequency =
        filteredInput.substring(0, firstDecimalIndex + 1) +
        filteredInput.substring(firstDecimalIndex + 1).replace(/\./g, "");
    } else {
      editableFrequency = filteredInput;
    }

    event.target.value = editableFrequency;

    // Restart the debounce window; the consolidated reactive trigger picks the
    // value up once it settles.
    clearManualInputDebounce();
    manualInputDebounceTimer = setTimeout(() => {
      manualInputDebounceTimer = null;
      debouncedEditableFrequency = editableFrequency;
    }, MANUAL_INPUT_DEBOUNCE_MS);
  }

  function handleManualKeypress(event) {
    // Allow only numbers, decimal point, and navigation keys
    if (
      !/[0-9.]/.test(event.key) &&
      event.key !== "Enter" &&
      event.key !== "Backspace" &&
      event.key !== "Delete" &&
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Tab"
    ) {
      event.preventDefault();
    }

    // Handle Enter key to apply frequency
    if (event.key === "Enter") {
      applyManualFrequency();
    }
  }

  async function applyManualFrequency() {
    if (editableFrequency && editableFrequency.trim() !== "") {
      try {
        const freqValue = parseFloat(editableFrequency);
        if (!isNaN(freqValue)) {
          // Enter applies immediately: flush any pending debounce so the
          // filters use exactly the frequency being tuned to. The reactive
          // trigger then re-filters when the radio frequency updates.
          clearManualInputDebounce();
          debouncedEditableFrequency = editableFrequency;
          await SetFrequency(freqValue);
          frequency = freqValue;
          statusMessage = "Manual frequency set successfully";
        }
      } catch (error) {
        statusMessage = "Failed to set manual frequency";
        console.error("Set frequency error:", error);
      }
    }
  }

  async function importEiBi() {
    loading = true;
    loadingEiBi = true; // Change text only for this button
    clearMessages();

    try {
      // No file dialog any more: the backend downloads the newest EiBi schedule
      // database (sked-???.csv) plus README.TXT from http://www.eibispace.de/.
      console.log("Downloading newest EiBi schedule from http://www.eibispace.de/...");
      const data = await ImportEiBi();
      console.log("EiBi data received:", data);

      if (!data) {
        showSuccess("EiBi import cancelled");
        return;
      }

      if (data.length === 0) {
        showSuccess("No data rows found in the newest EiBi schedule");
        return;
      }

      await SaveEIBIList(data);
      allData = await combineLists();
      console.log(`Combined to ${allData.length} records`);

      showSuccess(`Successfully imported ${data.length} records from the newest EiBi schedule (reference tables refreshed) and saved to eibi-list.json`);
    } catch (err) {
      showError(`Failed to import EiBi data: ${err.message || "Unknown error"}`);
      console.error("EiBi Import error details:", err);
      debugInfo = `EiBi Import Error details: ${err.toString()}`;
    } finally {
      loading = false;
      loadingEiBi = false;
    }
  }

  async function importAoki() {
    loading = true;
    loadingAoki = true; // Change text only for this button
    clearMessages();

    try {
      // No file dialog any more: the backend downloads the newest AOKI shortwave
      // schedule archive from the Bi Newsletter page and unpacks the .txt inside.
      console.log("Downloading newest AOKI schedule from the Bi Newsletter page...");
      const data = await ImportAOKI();
      console.log("Aoki data received:", data);

      if (!data) {
        showSuccess("Aoki import cancelled");
        return;
      }

      if (data.length === 0) {
        showSuccess("No data rows found in the newest AOKI schedule");
        return;
      }

      await SaveAokiList(data);
      allData = await combineLists();

      showSuccess(`Successfully imported ${data.length} records from the newest AOKI schedule and saved to aoki-list.json`);
    } catch (err) {
      showError(`Failed to import AOKI data: ${err.message || "Unknown error"}`);
      console.error("Aoki Import error details:", err);
      debugInfo = `Aoki Import Error details: ${err.toString()}`;
    } finally {
      loading = false;
      loadingAoki = false;
    }
  }

  async function importHFCC() {
    loading = true;
    loadingHfcc = true; // Change text only for this button
    clearMessages();

    try {
      // No file dialog any more: the backend downloads the newest operational
      // schedule archive from https://new.hfcc.org/data/ and parses it.
      console.log("Downloading newest HFCC schedule from https://new.hfcc.org/data/...");
      const data = await ImportHFCC();
      console.log("Hfcc data received:", data);

      if (!data) {
        showSuccess("Hfcc import cancelled");
        return;
      }

      if (data.length === 0) {
        showSuccess("No data rows found in the newest HFCC schedule");
        return;
      }

      await SaveHfccList(data);
      allData = await combineLists();

      showSuccess(`Successfully imported ${data.length} records from the newest HFCC schedule (reference tables refreshed) and saved to hfcc-list.json`);
    } catch (err) {
      showError(`Failed to import HFCC data: ${err.message || "Unknown error"}`);
      console.error("hfcc Import error details:", err);
      debugInfo = `Hfcc Import Error details: ${err.toString()}`;
    } finally {
      loading = false;
      loadingHfcc = false;
    }
  }

  // Parses an HHMM string into minutes from midnight.
  //
  // Returns null for anything that is not a valid four-digit time, instead of
  // throwing: the imported lists contain a few malformed rows (AOKI has entries
  // such as "000" or "0."), and a throw inside Array.filter() would abort the
  // whole filter and leave the table unfiltered.
  //
  // "2400" is end of day, i.e. the same instant as "0000" of the next day, so it
  // is normalised to 0. Without that, a row such as 2300-2400 would be treated
  // as wrapping past midnight and disappear from the "now" list at 00:00.
  function timeToMinutes(timeString) {
    const value = String(timeString ?? "").trim();
    if (!/^\d{4}$/.test(value)) {
      return null;
    }

    const hours = parseInt(value.substring(0, 2), 10);
    const minutes = parseInt(value.substring(2, 4), 10);

    if (
      hours < 0 ||
      hours > 24 ||
      minutes < 0 ||
      minutes > 59 ||
      (hours === 24 && minutes !== 0)
    ) {
      return null;
    }

    // 2400 == 0000 of the following day.
    return (hours * 60 + minutes) % 1440;
  }

  // True when a broadcast from startTime to endTime is on air at filterMinutes.
  //
  // A range whose end is at or before its start runs past midnight
  // (e.g. 2300-0100), and an identical start and end means a full 24 hours
  // (e.g. 1200-1200).
  function isOnAir(startTime, endTime, filterMinutes) {
    const startMinutes = timeToMinutes(startTime);
    const endMinutes = timeToMinutes(endTime);
    if (startMinutes === null || endMinutes === null) {
      return false;
    }
    if (startMinutes === endMinutes) {
      return true; // full-day entry
    }
    if (endMinutes > startMinutes) {
      return filterMinutes >= startMinutes && filterMinutes <= endMinutes;
    }
    // Spans midnight: either after the start or before the end.
    return filterMinutes >= startMinutes || filterMinutes <= endMinutes;
  }

  function defaultTableColumns() {
    return [
      {
        title: "kHz",
        field: "khz",
        headerFilter: "input",
        width: 60,
        sorter: "number",
      },
      {
        title: "Start",
        field: "startTime",
        headerFilter: "input",
        width: 75,
        sorter: "number",
      },
      {
        title: "End",
        field: "endTime",
        headerFilter: "input",
        width: 75,
        sorter: "number",
      },
      {
        title: "Days 1=Su",
        field: "days",
        headerFilter: "input",
        width: 105,
        formatter: (cell) => {
          const span = document.createElement("span");
          span.textContent = cell.getValue();
          return span;
        },
      },
      {
        title: "Country",
        field: "country",
        headerFilter: "input",
        widthShrink: 1,
        minWidth: 100,
      },
      {
        title: "Station",
        field: "station",
        headerFilter: "input",
        widthShrink: 2,
        minWidth: 100,
      },
      {
        title: "Language",
        field: "language",
        headerFilter: "input",
        widthShrink: 1,
        minWidth: 100,
      },
      {
        title: "Target",
        field: "target",
        headerFilter: "input",
        widthShrink: 1,
        minWidth: 100,
      },
      {
        title: "Transmitter",
        field: "transmitter",
        headerFilter: "input",
        widthShrink: 1,
        minWidth: 80,
      },
      {
        title: "Source",
        field: "source",
        headerFilter: "input",
        width: 79,
      },
    ];
  }

  // The saved order is used in both modes; Persistent widths are explicit and
  // stay fixed until the user resizes them.
  function orderScheduleFields(columns) {
    const base = defaultTableColumns();
    const known = new Set(base.map((column) => column.field));
    const seen = new Set();
    const order = [];
    for (const column of columns || []) {
      const field = String(column?.field || "").trim();
      if (!field || !known.has(field) || seen.has(field)) continue;
      seen.add(field);
      order.push(field);
    }
    for (const column of base) {
      if (!seen.has(column.field)) order.push(column.field);
    }
    return order;
  }

  // Dynamic mode uses the base definitions so fitColumns distributes the
  // width; Persistent clones them with explicit, resizable widths.
  function buildScheduleColumns(mode, columns, fallbackWidths) {
    const persistent = mode === SCHEDULE_LIST_PERSISTENT;
    const base = defaultTableColumns();
    const byField = new Map(base.map((column) => [column.field, column]));
    const savedWidths = new Map();
    for (const column of columns || []) {
      const field = String(column?.field || "").trim();
      const width = Number(column?.width) || 0;
      if (field && width > 0) savedWidths.set(field, Math.round(width));
    }

    return orderScheduleFields(columns).map((field) => {
      const baseDefinition = byField.get(field);
      const definition = { ...baseDefinition };
      if (!persistent) return definition;

      delete definition.widthGrow;
      delete definition.widthShrink;
      delete definition.maxWidth;
      definition.resizable = true;
      // A saved Persistent width should not be capped by Dynamic's maxWidth.
      const fallback = Math.round(Number(fallbackWidths?.[field]) || 0);
      const width =
        savedWidths.get(field) ||
        fallback ||
        baseDefinition.width ||
        baseDefinition.minWidth ||
        80;
      definition.width = Math.max(baseDefinition.minWidth || 40, width);
      return definition;
    });
  }

  function captureScheduleWidths(tabulator) {
    const widths = {};
    const known = new Set(defaultTableColumns().map((column) => column.field));
    if (!tabulator) return widths;
    for (const column of tabulator.getColumns()) {
      const field = column.getField();
      if (!known.has(field)) continue;
      const width = Math.round(Number(column.getWidth()) || 0);
      if (width > 0) widths[field] = width;
    }
    return widths;
  }

  function captureScheduleLayout(tabulator) {
    const layout = { columns: [] };
    const known = new Set(defaultTableColumns().map((column) => column.field));
    if (!tabulator) return layout;
    for (const column of tabulator.getColumns()) {
      const field = column.getField();
      if (!known.has(field)) continue;
      const width = Math.round(Number(column.getWidth()) || 0);
      layout.columns.push({ field, width: width > 0 ? width : 0 });
    }
    return layout;
  }

  function persistScheduleColumns(columns, sorters = savedSorters) {
    const known = new Set(defaultTableColumns().map((column) => column.field));
    const snapshot = (columns || [])
      .filter((column) => known.has(column.field))
      .map((column) => ({
        field: column.field,
        width: Math.max(0, Math.round(Number(column.width) || 0)),
      }));
    const sorterSnapshot = normalizeSorters(sorters);
    savedColumns = snapshot;
    savedSorters = sorterSnapshot;
    saveChain = saveChain.then(async () => {
      try {
        await SaveScheduleListLayout({
          columns: snapshot,
          sorters: sorterSnapshot,
        });
      } catch (err) {
        console.error("Could not save schedule list layout:", err);
      }
    });
    return saveChain;
  }

  function persistScheduleSorters(sorters) {
    const snapshot = normalizeSorters(sorters);
    if (sortersEqual(savedSorters, snapshot)) return saveChain;
    return persistScheduleColumns(savedColumns, snapshot);
  }

  function handlePersistentLayoutChange(tabulator) {
    if (
      destroyed ||
      table !== tabulator ||
      desiredMode !== SCHEDULE_LIST_PERSISTENT
    ) {
      return;
    }
    const layout = captureScheduleLayout(tabulator);
    persistScheduleColumns(layout.columns);
  }

  function requestReconcile() {
    if (reconciling) return reconciling;
    let failed = false;
    reconciling = reconcileModes()
      .catch((err) => {
        failed = true;
        console.error("Could not switch schedule list mode:", err);
      })
      .finally(() => {
        reconciling = null;
        // If the mode changed while the previous reconciliation was
        // finishing, the reactive trigger may have joined that run. Start
        // another so the table always ends up in the latest mode.
        if (
          !failed &&
          !destroyed &&
          modeReady &&
          desiredMode &&
          appliedMode !== desiredMode
        ) {
          requestReconcile();
        }
      });
    return reconciling;
  }

  async function reconcileModes() {
    while (
      !destroyed &&
      modeReady &&
      desiredMode &&
      appliedMode !== desiredMode
    ) {
      const next = desiredMode;
      let fallbackWidths = null;

      if (appliedMode === SCHEDULE_LIST_PERSISTENT && table) {
        // Leaving Persistent mode keeps the field order and records the
        // current Persistent widths for a later return to Persistent mode.
        const layout = captureScheduleLayout(table);
        persistScheduleColumns(layout.columns);
      } else if (
        appliedMode === SCHEDULE_LIST_DYNAMIC &&
        next === SCHEDULE_LIST_PERSISTENT &&
        table
      ) {
        // Starting Persistent mode from Dynamic keeps the current widths as
        // the initial widths for columns without a saved Persistent width.
        fallbackWidths = captureScheduleWidths(table);
      }

      const rows = computeFilteredRows();
      const built = await buildTable(next, rows, fallbackWidths);
      if (!built) break;

      appliedMode = next;
      lastFilteredRows = rows;
      if (next === SCHEDULE_LIST_PERSISTENT) {
        // Ensure the initial Persistent layout (and any newly added columns)
        // is stored so it survives a restart.
        const layout = captureScheduleLayout(built);
        persistScheduleColumns(layout.columns);
      }
    }
  }

  async function handleRowClick(e, row) {
    const rowData = row.getData();
    const khz = parseFloat(rowData.khz);
    if (isNaN(khz)) {
      showError("Invalid frequency in row: " + rowData.khz);
      return;
    }
    // Anchor the view on this row immediately, even if tuning later fails,
    // so a rejected frequency doesn't throw the user back to the top.
    pinnedKhz = khz;
    try {
      // Tune the radio to the frequency in the clicked row's kHz column
      await SetFrequency(khz);
      // Re-read the frequency from the radio so the display reflects
      // what the rig actually accepted, not just what we asked for
      const actual = await GetCurrentFrequency();
      frequency = typeof actual === "string" ? parseFloat(actual) : actual;
      statusMessage = "Radio tuned to " + formatFrequency(frequency) + " kHz";
      errorMessage = "";
    } catch (err) {
      console.error("Set frequency error:", err);
      showError("Failed to set frequency: " + (err.message || String(err)));
    }
    // Re-apply the filters right away instead of waiting for the reactive
    // trigger: when tuning failed the radio frequency did not change, so
    // nothing else would refresh the pinned-row highlight. When tuning
    // succeeded the trigger fires as well; applyAllFilters() deduplicates.
    applyAllFilters();
  }

  async function buildTable(mode, rows, fallbackWidths) {
    const generation = ++tableGeneration;
    let restoringSort = true;

    if (table) {
      tableBuilt = false;
      try {
        table.destroy();
      } catch (err) {
        console.error("Error destroying previous schedule table:", err);
      }
      table = null;
      tabulatorInitialized = false;
    }

    if (!tableContainer) {
      console.error("Table container not found!");
      return null;
    }

    const persistent = mode === SCHEDULE_LIST_PERSISTENT;
    const tabulator = new Tabulator(tableContainer, {
      data: rows,
      layout: "fitColumns",
      // Hide columns instead of wrapping row content when the window is too
      // narrow. Persistent mode keeps the user's explicit widths instead.
      responsiveLayout: persistent ? false : "hide",
      // Only Persistent mode lets the user drag columns into a new order.
      movableColumns: persistent,
      height: "100%",
      columnDefaults: {
        resizable: false,
      },
      // Applied on every row render, so the pinned-row highlight survives the
      // full row rebuild that setData() performs when filters are re-applied.
      rowFormatter: (row) => {
        const el = row.getElement();
        const isPinned =
          pinnedKhz !== null && parseFloat(row.getData().khz) === pinnedKhz;
        el.classList.toggle("row-pinned", isPinned);
      },
      columns: buildScheduleColumns(mode, savedColumns, fallbackWidths),
    });

    table = tabulator;
    tableBuilt = false;
    tabulatorInitialized = true;

    let resolveBuilt;
    const built = new Promise((resolve) => {
      resolveBuilt = resolve;
    });

    // Tabulator 6 fires tableBuilt once the initial data has loaded and the
    // table is safe to drive. Filters requested during construction wait on
    // this event before calling setData().
    tabulator.on("tableBuilt", () => {
      if (table === tabulator) tableBuilt = true;
      resolveBuilt();
    });
    tabulator.on("columnMoved", () => {
      handlePersistentLayoutChange(tabulator);
    });
    tabulator.on("columnResized", () => {
      handlePersistentLayoutChange(tabulator);
    });
    tabulator.on("dataSorted", () => {
      if (restoringSort || destroyed || table !== tabulator) return;
      persistScheduleSorters(captureSorters(tabulator));
    });
    // Tabulator 5.x removed option-based event callbacks (rowClick: fn is
    // silently ignored). Events must be subscribed with table.on().
    tabulator.on("rowClick", handleRowClick);

    await built;
    if (destroyed || generation !== tableGeneration || table !== tabulator) {
      try {
        tabulator.destroy();
      } catch (err) {
        console.error("Error discarding stale schedule table:", err);
      }
      return null;
    }

    applyTableSorters(tabulator, savedSorters);
    restoringSort = false;
    return tabulator;
  }

  async function initTabulator(data) {
    console.log("Initializing Tabulator with data:", data.length, "records");
    if (tabulatorInitialized && table) {
      // Re-applying the filters is the caller's job; doing it here as well
      // would race the setData() above. Tabulator 6 may still be building, so
      // defer setData() until tableBuilt fires.
      waitForTableBuilt().then(() => {
        if (table) table.setData(data);
      });
      return;
    }

    const mode = normalizeScheduleListMode(desiredMode);
    desiredMode = mode;
    const built = await buildTable(mode, data, null);
    if (!built) return;
    appliedMode = mode;
    if (mode === SCHEDULE_LIST_PERSISTENT) {
      // Ensure the initial Persistent layout is stored so it survives a
      // restart.
      const layout = captureScheduleLayout(built);
      persistScheduleColumns(layout.columns);
    }
    if (!destroyed && desiredMode !== appliedMode) {
      requestReconcile();
    }
  }

  function handleResize() {
    if (table) {
      table.redraw(true);
    }
  }

  function formatFrequency(freq) {
    const num = typeof freq === "string" ? parseFloat(freq) : freq;
    if (isNaN(num)) return "0.000";
    return num.toFixed(3);
  }

  async function updateStatus() {
    try {
      const status = await GetRadioStatus();
      connected = status.connected;
      if (status.frequency !== undefined) {
        frequency =
          typeof status.frequency === "string"
            ? parseFloat(status.frequency)
            : status.frequency;
      }
      if (status.mode) mode = status.mode;
      statusMessage = connected ? "Connected to radio" : "Disconnected";
    } catch (error) {
      statusMessage = "Error getting status";
      console.error("Status error:", error);
    }
  }

  // Loads every saved list and returns the rows combined. Assigning the result
  // to allData is the caller's job, so exactly one assignment per import drives
  // the reactive re-filter.
  async function combineLists() {
    try {
      console.log("Loading existing data...");
      const [eibiData, aokiData, hfccData] = await Promise.all([
        LoadEIBIList().catch(() => []),
        LoadAokiList().catch(() => []),
        LoadHfccList().catch(() => []),
      ]);

      const combined = [
        ...(eibiData || []),
        ...(aokiData || []),
        ...(hfccData || []),
      ];
      // Sort by frequency so the grid reads in tuning order instead of in
      // source-block order (EiBi, then Aoki, then HFCC). kHz arrives as a
      // string, so compare numerically; rows with an unparseable frequency
      // sort last. Ties fall back to start time so the schedule order reads
      // naturally, and otherwise keep their combined order (the sort is
      // stable).
      combined.sort((a, b) => {
        const fa = parseFloat(a.khz);
        const fb = parseFloat(b.khz);
        const na = isNaN(fa);
        const nb = isNaN(fb);
        if (na !== nb) {
          return na ? 1 : -1;
        }
        if (!na && fa !== fb) {
          return fa - fb;
        }
        const ta = String(a.startTime ?? "");
        const tb = String(b.startTime ?? "");
        if (ta !== tb) {
          return ta < tb ? -1 : 1;
        }
        return 0;
      });
      console.log("Combined data loaded:", combined.length, "records");
      return combined;
    } catch (error) {
      console.error("Error combining lists:", error);
      showError("Failed to load combined data");
      return [];
    }
  }

  // Applies the current theme by toggling the palette classes on the document
  // root: Blue Mode is the absence of both classes, dark and light add theirs.
  // The CSS variables in theme.css do the rest.
  function applyTheme(theme) {
    const root = document.documentElement;
    const light = theme === "light";
    const dark = theme === "dark";
    root.classList.toggle("theme-light", light);
    root.classList.toggle("theme-dark", dark);
    root.style.colorScheme = light ? "light" : "dark";
    try {
      localStorage.setItem("frequency-browser-theme", light ? "light" : dark ? "dark" : "blue");
    } catch (e) {
      // localStorage is only a best-effort pre-paint hint.
    }
  }

  onMount(() => {
    console.log("Component mounting...");
    if (hasMounted) return;
    hasMounted = true;

    // Start UTC clock
    updateUTCTime();
    timeInterval = setInterval(updateUTCTime, 1000);

    (async () => {
      try {
        // Apply the persisted theme before anything else paints.
        try {
          const settings = await GetSettings();
          applyTheme(settings ? settings.theme : null);
          // Restore the persisted filter modes before the grid is built so
          // they take effect on the first render instead of defaulting.
          if (settings) {
            if (settings.frequencyFilterMode) {
              frequencyFilterMode = settings.frequencyFilterMode;
            }
            if (settings.currentTimeFilter) {
              currentTimeFilter = settings.currentTimeFilter;
            }
            restrictFrequency = settings.restrictFrequency ?? false;
          }
        } catch (themeErr) {
          console.warn("Could not load theme:", themeErr);
        }

        // Load the persisted schedule layout and column mode before the grid
        // is built so the first render already uses the saved layout.
        try {
          const layout = await GetScheduleListLayout();
          savedColumns = Array.isArray(layout?.columns)
            ? layout.columns.map((column) => ({
                field: String(column?.field || "").trim(),
                width: Math.max(0, Math.round(Number(column?.width) || 0)),
              }))
            : [];
          savedSorters = normalizeSorters(layout?.sorters);
        } catch (layoutErr) {
          console.warn("Could not load schedule list layout:", layoutErr);
          savedColumns = [];
          savedSorters = [];
        }
        desiredMode = normalizeScheduleListMode(await loadScheduleListMode());
        modeReady = true;
        // Seed a persisted manual session immediately so the input is usable
        // while the radio probes run. After the radio frequency arrives, update
        // that seed only if the user has not already typed something.
        if (frequencyFilterMode === "manual") {
          enterManualFrequencyMode();
        }
        await updateStatus();
        await updateFrequencyFromRadio();
        if (frequencyFilterMode === "manual" && !manualFrequencyUserEdited) {
          enterManualFrequencyMode({ focus: false });
        }
        // Learn the rig's tuning range before filtering so unreadable
        // frequencies never appear in the table.
        await loadRigRange();
        allData = await combineLists();
        console.log("Existing data loaded:", allData.length, "records");
        if (allData.length > 0) {
          // Filter before building the grid: constructing Tabulator with the
          // full data and then calling setData() loses the race against its
          // own initial load, which would leave the selected filters inactive.
          const initialRows = computeFilteredRows();
          lastFilteredRows = initialRows;
          initTabulator(initialRows);
          console.log(
            `Startup filters (freq ${frequencyFilterMode}, time ${currentTimeFilter}): ` +
              `${allData.length} -> ${initialRows.length} records`,
          );
          showSuccess(`Loaded ${allData.length} records from all sources`);
        } else {
          allData = [];
          initTabulator([]);
        }
      } catch (err) {
        console.error("Error loading existing data:", err);
        allData = [];
        initTabulator([]);
      }
      await updateStatus();
    })();

    // In v3 the callback receives a WailsEvent object whose payload is on
    // .data (v2 passed the payload directly), and On() returns an unsubscribe
    // function so the listeners can be detached in the cleanup below.
    const unsubFrequency = Events.On("frequencyUpdate", (ev) => {
      const newFrequency = ev.data;
      if (!manualFrequency) {
        frequency =
          typeof newFrequency === "string"
            ? parseFloat(newFrequency)
            : newFrequency;
      }
    });

    const unsubMode = Events.On("modeUpdate", (ev) => {
      mode = ev.data;
    });

    const unsubConnection = Events.On("connectionStatus", (ev) => {
      const isConnected = ev.data;
      const wasConnected = connected;
      connected = isConnected;
      statusMessage = isConnected ? "Connected to radio" : "Disconnected";
      if (isConnected && !wasConnected) {
        (async () => {
          await updateFrequencyFromRadio();
          await loadRigRange();
          applyAllFilters();
        })();
      }
    });

    const unsubTheme = Events.On("themeChanged", (ev) => {
      applyTheme(ev.data);
    });

    const unsubRestrict = Events.On("restrictFrequencyChanged", (ev) => {
      restrictFrequency = ev.data;
    });

    const unsubScheduleListMode = Events.On(
      "scheduleListModeChanged",
      (ev) => {
        setScheduleListMode(ev.data);
      },
    );

    // The Settings window restarted the rigctld daemon with new options (a
    // different rig, serial parameters or polling interval), so re-read the
    // rig: its frequency, mode and tuning range may all have changed.
    const unsubRadio = Events.On("radioRestarted", async () => {
      await updateStatus();
      await updateFrequencyFromRadio();
      await loadRigRange();
      applyAllFilters();
    });

    window.addEventListener("resize", handleResize);

    return () => {
      destroyed = true;
      tableGeneration++;
      clearInterval(timeInterval);
      window.removeEventListener("resize", handleResize);
      unsubFrequency();
      unsubMode();
      unsubConnection();
      unsubTheme();
      unsubRestrict();
      unsubRadio();
      unsubScheduleListMode();
      clearManualInputDebounce();
      if (table) {
        table.destroy();
        table = null;
        tabulatorInitialized = false;
        tableBuilt = false;
      }
    };
  });

  function updateUTCTime() {
    // When the user is running a manual time filter, the live clock is
    // frozen so the chosen time stays in effect.
    if (manualTimeMode) return;
    const now = new Date();
    const hours = now.getUTCHours().toString().padStart(2, "0");
    const minutes = now.getUTCMinutes().toString().padStart(2, "0");
    currentUTCTime = hours + minutes;
  }

  function handleManualTimeInput(event) {
    const input = event.target.value;
    const filteredInput = input.replace(/[^0-9]/g, "");
    manualTimeInput = filteredInput.slice(0, 4);
    event.target.value = manualTimeInput;
    // The consolidated reactive trigger re-filters as this changes.
  }

  function handleManualTimeKeypress(event) {
    // Allow only numbers and navigation keys
    if (
      !/[0-9]/.test(event.key) &&
      event.key !== "Enter" &&
      event.key !== "Backspace" &&
      event.key !== "Delete" &&
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Tab"
    ) {
      event.preventDefault();
    }

    // Handle Enter key to apply manual time
    if (event.key === "Enter") {
      applyManualTime();
    }
  }

  function applyManualTime() {
    if (manualTimeInput.length === 4) {
      try {
        const hours = parseInt(manualTimeInput.substring(0, 2), 10);
        const minutes = parseInt(manualTimeInput.substring(2, 4), 10);

        if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
          currentUTCTime = manualTimeInput;
          statusMessage = "Manual time applied successfully";
        } else {
          statusMessage = "Invalid time format (HHMM)";
        }
      } catch (error) {
        statusMessage = "Invalid time input";
        console.error("Time input error:", error);
      }
    }
  }

  function handleTimeFilterChange(event) {
    console.log("Time filter change event:", event);
    const filterType = event.target.value;
    const wasManual = currentTimeFilter === "manual";
    currentTimeFilter = filterType;
    void SaveFilterOptions(frequencyFilterMode, currentTimeFilter);

    if (filterType === "manual") {
      // Initialize with current time if manualTimeInput is empty
      if (!manualTimeInput) {
        manualTimeInput = currentUTCTime;
      }
      showManualTimeInput = true;
      manualTimeMode = true;
      
      // Use requestAnimationFrame for better timing
      requestAnimationFrame(() => {
        const manualTimeInputEl = document.getElementById("manual-time-input");
        if (manualTimeInputEl) {
          manualTimeInputEl.focus();
          manualTimeInputEl.select();
        }
      });
    } else {
      showManualTimeInput = false;
      manualTimeMode = false;
      // Leaving manual time mode: resync the clock to the real current time.
      if (wasManual) {
        updateUTCTime();
      }
    }
    
    console.log("Time filter changed to:", filterType, "showManualTimeInput:", showManualTimeInput);
  }

  async function focusManualFrequencyInput() {
    await tick();
    // A hidden window pauses requestAnimationFrame; bail out instead of
    // focusing later when it happens to become visible.
    if (document.visibilityState !== "visible") return;
    // Let the browser finish handling the click that changed the radio, so its
    // default focus handling does not immediately take focus back from the
    // newly mounted manual input.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    // Do not steal focus if the user changed away from manual mode in the
    // meantime (or the component was torn down).
    if (
      document.visibilityState !== "visible" ||
      frequencyFilterMode !== "manual" ||
      !manualFrequencyInput
    ) {
      return;
    }
    manualFrequencyInput.focus();
    manualFrequencyInput.select();
  }

  function enterManualFrequencyMode({ focus = true } = {}) {
    // Seed the editable value from the radio's current frequency once, and
    // publish it immediately so switching into manual mode filters right away.
    // Typing must not re-run this: the input is the source of truth while in
    // manual mode.
    manualFrequencyUserEdited = false;
    clearManualInputDebounce();
    const initial = formatFrequency(frequency);
    editableFrequency = initial;
    debouncedEditableFrequency = initial;
    if (focus) void focusManualFrequencyInput();
  }

  async function handleFrequencyFilterChange(mode) {
    const wasManual = frequencyFilterMode === "manual";
    const changeSeq = ++frequencyFilterChangeSeq;
    // The consolidated reactive trigger re-filters when the mode changes.
    frequencyFilterMode = mode;
    void SaveFilterOptions(frequencyFilterMode, currentTimeFilter);
    if (mode === "manual" && !wasManual) {
      enterManualFrequencyMode();
    } else if (wasManual && mode !== "manual") {
      manualFrequencyUserEdited = false;
      clearManualInputDebounce();
      // Leaving manual frequency mode: sync the display to the radio's actual
      // frequency so the grid reflects the rig rather than the last manual
      // entry. Ignore the result if the user changed modes again meanwhile.
      if (await radioReady()) {
        try {
          const currentFreq = await GetCurrentFrequency();
          if (changeSeq !== frequencyFilterChangeSeq) return;
          if (currentFreq !== undefined) {
            frequency =
              typeof currentFreq === "string"
                ? parseFloat(currentFreq)
                : currentFreq;
          }
        } catch (error) {
          console.error("Failed to restore frequency from radio:", error);
        }
      }
    }
  }
  
  async function updateFrequencyFromRadio() {
    if (!(await radioReady())) return;
    try {
      const currentFreq = await GetCurrentFrequency();
      if (currentFreq !== undefined) {
        frequency =
          typeof currentFreq === "string"
            ? parseFloat(currentFreq)
            : currentFreq;
      }
    } catch (error) {
      console.error("Error getting current frequency:", error);
      statusMessage = "Failed to get current frequency from radio";
    }
  }

  // Manual mode only toggles the visibility/freeze flags; initializing the
  // editable value lives in enterManualFrequencyMode so typing is not reset
  // by a reactive dependency on editableFrequency.
  $: {
    const isManual = frequencyFilterMode === "manual";
    manualFrequency = isManual;
    showManualInput = isManual;
  }

  // Any message shown at the bottom of the window disappears after a few
  // seconds, after which the grid reflows into the freed space. The countdown
  // is armed directly by the showError/showSuccess helpers at every assignment
  // instead of by a derived reactive statement watching the combined message
  // text; failures keep the longer countdown so an error is not missed.
  function showError(text) {
    errorMessage = text;
    armMessageTimeout(true);
  }

  function showSuccess(text) {
    successMessage = text;
    armMessageTimeout(false);
  }

  // (Re)starts the countdown that removes the current message.
  function armMessageTimeout(isError) {
    if (messageTimer !== null) {
      clearTimeout(messageTimer);
      messageTimer = null;
    }
    messageTimer = setTimeout(
      clearMessages,
      isError ? ERROR_TIMEOUT_MS : MESSAGE_TIMEOUT_MS,
    );
  }

  // The UTC clock updates every second, but the time filters only change their
  // result when the minute turns. Deriving a stable per-minute value keeps the
  // trigger below from re-filtering the grid once per second.
  $: currentMinute = currentUTCTime.substring(0, 3);

  // Follow Settings changes to the schedule list mode without a restart.
  $: if (
    modeReady &&
    !destroyed &&
    $scheduleListMode !== desiredMode
  ) {
    desiredMode = normalizeScheduleListMode($scheduleListMode);
    if (appliedMode) requestReconcile();
  }

  // The single reactive trigger for re-filtering the grid. Every input the
  // filters read is referenced in the block so Svelte re-runs it when that
  // input changes; redundant firings (several inputs changing at once) are
  // cheap because applyAllFilters() skips the row rebuild when the filtered
  // result is unchanged.
  $: {
    allData;
    rigMinKhz;
    rigMaxKhz;
    restrictFrequency;
    frequencyFilterMode;
    frequency;
    debouncedEditableFrequency;
    currentTimeFilter;
    currentMinute;
    manualTimeInput;

    if (table) {
      applyAllFilters();
    }
  }
</script>

<main>
  <div class="header form-container">
    <div class="frequency-box">
      <label class="frequency-label" for="radio-input">Frequency</label>
      <div class="frequency-display-container">
        <input
          id="radio-input"
          type="text"
          class="radio-input"
          maxlength="10"
          placeholder="Frequency"
          readonly
          value={formatFrequency(frequency)}
        />
        {#if showManualInput}
          <input
            id="manual-frequency-input"
            type="text"
            class="manual-frequency-input"
            maxlength="10"
            bind:this={manualFrequencyInput}
            value={editableFrequency}
            oninput={handleManualInput}
            onkeydown={handleManualKeypress}
          />
        {/if}
      </div>
      <div class="frequency-options">
        <div class="radio-buttons">
          <label class="radio-option">
            <input
              type="radio"
              name="frequencyFilter"
              value="exact"
              checked={frequencyFilterMode === "exact"}
              onchange={() => handleFrequencyFilterChange("exact")}
            />
            <span>Exact</span>
          </label>
          <label class="radio-option">
            <input
              type="radio"
              name="frequencyFilter"
              value="near"
              checked={frequencyFilterMode === "near"}
              onchange={() => handleFrequencyFilterChange("near")}
            />
            <span>Near</span>
          </label>
          <label class="radio-option">
            <input
              type="radio"
              name="frequencyFilter"
              value="all"
              checked={frequencyFilterMode === "all"}
              onchange={() => handleFrequencyFilterChange("all")}
            />
            <span>All</span>
          </label>
          <label class="radio-option">
            <input
              type="radio"
              name="frequencyFilter"
              value="manual"
              checked={frequencyFilterMode === "manual"}
              onchange={() => handleFrequencyFilterChange("manual")}
            />
            <span>Manual</span>
          </label>
        </div>
      </div>
    </div>

    <div class="frequency-box time-control-box">
      <label class="time-label" for="utc-time-display">Time</label>
      <div class="time-display-container">
        <input
          id="utc-time-display"
          type="text"
          class="utc-time-display"
          maxlength="4"
          placeholder="0000"
          readonly
          value={currentUTCTime}
        />
        {#if showManualTimeInput}
          <input
            id="manual-time-input"
            type="text"
            class="manual-time-input"
            maxlength="4"
            value={manualTimeInput}
            oninput={handleManualTimeInput}
            onkeydown={handleManualTimeKeypress}
          />
        {/if}
      </div>
      <div class="radio-buttons">
        <label class="radio-option">
          <input
            type="radio"
            name="timeFilter"
            value="now"
            checked={currentTimeFilter === "now"}
            onchange={handleTimeFilterChange}
          />
          <span>Now</span>
        </label>
        <label class="radio-option">
          <input
            type="radio"
            name="timeFilter"
            value="soon"
            checked={currentTimeFilter === "soon"}
            onchange={handleTimeFilterChange}
          />
          <span>Soon</span>
        </label>
        <label class="radio-option">
          <input
            type="radio"
            name="timeFilter"
            value="all"
            checked={currentTimeFilter === "all"}
            onchange={handleTimeFilterChange}
          />
          <span>All</span>
        </label>
        <label class="radio-option">
          <input
            type="radio"
            name="timeFilter"
            value="manual"
            checked={currentTimeFilter === "manual"}
            onchange={handleTimeFilterChange}
          />
          <span>Manual</span>
        </label>
      </div>
    </div>

  </div>

  <div class="table-container" bind:this={tableContainer}>
    {#if !tabulatorInitialized}
      <div class="loading-message">Loading table data...</div>
    {/if}
  </div>

  {#if errorMessage}
    <div class="error">{errorMessage}</div>
  {/if}

  {#if successMessage}
    <div class="success">{successMessage}</div>
  {/if}

  {#if debugInfo}
    <div class="debug">{debugInfo}</div>
  {/if}
</main>

<style>
  .debug {
    color: var(--fg-muted);
    background-color: var(--bg-panel);
    border-left: 4px solid var(--border-strong);
    border-radius: 4px;
    font-family: monospace;
    font-size: 0.8rem;
    overflow-x: auto;
    padding: 8px 10px;
  }

  .error {
    color: var(--danger);
    background-color: var(--bg-panel);
    border-left: 4px solid var(--danger);
    border-radius: 4px;
    font-weight: bold;
    padding: 8px 10px;
  }

  .frequency-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    background-color: var(--bg-alt);
    border: 2px solid var(--accent);
    border-radius: 10px;
    box-shadow: 0 6px 12px rgba(0, 0, 0, 0.3);
    color: var(--fg);
    min-width: 220px;
    padding: 8px 10px;
    position: relative;
  }

  .frequency-box .radio-buttons {
    display: flex !important;
    flex-wrap: nowrap;
    gap: 6px;
    justify-content: center;
  }

  .frequency-display-container {
    position: relative;
    width: 100%;
    display: flex;
    justify-content: center;
  }

  .frequency-label,
  .time-label {
    border-bottom: 1px solid var(--border-strong);
    color: var(--accent);
    display: block;
    font-size: 0.8rem;
    font-weight: 400;
    padding-bottom: 4px;
    text-align: center;
    width: 100%;
  }

  .frequency-options {
    display: flex;
    justify-content: center;
    width: 100%;
  }

  .frequency-options .radio-option {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8rem;
    white-space: nowrap;
  }

  .header {
    display: flex;
    align-items: stretch;
    gap: 10px;
    padding: 0;
    flex-shrink: 0;
  }

  .loading-message {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    color: var(--fg-dim);
    font-style: italic;
  }

  main {
    display: flex;
    flex-direction: column;
    gap: 8px;
    height: 100vh;
    padding: 10px;
    font-family: inherit;
  }

  .manual-frequency-input,
  .manual-time-input {
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    text-align: center;
    z-index: 10;
  }

  .manual-frequency-input {
    width: 120px;
  }

  .manual-time-input {
    width: 80px;
  }

  .radio-buttons {
    display: flex !important;
    flex-wrap: nowrap;
    gap: 8px;
    justify-content: center;
  }

  .radio-input,
  .utc-time-display,
  .manual-frequency-input,
  .manual-time-input {
    font-family: monospace;
    font-size: 18px;
    font-weight: bold;
    height: auto;
    text-align: center;
  }

  .radio-input {
    width: 120px;
    cursor: not-allowed;
  }

  .radio-option {
    white-space: nowrap;
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8rem;
  }

  .radio-option span {
    color: var(--accent);
    font-weight: 400;
  }

  .success {
    color: var(--success-fg);
    background-color: var(--bg-panel);
    border-left: 4px solid var(--success);
    border-radius: 4px;
    font-weight: bold;
    padding: 8px 10px;
  }

  .table-container {
    flex: 1;
    background-color: var(--bg-alt);
    border: 2px solid var(--accent);
    border-radius: 10px;
    box-shadow: 0 6px 12px rgba(0, 0, 0, 0.3);
    overflow: hidden;
    min-height: 300px;
    position: relative;
  }

  .time-control-box .radio-buttons {
    display: flex !important;
    flex-wrap: nowrap !important;
    gap: 6px;
    justify-content: center;
  }

  .time-control-box .radio-option {
    white-space: nowrap;
    font-size: 0.8rem;
  }

  .time-display-container {
    position: relative;
    width: 100%;
    display: flex;
    justify-content: center;
    margin-bottom: 2px;
  }

  .utc-time-display {
    width: 80px;
    cursor: not-allowed;
  }

  :global(*) {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  :global(html, body) {
    height: 100%;
    overflow: hidden;
  }

  :global(.tabulator) {
    height: 100% !important;
    background: transparent;
    border: none;
    border-radius: 6px;
    color: var(--fg);
    font-size: 0.8rem;
  }

  :global(.tabulator .tabulator-tableholder) {
    height: calc(100% - 40px) !important;
    background: transparent;
  }

  /* Header row: header surface with bold text. */
  :global(.tabulator .tabulator-header) {
    background: var(--bg-header);
    color: var(--fg);
    font-weight: 600;
    border: none;
  }

  :global(.tabulator .tabulator-header .tabulator-col) {
    background: var(--bg-header);
    border-right: 1px solid var(--border);
  }

  :global(.tabulator .tabulator-header .tabulator-col .tabulator-col-content) {
    color: var(--fg);
  }

  :global(.tabulator .tabulator-header .tabulator-col:hover),
  :global(.tabulator .tabulator-header .tabulator-col.tabulator-sortable:not(.tabulator-col-group):hover),
  :global(.tabulator .tabulator-header .tabulator-col.tabulator-sortable.tabulator-col-sorter-element:hover) {
    background: var(--bg-panel) !important;
    color: var(--fg);
  }

  :global(.tabulator .tabulator-header .tabulator-col:hover .tabulator-col-content),
  :global(.tabulator .tabulator-header .tabulator-col.tabulator-sortable:not(.tabulator-col-group):hover .tabulator-col-content),
  :global(.tabulator .tabulator-header .tabulator-col.tabulator-sortable.tabulator-col-sorter-element:hover .tabulator-col-content) {
    color: var(--fg);
  }

  /* Column header filter boxes. */
  :global(.tabulator .tabulator-header .tabulator-col .tabulator-header-filter input) {
    background-color: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 4px;
    font-size: 0.8rem;
    height: 1.4rem;
    padding: 2px 7px;
    transition: all 0.3s;
  }

  :global(.tabulator .tabulator-header .tabulator-col .tabulator-header-filter input:focus) {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 2px rgba(0, 217, 255, 0.2);
  }

  :global(.tabulator .tabulator-header .tabulator-col .tabulator-header-filter input::placeholder) {
    color: var(--fg-dim);
  }

  /* Detail records. */
  :global(.tabulator .tabulator-row) {
    background-color: var(--bg-alt);
    color: var(--fg);
    border-bottom: 1px solid var(--border);
    height: 25px;
    min-height: 25px;
  }

  :global(.tabulator .tabulator-row.tabulator-row-even) {
    background-color: var(--bg-hover);
  }

  :global(.tabulator .tabulator-row:hover),
  :global(.tabulator .tabulator-row.tabulator-selectable:hover) {
    background-color: var(--bg-panel);
  }

  :global(.tabulator .tabulator-row .tabulator-cell) {
    background-color: transparent;
    color: var(--fg);
    border-right: 1px solid var(--border);
    line-height: 1.2;
    padding: 2px 8px;
    vertical-align: middle;
  }

  :global(.tabulator .tabulator-row.tabulator-selected) {
    background-color: var(--bg-panel);
    box-shadow: inset 3px 0 0 var(--accent);
  }

  /* Row the user last clicked: keep it visually anchored across refilters */
  :global(.tabulator .tabulator-row.row-pinned) {
    background-color: var(--bg-panel) !important;
    color: var(--fg) !important;
    box-shadow: inset 3px 0 0 var(--accent);
  }

  :global(.tabulator .tabulator-row.row-pinned .tabulator-cell) {
    background-color: transparent;
    color: var(--fg);
  }
</style>
