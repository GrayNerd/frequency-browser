# Hamburger menu on the left of the header bar

How MW Log gets a GNOME-style hamburger (primary) menu button in the native GTK
header bar, on its **left edge**. Source: `/home/ken/src/mwlog`.

The menu is a normal Wails v3 application menu. The platform only changes how
it is presented:

| Platform | Presentation |
| --- | --- |
| Linux (GTK4) | Hamburger button in the header bar (`LinuxMenuStylePrimaryMenu`) |
| Linux (GTK3) | Classic menu bar below the title bar (style ignored) |
| Windows | Native window menu bar when the window opts in |
| macOS | Global menu bar at the top of the screen |

## 1. Build the menu (Go)

`app.go` – `setupMenu()` builds a flat menu. Flat matters because the
primary-menu style renders it as a popover, not a menu bar, so nested
sub-menus would not read the same way.

```go
func (a *App) setupMenu() *application.Menu {
	appMenu := application.NewMenu()

	appMenu.Add("Map").
		SetAccelerator("CmdOrCtrl+m").
		OnClick(func(ctx *application.Context) { a.ShowMapWindow() })
	appMenu.Add("Import").
		SetAccelerator("CmdOrCtrl+i").
		OnClick(func(ctx *application.Context) { a.ShowFCCImportDialog() })
	appMenu.Add("Settings").
		SetAccelerator("CmdOrCtrl+s").
		OnClick(func(ctx *application.Context) { a.ShowSettingsDialog() })
	appMenu.AddSeparator()
	appMenu.Add("Exit").
		SetAccelerator("CmdOrCtrl+q").
		OnClick(func(ctx *application.Context) { a.Shutdown() })

	return appMenu
}
```

`CmdOrCtrl` maps to Cmd on macOS and Ctrl elsewhere, and the accelerators keep
working when the menu is a hamburger popover.

## 2. Install it as the application menu

`main.go`:

```go
wailsApp := application.New(application.Options{ /* ... */ })
wailsApp.Menu.SetApplicationMenu(app.setupMenu())
```

## 3. Opt the main window in and pick the primary-menu style

`main.go`:

```go
mainWindow := wailsApp.Window.NewWithOptions(application.WebviewWindowOptions{
	// ...
	UseApplicationMenu: true,
	Linux: application.LinuxWindow{
		MenuStyle: application.LinuxMenuStylePrimaryMenu,
	},
})
```

`UseApplicationMenu` makes the window use the application menu instead of
needing its own. `LinuxMenuStylePrimaryMenu` is the GNOME-style hamburger;
the default (`LinuxMenuStyleMenuBar`) draws a traditional menu bar under the
title bar.

## 4. Move the hamburger from the right to the left

Wails packs the primary-menu button at the **trailing** edge of the GTK header
bar. To move it, reach into the native widget tree: find the `GtkMenuButton`,
unparent it and re-pack it at the start.

`titlebar_linux.go` (GTK4, cgo):

```go
//go:build linux && cgo && !gtk3 && !purego

/*
#cgo pkg-config: gtk4
#include <gtk/gtk.h>

static GtkWidget *findMenuButton(GtkWidget *widget) {
	if (GTK_IS_MENU_BUTTON(widget)) {
		return widget;
	}
	for (GtkWidget *child = gtk_widget_get_first_child(widget);
	     child != NULL;
	     child = gtk_widget_get_next_sibling(child)) {
		GtkWidget *found = findMenuButton(child);
		if (found != NULL) {
			return found;
		}
	}
	return NULL;
}

static void movePrimaryMenuToStart(GtkWindow *window) {
	GtkWidget *titlebar = gtk_window_get_titlebar(window);
	if (titlebar == NULL || !GTK_IS_HEADER_BAR(titlebar)) {
		return;
	}

	GtkWidget *menuButton = findMenuButton(titlebar);
	if (menuButton == NULL) {
		return;
	}

	g_object_ref(menuButton);
	gtk_widget_unparent(menuButton);
	gtk_header_bar_pack_start(GTK_HEADER_BAR(titlebar), menuButton);
	g_object_unref(menuButton);
}
*/
import "C"

func movePrimaryMenuToStart(window *application.WebviewWindow) {
	if window == nil {
		return
	}
	// GTK must be touched on its own main thread.
	application.InvokeAsync(func() {
		handle := window.NativeWindow()
		if handle == nil {
			return
		}
		C.movePrimaryMenuToStart((*C.GtkWindow)(unsafe.Pointer(handle)))
	})
}
```

Key points:

- **Run after the window is realised.** It is hooked to the show event:

  ```go
  mainWindow.OnWindowEvent(events.Common.WindowShow, func(_ *application.WindowEvent) {
  	movePrimaryMenuToStart(mainWindow)
  })
  ```

- **GTK is not thread-safe.** All widget work happens inside
  `application.InvokeAsync`, on the GTK main thread.
- **Reparenting needs an owning reference.** `g_object_ref` before
  `gtk_widget_unparent`, `g_object_unref` after `gtk_header_bar_pack_start`,
  otherwise the button is destroyed when it leaves its old container.

`titlebar_stub.go` provides a no-op for every other build:

```go
//go:build !linux || !cgo || gtk3 || purego

func movePrimaryMenuToStart(_ *application.WebviewWindow) {}
```

## 5. Keep child windows menu-less on Linux

On Linux a window with no menu of its own falls back to the application menu
(`menu := options.Linux.Menu; if menu == nil { menu = globalApplication.applicationMenu }`).
Dialogs that should not show the hamburger get an empty per-window menu:

```go
application.Get().Window.NewWithOptions(application.WebviewWindowOptions{
	// ...
	Linux: application.LinuxWindow{
		Menu: application.NewMenu(),
	},
})
```

On Windows the same dialogs already have no menu, because the application
menu is only used when a window sets `UseApplicationMenu` (the main window
does, the dialogs don't). On macOS menus are global, so nothing is needed
there.

## Result

A single flat application menu, rendered as a hamburger at the left of the
GTK header bar on Linux, a native menu bar on Windows, and the global menu bar
on macOS, with the same accelerators everywhere.
