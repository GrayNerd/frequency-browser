import { render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.svelte";
import {
  GetCurrentFrequency,
  resetWailsBindingsMock,
  wailsMock,
} from "../test/mocks/wailsBindings.js";
import { resetWailsRuntimeMock } from "../test/mocks/wailsRuntime.js";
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
});
