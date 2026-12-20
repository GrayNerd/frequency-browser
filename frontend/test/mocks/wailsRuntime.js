import { vi } from "vitest";

const handlers = new Map();

const onImpl = (event, callback) => {
  if (!handlers.has(event)) {
    handlers.set(event, new Set());
  }
  handlers.get(event).add(callback);
  return () => {
    handlers.get(event)?.delete(callback);
  };
};

const emitImpl = (event, data) => {
  for (const callback of handlers.get(event) ?? []) {
    callback({ data });
  }
};

export const Events = {
  On: vi.fn(onImpl),
  Emit: vi.fn(emitImpl),
};

export const Window = {
  Close: vi.fn(),
};

export function resetWailsRuntimeMock() {
  handlers.clear();
  Events.On.mockReset().mockImplementation(onImpl);
  Events.Emit.mockReset().mockImplementation(emitImpl);
  Window.Close.mockReset();
}
