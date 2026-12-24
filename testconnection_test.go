package main

import (
	"bufio"
	"net"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// startFakeRigServer is a minimal rigctld stand-in: it answers the frequency
// query with 7047500 Hz. It lets the tests prove which settings TestConnection
// actually probes without starting a real daemon.
func startFakeRigServer(t *testing.T) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func(c net.Conn) {
				defer c.Close()
				c.SetDeadline(time.Now().Add(2 * time.Second))
				line, err := bufio.NewReader(c).ReadString('\n')
				if err == nil && strings.TrimSpace(line) == "f" {
					_, _ = c.Write([]byte("7047500\n"))
				}
			}(conn)
		}
	}()
	t.Cleanup(func() {
		ln.Close()
		wg.Wait()
	})
	return ln.Addr().String()
}

// TestConnectionUsesActiveDaemonWhenSettingsMatch keeps the normal path: when
// the form still matches the daemon this app is using, the existing connection
// is queried rather than starting anything.
func TestConnectionUsesActiveDaemonWhenSettingsMatch(t *testing.T) {
	address := startFakeRigServer(t)
	a := NewApp()
	a.settings = defaultSettings()
	a.settings.RigModel = 1 // Dummy, no port
	a.settings.RadioAddress = address
	a.config.Address = address

	ok, err := a.TestConnection(a.settings)
	if err != nil {
		t.Fatalf("TestConnection: %v", err)
	}
	if !ok {
		t.Fatal("TestConnection returned false for a working active daemon")
	}
}

// TestConnectionRejectsInvalidSerialPortForSelectedRig is the regression for
// the reported failure: even while the old daemon/server connection still
// answers, selecting a different rig with a nonexistent serial port must fail.
func TestConnectionRejectsInvalidSerialPortForSelectedRig(t *testing.T) {
	address := startFakeRigServer(t)
	a := NewApp()
	a.settings = defaultSettings()
	a.settings.RigModel = 1 // active Dummy daemon still answers
	a.settings.RadioAddress = address
	a.config.Address = address

	selected := a.settings
	selected.RigModel = 3078 // Icom IC-7610 (a serial backend)
	selected.SerialPort = filepath.Join(t.TempDir(), "ttyMISSING")

	ok, err := a.TestConnection(selected)
	if err == nil {
		t.Fatal("TestConnection accepted a serial port that does not exist")
	}
	if ok {
		t.Fatal("TestConnection returned true despite the invalid serial port")
	}
	if !strings.Contains(err.Error(), "not available") {
		t.Errorf("error should name the missing serial port, got %v", err)
	}
}

// TestConnectionRequiresRigSelection prevents the active connection from
// masking an empty Rig field.
func TestConnectionRequiresRigSelection(t *testing.T) {
	address := startFakeRigServer(t)
	a := NewApp()
	a.settings = defaultSettings()
	a.settings.RigModel = 1
	a.settings.RadioAddress = address
	a.config.Address = address

	selected := a.settings
	selected.RigModel = 0

	ok, err := a.TestConnection(selected)
	if err == nil || ok {
		t.Fatalf("TestConnection with no rig selected = %v, %v; want false and an error", ok, err)
	}
	if !strings.Contains(err.Error(), "no rig selected") {
		t.Errorf("error should ask for a rig, got %v", err)
	}
}

// TestConnectionRejectsInvalidNetworkAddress checks that an unsaved bad
// Network Server value is validated too, rather than querying the old daemon.
func TestConnectionRejectsInvalidNetworkAddress(t *testing.T) {
	if _, err := rigctldPath(); err != nil {
		t.Skipf("rigctld unavailable: %v", err)
	}
	if portType, known := rigPortType(2); !known || portType != "Network link" {
		t.Skipf("this hamlib does not report model 2 as a network link (got %q)", portType)
	}

	address := startFakeRigServer(t)
	a := NewApp()
	a.settings = defaultSettings()
	a.settings.RigModel = 1
	a.settings.RadioAddress = address
	a.config.Address = address

	selected := a.settings
	selected.RigModel = 2                   // hamlib NET rigctl
	selected.RemoteAddress = "192.168.1.50" // missing :port

	ok, err := a.TestConnection(selected)
	if err == nil || ok {
		t.Fatalf("TestConnection with a bare network address = %v, %v; want false and an error", ok, err)
	}
	if !strings.Contains(err.Error(), "host:port") {
		t.Errorf("error should ask for host:port, got %v", err)
	}
}

// TestConnectionStartsThrowawayDaemonForChangedSettings exercises the real
// path for unsaved changes: a temporary rigctld is started with the selected
// settings, queried, and stopped without taking over the app's daemon state.
func TestConnectionStartsThrowawayDaemonForChangedSettings(t *testing.T) {
	if testing.Short() {
		t.Skip("live daemon test")
	}
	if _, err := rigctldPath(); err != nil {
		t.Skipf("rigctld unavailable: %v", err)
	}

	a := NewApp()
	a.settings = defaultSettings()
	a.settings.RigModel = 2
	a.settings.RadioAddress = "127.0.0.1:1" // nothing listening: forces the throwaway path
	a.config.Address = a.settings.RadioAddress

	selected := defaultSettings()
	selected.RigModel = 1 // Dummy rig, no hardware needed

	ok, err := a.TestConnection(selected)
	if err != nil {
		t.Fatalf("TestConnection with a changed Dummy rig: %v", err)
	}
	if !ok {
		t.Fatal("TestConnection returned false for a working throwaway Dummy daemon")
	}
	if a.ownsDaemon() {
		t.Error("TestConnection took over the app's owned-daemon state")
	}
	if status := a.GetDaemonStatus(); status.PID != 0 {
		t.Errorf("TestConnection left a tracked daemon behind: %+v", status)
	}
}
