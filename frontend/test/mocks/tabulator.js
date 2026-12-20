import { vi } from "vitest";

const instances = [];

export const MoveRowsModule = {};

function makeColumn(definition) {
  return {
    ...definition,
    getField: () => definition.field,
    getWidth: () => definition.width ?? 100,
    getDefinition: () => definition,
    setWidth: vi.fn(),
    move: vi.fn(),
  };
}

export class TabulatorFull {
  constructor(element, options = {}) {
    this.element = element;
    this.options = options;
    this.data = options.data ?? [];
    this.columns = (options.columns ?? []).map(makeColumn);
    this.events = new Map();
    this.rowManager = { element };
    instances.push(this);
  }

  on(event, callback) {
    if (!this.events.has(event)) {
      this.events.set(event, []);
    }
    this.events.get(event).push(callback);
    return this;
  }

  off(event, callback) {
    const list = this.events.get(event);
    if (!list) return this;
    this.events.set(
      event,
      list.filter((item) => item !== callback),
    );
    return this;
  }

  setData(data) {
    this.data = data;
    return Promise.resolve();
  }

  getData() {
    return this.data;
  }

  getRows() {
    return this.data.map((rowData) => ({
      getData: () => rowData,
      getElement: () => document.createElement("div"),
    }));
  }

  getColumns() {
    return this.columns;
  }

  getColumn(field) {
    return this.columns.find((column) => column.field === field) ?? false;
  }

  redraw() {}

  destroy() {
    const index = instances.indexOf(this);
    if (index >= 0) {
      instances.splice(index, 1);
    }
  }
}

export function getTabulatorInstances() {
  return instances;
}

export function resetTabulatorMock() {
  instances.length = 0;
}
