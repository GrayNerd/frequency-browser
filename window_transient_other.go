//go:build !linux || android || server

package main

import "github.com/wailsapp/wails/v3/pkg/application"

// setTransientFor is a no-op on platforms without GTK transient windows.
func setTransientFor(_, _ *application.WebviewWindow) {}
