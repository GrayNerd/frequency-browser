// About window logic. Shows the version, the copyright, the repository address
// and the full MIT licence text for the native "About" window, replacing Wails'
// built-in about dialog which could not carry the licence notice.

import {
  GetLicenceInfo,
  GetSettings,
  OpenProjectHomepage,
} from "../bindings/frequency-browser/app";
import { Events } from "@wailsio/runtime";

// Follow the persisted theme, and live-update if it changes while open.
function applyAboutTheme(theme) {
  const root = document.documentElement;
  const light = theme === "light";
  const dark = theme === "dark";
  root.classList.toggle("theme-light", light);
  root.classList.toggle("theme-dark", dark);
  root.style.colorScheme = light ? "light" : "dark";
  try {
    localStorage.setItem("frequency-browser-theme", light ? "light" : dark ? "dark" : "blue");
  } catch (e) {
    // localStorage is only a best-effort pre-paint hint.
  }
}

(async () => {
  try {
    const settings = await GetSettings();
    applyAboutTheme(settings ? settings.theme : null);
  } catch (err) {
    console.warn("Could not load theme:", err);
  }
})();

Events.On("themeChanged", (ev) => applyAboutTheme(ev.data));

function showError(message) {
  const el = document.getElementById("about-error");
  el.textContent = message;
  el.hidden = false;
}

// The homepage is opened by the backend in the system browser: a plain link
// would navigate this window away from the app and there is no way back.
async function openHomepage() {
  try {
    await OpenProjectHomepage();
  } catch (err) {
    showError("Could not open the project page: " + (err.message || String(err)));
  }
}

function render(info) {
  document.getElementById("about-name").textContent = info.name || "";
  document.getElementById("about-description").textContent = info.description || "";
  document.getElementById("about-version").textContent = info.version
    ? "Version " + info.version
    : "";
  document.getElementById("about-copyright").textContent = info.copyright || "";
  document.getElementById("about-licence-name").textContent =
    info.licenseName || "MIT License";
  document.getElementById("about-licence-text").textContent = info.licenseText || "";

  if (info.homepage) {
    const row = document.getElementById("about-homepage-row");
    const button = document.getElementById("about-homepage");
    button.textContent = info.homepage;
    button.title = "Open " + info.homepage + " in your browser";
    button.addEventListener("click", openHomepage);
    row.hidden = false;
  }

  const list = document.getElementById("about-credits");
  list.textContent = "";
  for (const credit of info.credits || []) {
    const item = document.createElement("li");
    item.textContent = credit;
    list.appendChild(item);
  }
}

(async () => {
  try {
    render(await GetLicenceInfo());
  } catch (err) {
    showError("Could not read the licence details: " + (err.message || String(err)));
  }
})();
