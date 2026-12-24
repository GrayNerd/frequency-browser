import { vi } from "vitest";

const instances = [];

export const MoveRowsModule = {};

function makeColumn(definition) {
  return {
    ...definition,
    getField: () => definition.field,
    getWidth() {
      return this.width ?? definition.width ?? 100;
    },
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
    this.sorters = [];
    this.built = false;
    this.rowManager = { element };
    this.destroyed = false;
    instances.push(this);
    // Mirror Tabulator 6, which builds the table asynchronously and emits
    // tableBuilt once the initial data has loaded.
    setTimeout(() => {
      if (this.destroyed) return;
      this.built = true;
      for (const callback of this.events.get("tableBuilt") ?? []) {
        callback();
      }
    }, 0);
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

  getSorters() {
    return this.sorters.map((sorter) => ({ ...sorter }));
  }

  // Mirrors Tabulator's setSort: accepts a column/field or an array of
  // { column, dir } and emits dataSorted after updating the sort list.
  setSort(sortList, dir) {
    const items = Array.isArray(sortList)
      ? sortList
      : [{ column: sortList, dir }];
    const next = [];
    for (const item of items) {
      const raw = item?.column;
      const field =
        typeof raw === "string" ? raw : raw?.field ?? raw?.getField?.();
      if (!field || !this.columns.some((column) => column.field === field)) {
        continue;
      }
      next.push({ field, dir: String(item?.dir || "asc").toLowerCase() });
    }
    this.sorters = next;
    this.trigger("dataSorted");
    return Promise.resolve();
  }

  trigger(event, ...args) {
    for (const callback of this.events.get(event) ?? []) {
      callback(...args);
    }
  }

  redraw() {}

  destroy() {
    this.destroyed = true;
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
