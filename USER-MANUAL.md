# Frequency Browser User Manual

Frequency Browser is a desktop application for browsing shortwave broadcast
schedules from **EiBi**, **HFCC**, and **AOKI**, and for tuning a
[hamlib](https://hamlib.github.io/)-controlled radio through `rigctld`. It can
also be used purely as a schedule browser with no radio or Hamlib installed.

- [1. Starting the application](#1-starting-the-application)
- [2. The main window](#2-the-main-window)
- [3. Filtering schedules](#3-filtering-schedules)
- [4. Schedule table layout](#4-schedule-table-layout)
- [5. Tuning the radio](#5-tuning-the-radio)
- [6. Importing schedules](#6-importing-schedules)
- [7. Settings](#7-settings)
- [8. About and licence](#8-about-and-licence)
- [9. Keyboard shortcuts](#9-keyboard-shortcuts)
- [10. Data storage](#10-data-storage)

---

## 1. Starting the application

Choose the download for your platform from the GitHub release page, or run the
built binary directly:

```bash
./frequency-browser
```

On Windows, run `frequency-browser.exe`, or use the installer/portable ZIP from
the release page. The portable ZIP contains the standalone executable; extract
it to a folder and run it.

The application creates its settings and schedule data in the per-user data
directory on first start (see [section 10](#10-data-storage)). No schedule data
is included initially: open **Import** from the menu to download the schedules
you want to browse.

Radio control is optional. Without Hamlib or a configured radio, the schedule
imports, filters and table all work normally; tuning and radio status will
report that no radio is available.

### Requirements

- Windows 10 or later, with WebView2 (the installer provides it if missing).
- Linux with GTK 4 and WebKitGTK 6.0 (`libgtk-4-1` and `libwebkitgtk-6.0-4`
  on Debian/Ubuntu).
- Optional: Hamlib's `rigctl` and `rigctld` on `PATH` for radio control.

## 2. The main window

The main window has three areas:

1. **Frequency controls** (upper left) – shows the radio's current frequency and
   selects how the schedule list is filtered by frequency.
2. **Time controls** (upper right) – shows the current UTC time and selects how
   the schedule list is filtered by time of day.
3. **Schedule table** (below) – every imported broadcast schedule matching the
   active filters, with one row per schedule entry.

The frequency display is in kHz and is updated from the radio when polling is
enabled. The time display is a 24-hour UTC clock (`HHMM`).

Errors and confirmations appear below the table in coloured message bars and
clear automatically after a few seconds.

## 3. Filtering schedules

### Frequency filter

The radio buttons under the frequency display choose the frequency filter:

| Mode | Behaviour |
| --- | --- |
| **Exact** | Shows schedules on the radio's current frequency. |
| **Near** | Shows schedules within ±2.5 kHz of the radio's current frequency. |
| **All** | Shows schedules on every frequency. |
| **Manual** | Opens a frequency entry box. Typing filters the list around the typed frequency; press **Enter** to tune the radio to that frequency. |

Only digits and one decimal point are accepted in the manual frequency box.
Changing the filter mode saves it immediately; it is restored on the next
start. Leaving Manual mode returns the display to the radio's actual frequency.

### Time filter

The radio buttons under the UTC clock choose the time filter:

| Mode | Behaviour |
| --- | --- |
| **Now** | Shows broadcasts that are on the air at the current UTC time. |
| **Soon** | Shows broadcasts that are on the air now or start within the next 30 minutes. |
| **All** | Shows broadcasts at any time. |
| **Manual** | Opens a four-digit `HHMM` UTC entry box. The list updates as you type; press **Enter** to apply and validate the time. |

Overnight broadcasts whose end time is earlier than their start time are
handled correctly. A schedule whose start and end times are identical is
treated as a full-day broadcast. The selected time filter is saved and restored
on the next start.

### Column filters and sorting

Every schedule column has a filter box in its header:

**kHz**, **Start**, **End**, **Days 1=Su**, **Country**, **Station**,
**Language**, **Target**, **Transmitter**, and **Source**.

Type in a header box to narrow the table by that column. Click a column header
to sort; **kHz**, **Start**, and **End** sort numerically. Multiple sort rules
are kept in priority order.

### Restricting frequencies to the radio

In **Settings → General**, tick **Restrict Frequency to Radio Capabilities** to
hide schedule rows the connected radio cannot receive. The application reads
the radio's tuning range through Hamlib and keeps only rows inside it. If no
range is available, the list is shown un-restricted. The setting takes effect
when saved.

## 4. Schedule table layout

The schedule table has two layout modes, chosen in **Settings → General →
Schedule List**:

- **Dynamic** (default) – columns fit the table width and are locked. Narrow
  windows hide columns rather than wrapping row contents.
- **Persistent** – columns can be reordered by dragging their headers and
  resized by dragging the column edges. The order and widths are remembered.

The column order is shared between the two modes, and the sort order is saved
in both modes. Switching back to Dynamic keeps any reordered fields but fits
the widths again to the window. The layout is stored in
`ScheduleListLayout.json`.

Clicking a row also anchors it with a highlighted left edge, so it stays
visible across re-filtering of the table.

## 5. Tuning the radio

Click any schedule row to tune the radio to that row's **kHz** value through
`rigctld`. After tuning, the application reads the frequency back from the
radio so the display shows what the radio actually accepted. If the radio
rejects the frequency (for example, it is outside the radio's range), the error
is shown below the table.

Tuning is also available from **Manual** frequency mode by typing a frequency
and pressing **Enter**. The frequency filter uses the typed value immediately.

Browsing and importing schedules do not require a radio. If no radio is
configured, tuning reports an error while the rest of the application remains
usable.

## 6. Importing schedules

Choose **Import** from the application menu, or press `Ctrl+I` (`Cmd+I` on
macOS). The Import window has three download buttons:

| Button | Source |
| --- | --- |
| **Import EiBi** | EiBi shortwave schedule database. |
| **Import AOKI** | AOKI shortwave schedule database. |
| **Import HFCC** | HFCC shortwave schedule database. |

The date and time of the last successful download are shown to the right of
each button, or **never** if that source has not been imported. Pressing a
button downloads the latest schedule data, saves it to the per-user data
directory, and refreshes the table. The button is disabled and the window
shows a busy cursor while the download is running.

Press **OK** to close the Import window.

## 7. Settings

Choose **Settings** from the application menu, or press `Ctrl+,` (`Cmd+,` on
macOS). The Settings window has three tabs: **General**, **Appearance**, and
**Radio**. Changes take effect when **Save** is pressed; **Cancel** closes the
window without applying changes.

If you try to close the main window while Settings has unsaved changes, the
application asks whether to **Save**, **Discard**, or **Cancel** before
quitting.

### General

- **Save Window Size/Position on Exit** – records the main window's size and
  position when the application exits, and restores them on the next start.
  **Save Now** records the current geometry immediately without closing the
  dialog.
- **Restrict Frequency to Radio Capabilities** – hides schedule entries
  outside the connected radio's tuning range.
- **Schedule List** – selects **Dynamic** or **Persistent** column behaviour
  as described in [section 4](#4-schedule-table-layout).

### Appearance

Select **Blue Mode** (the default blue-tinted dark palette), **Dark Mode** (a
neutral grey dark palette), or **Light Mode**. Press **Save** to apply the
chosen theme to every open window.

### Radio

The Radio tab describes the radio and the `rigctld` daemon completely. The
**Rig** dropdown is filled from Hamlib's own model list and grouped by
manufacturer. Choose **Polling** to set how often the radio frequency is read
(250 ms to 5 seconds), or choose **Never** to stop polling.

#### CAT control

The CAT control box changes shape according to the selected rig model:

- **Serial rigs** show **Serial Port** and **Serial Port Parameters**. The
  serial port dropdown lists ports visible to the system, such as
  `/dev/ttyUSB0` and `/dev/ttyACM0` on Linux. A saved port that is currently
  unplugged stays in the list marked **(not connected)** so it is not lost.
  Parameters include **Baud Rate**, **Data Bits**, **Stop Bits**,
  **Handshake**, and forced **DTR**/**RTS** lines. Leaving a choice on
  **Default** lets Hamlib use its own default.
- **Network backends** (Hamlib's *NET rigctl* or another *Network link* model)
  show a **Network Server** field instead of serial controls. Enter the
  `host:port` of the remote `rigctld` daemon, for example `localhost:4532`.
- **No-port backends** (such as the Dummy rig) show no serial or network
  fields.

The Hamlib version on `PATH` is shown below the box.

#### Test button

The **Test** button at the lower left of the CAT control box checks the
settings currently shown in the Radio tab **without saving them or disturbing
the running daemon**:

- If the selected fields match the active daemon, it asks that daemon for the
  frequency.
- If any Radio field changed, it validates the selected rig, serial port, and
  network address, then starts a temporary `rigctld` with those settings on a
  free loopback port, queries the frequency, and stops the temporary daemon.
- A missing serial device, invalid network address, or unresponsive radio
  turns the button red and shows the error message. A successful exchange turns
  it green.

Each click clears any previous success/failure message before starting the new
test. Changing a CAT control clears the button's result colour. The Test button
uses the form values you are editing, not just the last saved settings.

#### Saving and daemon management

Pressing **Save** validates the settings and persists them. If a Radio field
changed, or no daemon is running, the application starts or restarts its own
`rigctld` daemon with the selected options. If Hamlib rejects the command line
or the daemon cannot start, the application reverts to the previous settings
and shows Hamlib's error message.

If a `rigctld` daemon was already running externally when the application
started, it is adopted and used, but it is not restarted or stopped by the
application; the Save button's tooltip reports that an external daemon is in
use. A daemon started by the application is stopped when the application exits.
For a network backend, the application's own daemon forwards commands to the
remote server configured in **Network Server**.

## 8. About and licence

Choose **About** from the application menu to open the About window. It shows
the application version, copyright, the project page link
(<https://github.com/GrayNerd/frequency-browser>, opened in your browser when
clicked), the full MIT License text, and the third-party software and data
credits. Bundled components and data sources keep their own licences: Wails,
Svelte and Tabulator (MIT), Hamlib (LGPL-2.1, used through `rigctld`), and the
EiBi, AOKI, and HFCC schedule data.

## 9. Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+,` / `Cmd+,` | Open Settings |
| `Ctrl+I` / `Cmd+I` | Open Import |

On Linux the application menu is the hamburger button at the right side of the
window header bar. On Windows it is the native window menu bar; on macOS the
menu is in the global menu bar.

## 10. Data storage

All persistent data is kept in the per-user application data directory, never
next to the executable:

- Linux: `~/.local/share/frequency-browser/`
- Windows: `%LOCALAPPDATA%\frequency-browser\`

| File | Purpose |
| --- | --- |
| `settings.config` | Theme, general preferences, radio/serial settings, polling, filters, schedule list mode, and saved window geometry |
| `ScheduleListLayout.json` | Schedule table column order, widths, and sort order |
| `eibi-list.json` | Imported EiBi schedules |
| `hfcc-list.json` | Imported HFCC schedules |
| `aoki-list.json` | Imported AOKI schedules |
| `import-dates.json` | Date/time of the last successful download per source |
| `eibi-reftables.json`, `hfcc-reftables.json` | Reference tables cached from imports |

Reference data (countries, languages, HFCC sites and stations) is embedded in
the application and merged with the cached reference tables. Deleting the
files above resets the application to its defaults on the next launch.
Backing up `settings.config` and the schedule files preserves your preferences
and imported data.
