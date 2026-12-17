//go:build linux && !android && !server

package main

import "github.com/wailsapp/wails/v3/pkg/application"

// setTransientFor makes child a transient dialog of parent on GTK.
func setTransientFor(child, parent *application.WebviewWindow) {
	if child != nil && parent != nil {
		child.SetTransientFor(parent)
	}
}
