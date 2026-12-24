# Frequency Browser

A desktop app for browsing shortwave broadcast schedules and tuning a
[hamlib](https://hamlib.github.io/)-controlled radio.

It downloads the current schedules from **EiBi**, **HFCC**, and **AOKI**, shows
them in a sortable/filterable grid, and can tune the connected radio to the
selected frequency through `rigctld`.

## Features

- Import shortwave schedules from EiBi, HFCC, and AOKI, with last-import dates.
- Filter the schedule grid by frequency (exact, nearby, manual entry, or all)
  and by UTC time (`now`, upcoming, or all).
- Restrict the grid to frequencies the connected radio can actually receive.
- Tune the radio from the grid, and read the current frequency/mode back from it.
- Start, stop, and manage the `rigctld` daemon from the app, including rig model,
  serial port, baud rate, handshake, DTR/RTS, and polling interval settings.
- Persist user settings, themes, window geometry, filters, and table layouts.
- Switch the schedule grid between a Dynamic layout (columns fit the window and
  are locked) and a Persistent layout (reorder/resize columns and remember the
  layout and sort order across restarts).
- Light and dark themes.
- Run without a radio: imports and browsing work with no rigctld or hamlib present.

## Tech stack

- [Go](https://go.dev/) 1.25+ backend
- [Wails v3](https://v3.wails.io/) (`v3.0.0-beta.20`) desktop shell
- [Svelte](https://svelte.dev/) 5 + [Vite](https://vitejs.dev/) 5 frontend
- [Tabulator](https://tabulator.info/) grid
- [Hamlib](https://hamlib.github.io/) `rigctl`/`rigctld` for radio control

## Requirements

- Go 1.25 or newer
- Node.js 18+ and npm
- The Wails v3 CLI (`wails3`; see the
  [Wails v3 installation guide](https://v3.wails.io/getting-started/installation/))
- [Task](https://taskfile.dev/) (`go-task`)
- A C compiler/CGO toolchain
- Linux: GTK4 and WebKitGTK 6.0 development/runtime libraries. X11 gives
  flash-free saved-window placement; Wayland falls back to a visible move.
- Optional: Hamlib (`rigctl` and `rigctld` on `PATH`) for radio control.

## Development

```sh
# Install frontend dependencies once
cd frontend && npm install && cd ..

# Run the app with live reload (Vite + Go)
task dev
```

`task dev` runs `wails3 dev -config ./build/config.yml`, which rebuilds the Go
backend, starts the Vite dev server, and reloads the frontend.

Build the frontend on its own:

```sh
cd frontend
npm run build
```

## Building

```sh
task build
```

The binary is written to `build/bin/frequency-browser` (the app expects its
data files next to the executable in that layout). Platform packaging tasks are
also available:

```sh
task package     # production package for the host OS
task run         # run the built app
```

Platform tasks live under `build/` (`linux`, `windows`), and server-mode/Docker
tasks are exposed in `Taskfile.yml`.

## Testing

```sh
go test ./...
go test -short ./...   # skip live network/daemon tests
```

Some tests download schedules from the live EiBi/HFCC/AOKI sites, and some
exercise a real `rigctld`; they skip themselves when the network or hamlib is
unavailable, or when `-short` is used.

Frontend component tests use Vitest and Testing Library with mocked Wails
bindings and Tabulator:

```sh
cd frontend
npm test
npm run test:watch   # optional watch mode
```

## Data and configuration

Downloaded schedules and user settings are stored in the platform's per-user
data directory, resolved with
[go-app-paths](https://github.com/muesli/go-app-paths) (for example
`~/.local/share/frequency-browser` on Linux):

| File | Purpose |
| --- | --- |
| `settings.config` | Theme, radio/serial settings, filters, schedule list mode, window geometry |
| `ScheduleListLayout.json` | Schedule grid column order, widths, and sort order |
| `eibi-list.json`, `hfcc-list.json`, `aoki-list.json` | Imported schedule rows |
| `import-dates.json` | Last successful import date per source |
| `eibi-reftables.json`, `hfcc-reftables.json` | Reference codes cached from imports |

Reference data (countries, languages, HFCC sites/stations) is embedded in the
binary and merged with values learned during imports. Deleting the files above
resets the app to defaults on the next launch.

## Project layout

| Path | Contents |
| --- | --- |
| `main.go` | Wails app setup, main/settings/import windows, menu |
| `about.go` | Embedded MIT licence, `LicenceInfo`, and the About window |
| `settings.go` | Persisted settings model, defaults, load/save |
| `schedulelistlayout.go`, `tablesort.go` | Schedule grid column layout and sorter persistence |
| `shutdown.go` | Orderly shutdown and unsaved-settings prompt |
| `hamlib.go`, `rigdaemon.go`, `rigmodels.go`, `rigrange.go` | rigctld connection, daemon management, rig discovery, tuning range |
| `importaoki.go`, `importeibi.go`, `importhfcc.go` | Schedule download and parsing |
| `aoki-fetch.go`, `importdates.go` | Source fetching and import-date tracking |
| `*-reftables.go`, `*-sitemap.go`, `countrymap.go`, `languagemap.go`, `targetmap.go` | Reference-table mapping and caching |
| `window_place_linux.go`, `window_place_other.go` | Saved-window placement |
| `frontend/` | Svelte/Vite UI, styles, and settings/import/about pages |
| `build/` | Wails build configuration and platform packaging assets |

Frontend bindings are generated by Wails under `frontend/bindings/`; Go methods
on `App` become the JavaScript API the UI calls.

## License

Frequency Browser is released under the MIT License. The full text is in
[LICENSE](LICENSE), and the same text is shown inside the application under
**About** in the menu.

Bundled and linked components keep their own licences: Wails, Svelte and
Tabulator are MIT-licensed; Hamlib is LGPL-2.1 and is used through its `rigctld`
daemon. The **About** window lists them along with the schedule data sources
(EiBi, AOKI and HFCC).
