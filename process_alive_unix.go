//go:build !windows

package main

import "syscall"

// processAlive reports whether pid still exists (signal 0 probes, it does not
// deliver anything).
func processAlive(pid int) bool {
	if pid <= 0 {
		return false
	}
	return syscall.Kill(pid, 0) == nil
}
