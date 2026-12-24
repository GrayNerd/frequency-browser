import { render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.svelte";
import {
  GetCurrentFrequency,
  SaveScheduleListLayout,
  resetWailsBindingsMock,
  wailsMock,
} from "../test/mocks/wailsBindings.js";
import {
  Events,
  resetWailsRuntimeMock,
} from "../test/mocks/wailsRuntime.js";
import {
  getTabulatorInstances,
  resetTabulatorMock,
} from "../test/mocks/tabulator.js";

function currentRows() {
  const instances = getTabulatorInstances();
  expect(instances).toHaveLength(1);
  return instances[0].getData();
}

async function waitForTable() {
  await waitFor(() => {
    expect(getTabulatorInstances()).toHaveLength(1);
  });
  return getTabulatorInstances()[0];
}

describe("App frequency filters", () => {
  beforeEach(() => {
    resetWailsBindingsMock();
    resetWailsRuntimeMock();
    resetTabulatorMock();
  });

  it("keeps the typed value in manual frequency mode and filters the grid", async () => {
    const user = userEvent.setup();
    render(App);
    await waitForTable();
    expect(currentRows()).toHaveLength(2);

    const manualFrequencyRadio = screen.getAllByRole("radio", {
      name: "Manual",
    })[0];
    await user.click(manualFrequencyRadio);

    const input = document.getElementById("manual-frequency-input");
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("17790.000");
    await waitFor(() => expect(input).toHaveFocus());

    await user.clear(input);
    await user.type(input, "9710");

    expect(input).toHaveValue("9710");
    await waitFor(() => {
      expect(currentRows().map((row) => row.khz)).toEqual(["9710"]);
    });
    expect(input).toHaveValue("9710");
  });

  it("sorts kHz, start and end times numerically", async () => {
    render(App);
    const table = await waitForTable();
    const sorters = Object.fromEntries(
      table.getColumns().map((column) => [column.field, column.sorter]),
    );

    expect(sorters.khz).toBe("number");
    expect(sorters.startTime).toBe("number");
    expect(sorters.endTime).toBe("number");
  });

  it("does not overwrite typed manual frequency when the startup radio read finishes", async () => {
    wailsMock.settings.frequencyFilterMode = "manual";
    let resolveFrequency;
    const pendingFrequency = new Promise((resolve) => {
      resolveFrequency = resolve;
    });
    vi.mocked(GetCurrentFrequency).mockImplementationOnce(
      () => pendingFrequency,
    );

    const user = userEvent.setup();
    render(App);

    const input = await waitFor(() => {
      const element = document.getElementById("manual-frequency-input");
      expect(element).toBeInTheDocument();
      return element;
    });
    // Wait for the deferred focus/select from entering manual mode to finish,
    // otherwise it can select text midway through typing.
    await waitFor(() => expect(input).toHaveFocus());

    await user.clear(input);
    await user.type(input, "9710");
    expect(input).toHaveValue("9710");

    resolveFrequency(17790);
    await waitForTable();

    expect(input).toHaveValue("9710");
    await waitFor(() => {
      expect(currentRows().map((row) => row.khz)).toEqual(["9710"]);
    });
  });

  it("starts in Dynamic layout with locked, fitted columns", async () => {
    render(App);
    const table = await waitForTable();

    expect(table.options.layout).toBe("fitColumns");
    expect(table.options.responsiveLayout).toBe("hide");
    expect(table.options.movableColumns).toBe(false);
    expect(table.options.columnDefaults.resizable).toBe(false);
    expect(table.getColumns().every((column) => !column.resizable)).toBe(true);
  });

  it("restores a Persistent layout, widths and sort order", async () => {
    wailsMock.settings.scheduleListMode = "persistent";
    wailsMock.scheduleLayout = {
      columns: [
        { field: "station", width: 180 },
        { field: "khz", width: 95 },
      ],
      sorters: [{ field: "khz", dir: "desc" }],
    };

    render(App);
    const table = await waitForTable();

    expect(table.options.layout).toBe("fitColumns");
    expect(table.options.responsiveLayout).toBe(false);
    expect(table.options.movableColumns).toBe(true);
    expect(table.getColumns().slice(0, 2).map((column) => column.field)).toEqual(
      ["station", "khz"],
    );
    expect(table.getColumn("station").width).toBe(180);
    expect(table.getColumn("khz").width).toBe(95);
    expect(table.getColumn("station").resizable).toBe(true);
    await waitFor(() => {
      expect(table.getSorters()).toEqual([{ field: "khz", dir: "desc" }]);
    });
  });

  it("restores persisted sorters in Dynamic mode like Persistent mode", async () => {
    wailsMock.scheduleLayout.sorters = [{ field: "khz", dir: "desc" }];

    render(App);
    const table = await waitForTable();

    await waitFor(() => {
      expect(table.getSorters()).toEqual([{ field: "khz", dir: "desc" }]);
    });
    expect(table.options.movableColumns).toBe(false);
  });

  it("switches between Dynamic and Persistent layouts on a mode event", async () => {
    render(App);
    const dynamicTable = await waitForTable();
    expect(dynamicTable.options.movableColumns).toBe(false);

    Events.Emit("scheduleListModeChanged", "persistent");
    await waitFor(() => {
      expect(getTabulatorInstances()).toHaveLength(1);
      expect(getTabulatorInstances()[0]).not.toBe(dynamicTable);
      expect(getTabulatorInstances()[0].options.movableColumns).toBe(true);
    });

    const persistentTable = getTabulatorInstances()[0];
    expect(persistentTable.options.responsiveLayout).toBe(false);
    expect(persistentTable.getColumns().every((column) => column.resizable)).toBe(
      true,
    );

    Events.Emit("scheduleListModeChanged", "dynamic");
    await waitFor(() => {
      expect(getTabulatorInstances()).toHaveLength(1);
      expect(getTabulatorInstances()[0]).not.toBe(persistentTable);
      expect(getTabulatorInstances()[0].options.movableColumns).toBe(false);
    });

    const nextDynamic = getTabulatorInstances()[0];
    expect(nextDynamic.options.responsiveLayout).toBe("hide");
    expect(nextDynamic.getColumn("station").width).toBeUndefined();
  });

  it("persists reordered/resized columns and sorters in Persistent mode", async () => {
    wailsMock.settings.scheduleListMode = "persistent";

    render(App);
    const table = await waitForTable();
    await waitFor(() => {
      expect(SaveScheduleListLayout).toHaveBeenCalled();
    });

    // Move Station to the front and widen it, as Tabulator would after a drag
    // and resize.
    const station = table.getColumn("station");
    table.columns = [
      station,
      ...table.columns.filter((column) => column.field !== "station"),
    ];
    station.width = 210;
    table.trigger("columnMoved", station);
    await waitFor(() => {
      expect(wailsMock.scheduleLayout.columns[0]).toEqual({
        field: "station",
        width: 210,
      });
    });

    table.setSort([{ column: "station", dir: "desc" }]);
    await waitFor(() => {
      expect(wailsMock.scheduleLayout.sorters).toEqual([
        { field: "station", dir: "desc" },
      ]);
    });
    expect(wailsMock.scheduleLayout.columns[0]).toEqual({
      field: "station",
      width: 210,
    });
  });

  it("persists sorters chosen in Dynamic mode without saving its fitted widths", async () => {
    render(App);
    const table = await waitForTable();
    await waitFor(() => expect(table.built).toBe(true));
    await Promise.resolve();
    SaveScheduleListLayout.mockClear();

    table.setSort([{ column: "startTime", dir: "asc" }]);
    await waitFor(() => {
      expect(wailsMock.scheduleLayout.sorters).toEqual([
        { field: "startTime", dir: "asc" },
      ]);
    });
    expect(SaveScheduleListLayout).toHaveBeenCalledTimes(1);
    expect(wailsMock.scheduleLayout.columns).toEqual([]);
  });
});
