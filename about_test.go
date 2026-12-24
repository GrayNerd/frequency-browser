package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The MIT licence only grants anything while its permission notice and warranty
// disclaimer are shipped with the app, so check the embedded text is a complete
// MIT licence rather than an emptied or replaced file.
func TestLicenceInfoCarriesTheFullMITText(t *testing.T) {
	info := (&App{}).GetLicenceInfo()

	if info.LicenseName != "MIT License" {
		t.Errorf("LicenseName = %q, want %q", info.LicenseName, "MIT License")
	}
	if !strings.HasPrefix(info.LicenseText, "MIT License") {
		t.Errorf("licence text does not start with the MIT title:\n%s", firstLine(info.LicenseText))
	}

	// The licence file wraps its lines, so compare against a copy with the
	// whitespace collapsed; the required wording is what matters, not where a
	// line was broken.
	flat := strings.Join(strings.Fields(info.LicenseText), " ")
	for _, required := range []string{
		"Copyright (c)",
		"Permission is hereby granted, free of charge",
		"without limitation the rights",
		"to use, copy, modify, merge, publish, distribute, sublicense",
		"The above copyright notice and this permission notice shall be included in all",
		`THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND`,
		"IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE",
	} {
		if !strings.Contains(flat, required) {
			t.Errorf("licence text is missing %q", required)
		}
	}

	if info.Copyright == "" {
		t.Error("Copyright is empty; the About window would show no copyright line")
	}
	if info.Version == "" {
		t.Error("Version is empty; the About window would show no version")
	}
}

// GetLicenceInfo hands out a copy of the credits, so a caller that appends to
// the slice cannot corrupt the list for the next window.
func TestLicenceInfoCreditsAreACopy(t *testing.T) {
	first := (&App{}).GetLicenceInfo()
	if len(first.Credits) == 0 {
		t.Fatal("Credits is empty; the About window would list nothing")
	}
	original := first.Credits[0]
	first.Credits[0] = "mutated"
	if got := (&App{}).GetLicenceInfo().Credits[0]; got != original {
		t.Errorf("credits are shared, not copied: got %q, want %q", got, original)
	}
}

// The About window shows the repository address and opens it in the browser, so
// the value has to be a real, absolute https URL for this project.
func TestLicenceInfoHomepageIsTheProjectURL(t *testing.T) {
	info := (&App{}).GetLicenceInfo()
	if info.Homepage != appHomepage {
		t.Errorf("Homepage = %q, want %q", info.Homepage, appHomepage)
	}
	if !strings.HasPrefix(info.Homepage, "https://") {
		t.Errorf("Homepage = %q, want an absolute https URL", info.Homepage)
	}
	if strings.TrimSpace(info.Homepage) != info.Homepage || strings.HasSuffix(info.Homepage, "/") {
		t.Errorf("Homepage = %q, want no surrounding space or trailing slash", info.Homepage)
	}
}

// readBuildConfig returns build/config.yml, whose `info` block holds the version
// and copyright the About window mirrors.
func readBuildConfig() (string, error) {
	data, err := os.ReadFile(filepath.Join("build", "config.yml"))
	if err != nil {
		return "", err
	}
	return string(data), nil
}

// The version is declared in three places that serve different consumers:
// build/config.yml (the build assets), about.go (appVersion, shown in About) and
// build/linux/nfpm/nfpm.yaml (the deb/rpm/Arch packages, read directly by nfpm
// and NOT from config.yml). A release that updated one and not the others would
// ship packages whose version disagrees with the app, so fail when they drift.
func TestAppVersionMatchesPackagingMetadata(t *testing.T) {
	config, err := readBuildConfig()
	if err != nil {
		t.Skipf("build/config.yml not readable: %v", err)
	}
	if !strings.Contains(config, `version: "`+appVersion+`"`) {
		t.Errorf("appVersion %q is not the version in build/config.yml", appVersion)
	}
	if !strings.Contains(config, `copyright: "`+appCopyright+`"`) {
		t.Errorf("appCopyright %q is not the copyright in build/config.yml", appCopyright)
	}

	nfpm, err := os.ReadFile(filepath.Join("build", "linux", "nfpm", "nfpm.yaml"))
	if err != nil {
		t.Fatalf("could not read nfpm.yaml: %v", err)
	}
	if !strings.Contains(string(nfpm), `version: "`+appVersion+`"`) {
		t.Errorf("appVersion %q is not the version in build/linux/nfpm/nfpm.yaml (nfpm does not read config.yml)", appVersion)
	}
}

// A prerelease version must not leak into the Windows version resources: the
// Win32 fixed file version, the assemblyIdentity and NSIS's VIProductVersion all
// require digits only, and makensis aborts on a value like "0.1.1-alpha.0".
func TestWindowsVersionResourcesAreNumeric(t *testing.T) {
	if !strings.Contains(appVersion, "-") {
		t.Skipf("appVersion %q has no prerelease suffix to check", appVersion)
	}

	files := map[string]string{
		"windows/info.json":            filepath.Join("build", "windows", "info.json"),
		"wails.exe.manifest":           filepath.Join("build", "windows", "wails.exe.manifest"),
		"windows/nsis/wails_tools.nsh": filepath.Join("build", "windows", "nsis", "wails_tools.nsh"),
	}
	numeric := strings.TrimPrefix(strings.SplitN(appVersion, "-", 2)[0], "v")
	for name, path := range files {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("could not read %s: %v", name, err)
		}
		if strings.Contains(string(data), appVersion) {
			t.Errorf("%s carries the prerelease version %q; it must use a numeric version", name, appVersion)
		}
		if !strings.Contains(string(data), numeric) {
			t.Errorf("%s does not carry %q", name, numeric)
		}
	}
}

func firstLine(s string) string {
	if line, _, found := strings.Cut(s, "\n"); found {
		return line
	}
	return s
}
