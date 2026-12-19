//go:build !linux || !cgo || gtk3 || purego || android || server

package main

import "github.com/wailsapp/wails/v3/pkg/application"

func movePrimaryMenuToStart(_ *application.WebviewWindow) {}
