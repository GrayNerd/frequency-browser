import { vi } from "vitest";

function makeRows(khz, station, source) {
  return {
    khz,
    startTime: "0000",
    endTime: "2400",
    days: "1234567",
    country: "Testland",
    station,
    language: "English",
    target: "Europe",
    transmitter: "T1",
    source,
  };
}

function makeState() {
  return {
    settings: {
      theme: "light",
      restrictFrequency: false,
      saveWindowPos: false,
      windowWidth: 1024,
      windowHeight: 768,
      windowX: 0,
      windowY: 0,
      windowSaved: false,
      radioAddress: "localhost:4532",
      rigModel: 0,
      remoteAddress: "localhost:4532",
      serialPort: "",
      baudRate: 19200,
      dataBits: "",
      stopBits: "",
      handshake: "",
      dtr: "",
      rts: "",
      pollIntervalMs: 500,
      frequencyFilterMode: "all",
      currentTimeFilter: "all",
      scheduleListMode: "dynamic",
    },
    scheduleLayout: { columns: [], sorters: [] },
    radioStatus: {
      connected: true,
      address: "localhost:4532",
      frequency: 17790,
      mode: "USB",
    },
    currentFrequency: 17790,
    frequencyRange: { minKhz: 0, maxKhz: 30000 },
    daemonStatus: {
      running: true,
      owned: false,
      address: "localhost:4532",
      pid: 0,
      exitErr: "",
      log: "",
      note: "",
    },
    eibi: [
      makeRows("9710", "Station 9710", "EiBi"),
      makeRows("17790", "Station 17790", "EiBi"),
    ],
    aoki: [],
    hfcc: [],
    importDates: {},
  };
}

export const wailsMock = makeState();

const defaultImplementations = {
  GetCurrentFrequency: async () => wailsMock.currentFrequency,
  SetFrequency: async (frequencykHz) => {
    wailsMock.currentFrequency = frequencykHz;
  },
  GetMode: async () => wailsMock.radioStatus.mode,
  GetRadioStatus: async () => ({ ...wailsMock.radioStatus }),
  GetDaemonStatus: async () => ({ ...wailsMock.daemonStatus }),
  SendCustomCommand: async () => "",
  GetFrequencyRange: async () => ({ ...wailsMock.frequencyRange }),
  GetSettings: async () => wailsMock.settings,
  GetScheduleListLayout: async () => ({
    columns: wailsMock.scheduleLayout.columns.map((column) => ({
      ...column,
    })),
    sorters: wailsMock.scheduleLayout.sorters.map((sorter) => ({
      ...sorter,
    })),
  }),
  SaveScheduleListLayout: async (layout) => {
    wailsMock.scheduleLayout = {
      columns: (layout?.columns ?? []).map((column) => ({ ...column })),
      sorters: (layout?.sorters ?? []).map((sorter) => ({ ...sorter })),
    };
  },
  SaveFilterOptions: async (frequencyFilterMode, currentTimeFilter) => {
    wailsMock.settings.frequencyFilterMode = frequencyFilterMode;
    wailsMock.settings.currentTimeFilter = currentTimeFilter;
  },
  ImportEiBi: async () => [],
  LoadEIBIList: async () => wailsMock.eibi,
  SaveEIBIList: async () => {},
  ImportAOKI: async () => [],
  LoadAokiList: async () => wailsMock.aoki,
  SaveAokiList: async () => {},
  ImportHFCC: async () => [],
  LoadHfccList: async () => wailsMock.hfcc,
  SaveHfccList: async () => {},
  GetRigModels: async () => [],
  GetSerialPorts: async () => [],
  GetRigctlVersion: async () => "rigctl Hamlib test",
  SaveSettings: async (settings) => {
    wailsMock.settings = { ...settings };
  },
  SaveWindowGeometryNow: async () => wailsMock.settings,
  StartPolling: async () => {},
  TestConnection: async () => true,
  UpdateConfig: async () => {},
  LoadImportDates: async () => wailsMock.importDates,
};

const mocks = Object.fromEntries(
  Object.entries(defaultImplementations).map(([name, impl]) => [
    name,
    vi.fn(impl),
  ]),
);

export const GetCurrentFrequency = mocks.GetCurrentFrequency;
export const SetFrequency = mocks.SetFrequency;
export const GetMode = mocks.GetMode;
export const GetRadioStatus = mocks.GetRadioStatus;
export const GetDaemonStatus = mocks.GetDaemonStatus;
export const SendCustomCommand = mocks.SendCustomCommand;
export const GetFrequencyRange = mocks.GetFrequencyRange;
export const GetSettings = mocks.GetSettings;
export const GetScheduleListLayout = mocks.GetScheduleListLayout;
export const SaveScheduleListLayout = mocks.SaveScheduleListLayout;
export const SaveFilterOptions = mocks.SaveFilterOptions;
export const ImportEiBi = mocks.ImportEiBi;
export const LoadEIBIList = mocks.LoadEIBIList;
export const SaveEIBIList = mocks.SaveEIBIList;
export const ImportAOKI = mocks.ImportAOKI;
export const LoadAokiList = mocks.LoadAokiList;
export const SaveAokiList = mocks.SaveAokiList;
export const ImportHFCC = mocks.ImportHFCC;
export const LoadHfccList = mocks.LoadHfccList;
export const SaveHfccList = mocks.SaveHfccList;
export const GetRigModels = mocks.GetRigModels;
export const GetSerialPorts = mocks.GetSerialPorts;
export const GetRigctlVersion = mocks.GetRigctlVersion;
export const SaveSettings = mocks.SaveSettings;
export const SaveWindowGeometryNow = mocks.SaveWindowGeometryNow;
export const StartPolling = mocks.StartPolling;
export const TestConnection = mocks.TestConnection;
export const UpdateConfig = mocks.UpdateConfig;
export const LoadImportDates = mocks.LoadImportDates;

export function resetWailsBindingsMock() {
  const fresh = makeState();
  for (const key of Object.keys(wailsMock)) {
    delete wailsMock[key];
  }
  Object.assign(wailsMock, fresh);

  for (const [name, mockFn] of Object.entries(mocks)) {
    mockFn.mockReset();
    mockFn.mockImplementation(defaultImplementations[name]);
  }
}
