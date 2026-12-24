import { waitFor } from "@testing-library/svelte";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import settingsHtml from "../settings.html?raw";
import * as bindings from "../test/mocks/wailsBindings.js";
import * as runtime from "../test/mocks/wailsRuntime.js";

let button;

beforeAll(async () => {
  const parsed = new DOMParser().parseFromString(settingsHtml, "text/html");
  document.body.innerHTML = parsed.body.innerHTML;
  localStorage.clear();

  runtime.resetWailsRuntimeMock();
  bindings.resetWailsBindingsMock();

  await import("./settings.js");
  await waitFor(() => {
    expect(runtime.Events.Emit).toHaveBeenCalledWith(
      "settingsState",
      expect.anything(),
    );
  });
  button = document.getElementById("test-connection");
});

beforeEach(() => {
  runtime.resetWailsRuntimeMock();
  bindings.resetWailsBindingsMock();
  button.classList.remove("test-ok", "test-fail");
});

describe("Settings CAT control test", () => {
  it("turns the Test button green when the radio answers", async () => {
    bindings.TestConnection.mockResolvedValueOnce(true);
    expect(button).toHaveTextContent("Test");

    button.click();
    await waitFor(() => expect(button).toHaveClass("test-ok"));
    expect(button).not.toHaveClass("test-fail");
  });

  it("tests the values currently shown in the Radio form", async () => {
    bindings.TestConnection.mockResolvedValueOnce(true);
    document.getElementById("baud-rate").value = "9600";

    button.click();
    await waitFor(() => expect(button).toHaveClass("test-ok"));
    expect(bindings.TestConnection).toHaveBeenCalledWith(
      expect.objectContaining({ baudRate: 9600 }),
    );
    document.getElementById("baud-rate").value = "19200";
  });

  it("turns the Test button red when the connection fails", async () => {
    bindings.TestConnection.mockResolvedValueOnce(false);

    button.click();
    await waitFor(() => expect(button).toHaveClass("test-fail"));
    expect(button).not.toHaveClass("test-ok");
  });

  it("clears the previous result message before testing again", async () => {
    const message = document.getElementById("message");
    let resolveTest;
    bindings.TestConnection.mockResolvedValueOnce(true);
    button.click();
    await waitFor(() => expect(button).toHaveClass("test-ok"));
    expect(message).toHaveTextContent("CAT control test successful");

    bindings.TestConnection.mockImplementationOnce(
      () => new Promise((resolve) => { resolveTest = resolve; }),
    );
    button.click();
    expect(message).toHaveTextContent("");
    expect(button).not.toHaveClass("test-ok");
    expect(button).not.toHaveClass("test-fail");

    resolveTest(false);
    await waitFor(() => expect(button).toHaveClass("test-fail"));
    expect(message).toHaveTextContent("CAT control test failed");
  });

  it("turns the Test button red when the test throws", async () => {
    bindings.TestConnection.mockRejectedValueOnce(new Error("timed out"));

    button.click();
    await waitFor(() => expect(button).toHaveClass("test-fail"));
    expect(button.title).toContain("timed out");
  });

  it("clears the test colour when a CAT field changes", async () => {
    bindings.TestConnection.mockResolvedValueOnce(true);
    button.click();
    await waitFor(() => expect(button).toHaveClass("test-ok"));

    document.getElementById("baud-rate").dispatchEvent(new Event("change"));
    expect(button).not.toHaveClass("test-ok");
    expect(button).not.toHaveClass("test-fail");
  });
});
