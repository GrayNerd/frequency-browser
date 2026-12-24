package main

import (
	_ "embed"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// appVersion is shown in the About window. It mirrors `info.version` in
// build/config.yml; the build assets do not inject it into the binary, so it is
// declared once here rather than read from a file at run time.
const appVersion = "v0.1.0-alpha"

// appCopyright is the copyright line printed above the licence text. It mirrors
// `info.copyright` in build/config.yml, and about_test.go fails if the two drift
// apart.
const appCopyright = "(c) 2025-2026, Kenneth W. Boyd"

// appHomepage is the project's repository. The About window shows it so a reader
// of an installed copy can find the source, the issues and the manual.
const appHomepage = "https://github.com/GrayNerd/frequency-browser"

// licenceText is the full MIT licence, embedded so the About window shows exactly
// the file shipped in the repository rather than a copy that can drift.
//
//go:embed LICENSE
var licenceText string

// thirdPartyCredits are the libraries and data sources the application is built
// from. They keep their own licences, which are listed here so the About window
// can point a reader at each one.
var thirdPartyCredits = []string{
	"Wails v3 (MIT) - desktop application framework - https://wails.io/",
	"Svelte (MIT) - user interface framework - https://svelte.dev/",
	"Tabulator (MIT) - data tables - https://tabulator.info/",
	"Hamlib (LGPL-2.1) - radio control, used through rigctld - https://hamlib.github.io/",
	"EiBi shortwave schedules - reference data - https://www.eibispace.de/",
	"AOKI shortwave schedules - reference data",
	"HFCC shortwave schedules - reference data - https://www.hfcc.org/",
}

// LicenceInfo is everything the About window displays: what the application is,
// which version, who holds the copyright, where its source lives, the full
// licence text and the third-party credits.
type LicenceInfo struct {
	Name        string   `json:"name"`
	Version     string   `json:"version"`
	Description string   `json:"description"`
	Copyright   string   `json:"copyright"`
	Homepage    string   `json:"homepage"`
	LicenseName string   `json:"licenseName"`
	LicenseText string   `json:"licenseText"`
	Credits     []string `json:"credits"`
}

// GetLicenceInfo returns the copyright and licence details for the About window.
// The licence text is the embedded LICENSE file, so the MIT permission notice
// travels with the binary as the licence requires.
func (a *App) GetLicenceInfo() LicenceInfo {
	return LicenceInfo{
		Name:        "Frequency Browser",
		Version:     appVersion,
		Description: "Browse shortwave broadcast schedules and tune a hamlib-controlled radio",
		Copyright:   appCopyright,
		Homepage:    appHomepage,
		LicenseName: "MIT License",
		LicenseText: strings.TrimSpace(licenceText),
		Credits:     append([]string(nil), thirdPartyCredits...),
	}
}

// OpenProjectHomepage opens the project's repository in the user's web browser.
// The About window calls this instead of the URL being a plain link, because a
// link would otherwise navigate the webview away from the application with no
// way back.
func (a *App) OpenProjectHomepage() error {
	return application.Get().Browser.OpenURL(appHomepage)
}

// aboutWindow holds the (single) About window while it is open, so a second
// activation raises the existing one instead of stacking duplicates.
var aboutWindow *application.WebviewWindow

// openAboutWindow shows the About window, which carries the version, the
// copyright, the repository address and the full MIT licence text. It replaces
// Wails' built-in about dialog, which shows only the name and description and so
// could not carry the licence notice.
//
// Like the Settings dialog it is created hidden, made a transient child of the
// main window (so it centres on it) and given an empty menu, so it does not fall
// back to the application menu.
func openAboutWindow() {
	app := application.Get()
	if aboutWindow != nil {
		aboutWindow.Show()
		aboutWindow.Focus()
		return
	}
	aboutWindow = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:  "About Frequency Browser",
		Width:  640,
		Height: 600,
		URL:    "/about.html",
		// Themed so the native background matches the webview palette.
		BackgroundColour: themeBackground(appService.currentSettings().Theme),
		Hidden:           true,
		MinWidth:         480,
		MinHeight:        420,
		// The About window is a dialog: it gets no menu of its own.
		Linux: application.LinuxWindow{
			Menu: application.NewMenu(),
		},
	})
	aboutWindow.OnWindowEvent(events.Common.WindowClosing, func(*application.WindowEvent) {
		aboutWindow = nil
	})
	// Make it a transient child of the main window so the window manager keeps
	// it on the same monitor (and centres it on the parent), matching the
	// Settings and Import windows.
	setTransientFor(aboutWindow, mainWindow)
	aboutWindow.Show()
	aboutWindow.Focus()
}
