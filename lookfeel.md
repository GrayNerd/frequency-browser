# MW Log – Look and Feel

How the MW Log UI looks and how to recreate it in another app. Everything here
comes from `frontend/src/theme.css` (palette), `frontend/src/style.css` (font
stack), and the Svelte components (layout, controls, tables).

## 1. Design language

- **Dark-first, flat, high contrast.** No gradients, no glass effects. Solid
  panels, thin borders, small radii and soft black drop shadows.
- **One accent hue** drives panel borders, labels, legends, focus rings and
  table headers. Semantic colours (danger/success) appear only on messages,
  warnings and status text.
- **Three palettes:** Blue Mode (default), Dark Mode (grey, monochrome accent)
  and Light Mode. They are pure CSS-variable swaps of the same layout.
- **Every window shares the design:** main window, Settings, Map, Import and the
  Audio player all load the same tokens.
- Radii are small: 4px for controls, 6px for table/settings groups, 8px for
  dialogs, 10px for the main panels. Borders are 1px (controls, grids) or 2px
  (the main form and list panels). Shadows are black at 30–55% alpha.

## 2. Fonts and type scale

One system font stack, no bundled webfonts:

```css
font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", sans-serif;
```

Global defaults: `font-weight: 400`, `line-height: 1.5` on `:root` (the main
window body tightens this to `1`). Everything is normal weight except action
buttons, table headers and dialog titles.

| Element | Size | Weight | Colour |
| --- | --- | --- | --- |
| Form labels | `0.8rem` | 400 | `--accent` |
| Inputs / selects / textareas | `11pt` | 400 | `--fg` |
| Checkbox labels | `0.8rem` | 400 | `--accent` |
| Table text (Tabulator) | `0.8rem` | 400 (header 600) | `--fg` |
| Main action buttons | `14px` | bold | `--fg` |
| Settings tab buttons | `11pt` | bold | `--fg` |
| Settings fieldset legends | `10pt` | bold | `--accent` |
| Hints | `9pt` | 400, 75% opacity | inherits |
| Dialog titles (`h2`) | `13pt` | bold | `--accent` |
| Dialog/status messages | inherit | bold | `--fg` or `--danger` |

Labels sit above their inputs (`margin-bottom: 4px`, `3px` for compact rows).

## 3. Colour tokens

All colours are CSS custom properties on `:root`; a theme class on `<html>`
overrides them. **Blue Mode is the default** (plain `:root`), `html.theme-dark`
is the grey palette, `html.theme-light` the light one.

```css
:root {                      /* Blue Mode – default */
  color-scheme: dark;
  --bg: #1a1a2e;             /* window background */
  --bg-alt: #16213e;         /* form/list panels, table rows */
  --bg-panel: #1f2d4a;       /* buttons, dialogs, row hover */
  --bg-header: #0f3460;      /* inputs, table headers */
  --bg-hover: #1a2540;       /* button hover, alternating rows */

  --fg: #eee;               /* primary text */
  --fg-dim: #a0a0a0;         /* secondary text */
  --fg-muted: #ccc;          /* dialog body, hints */

  --accent: #00d9ff;         /* borders, labels, focus, headers */
  --accent-strong: #00b8d4;
  --border: #0f3460;         /* input + table grid lines */
  --border-strong: #4a90e2;  /* buttons, dialog borders, separators */

  --danger: #f44336;
  --danger-dark: #da190b;
  --success: #4caf50;
  --success-dark: #45a049;
  --success-fg: #a5d6a7;
}

html.theme-dark {            /* Dark Mode – grey, monochrome accent */
  color-scheme: dark;
  --bg: #1e1e1e;
  --bg-alt: #262626;
  --bg-panel: #303030;
  --bg-header: #3a3a3a;
  --bg-hover: #383838;

  --fg: #e8e8e8;
  --fg-dim: #a8a8a8;
  --fg-muted: #c8c8c8;

  --accent: #e8e8e8;
  --accent-strong: #c4c4c4;
  --border: #4a4a4a;
  --border-strong: #6f6f6f;
}

html.theme-light {           /* Light Mode */
  color-scheme: light;
  --bg: #f4f6f9;
  --bg-alt: #ffffff;
  --bg-panel: #e9eef5;
  --bg-header: #dbe6f2;
  --bg-hover: #eef3f9;

  --fg: #1e2430;
  --fg-dim: #5f6b7a;
  --fg-muted: #4a5563;

  --accent: #1a73b8;
  --accent-strong: #155a91;
  --border: #c6d2df;
  --border-strong: #2f6fb5;

  --danger: #c0392b;
  --danger-dark: #a93226;
  --success: #2e7d32;
  --success-dark: #256428;
  --success-fg: #1b5e20;
}
```

Token usage:

| Token | Used for |
| --- | --- |
| `--bg` | window/app background |
| `--bg-alt` | main form and list panels, table rows |
| `--bg-panel` | buttons, dialog surface, table row hover |
| `--bg-header` | input backgrounds, table headers |
| `--bg-hover` | button hover, even table rows |
| `--fg` / `--fg-dim` / `--fg-muted` | primary / secondary / muted text |
| `--accent` | panel borders (2px), labels, legends, focus rings, table header text |
| `--border` | control borders, table grid lines |
| `--border-strong` | button borders, dialog borders, section separators |
| `--danger` | errors, warning questions |
| `--success` / `--success-fg` | success messages, active selection in lists |

Native selects use a matching chevron, defined per theme:

```css
--select-arrow: url("data:image/svg+xml,%3Csvg ... stroke='%23a0a0a0' ...%3E");
/* dark theme stroke %23a8a8a8, light theme stroke %235f6b7a */
```

## 4. Applying a theme

Toggle classes on the document root; Blue Mode is the absence of both classes.

```js
function applyTheme(theme) {
  const root = document.documentElement;
  root.classList.toggle("theme-light", theme === "light");
  root.classList.toggle("theme-dark", theme === "dark");
  root.style.colorScheme = theme === "light" ? "light" : "dark";
}
```

Apply the saved theme **before first paint** so the window never flashes the
wrong palette. Also paint the native/webview window background to the theme's
`--bg`, since the webview can be exposed while loading or resizing:

| Theme | Native window background |
| --- | --- |
| Blue Mode | `rgb(26, 26, 46)` (`#1a1a2e`) |
| Dark Mode | `rgb(30, 30, 30)` (`#1e1e1e`) |
| Light Mode | `rgb(244, 246, 249)` (`#f4f6f9`) |

## 5. Layout and panels

- Main window padding `10px`; a flex row of two panels with a `10px` gap; the
  content area stacks the form and the list with an `8px` gap.
- **Main panels** (logging form, logging list): `background: var(--bg-alt)`,
  `border: 2px solid var(--accent)`, `border-radius: 10px`,
  `box-shadow: 0 6px 12px rgba(0, 0, 0, 0.3)`.
- Separators inside panels are `1px solid var(--border-strong)` lines.
- **Dialogs**: `background: var(--bg-panel)`, `border: 1px solid
  var(--border-strong)`, `border-radius: 8px`,
  `box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45)`, `padding: 16px`, over a
  `rgba(0, 0, 0, 0.55)` backdrop.
- **Settings groups**: `border: 1px solid var(--border-strong)`,
  `border-radius: 6px`, `padding: 6px 12px 8px`.

## 6. Controls

**Text inputs, selects, textareas**

```css
box-sizing: border-box;
padding: 2px 7px;
font-size: 11pt;
font-weight: 400;
color: var(--fg);
background: var(--bg-header);
border: 1px solid var(--border);
border-radius: 4px;
transition: all 0.3s;
```

Compact form rows pin inputs and selects to `height: 1.4rem`. Selects replace
the native chrome:

```css
select {
  height: 1.4rem;
  padding: 0 28px 0 7px;
  line-height: 1.2;
  -webkit-appearance: none;
  appearance: none;
  background-image: var(--select-arrow);
  background-repeat: no-repeat;
  background-position: right 10px center;
}
```

**Focus** (the only state that changes a border):

```css
input:focus, select:focus, textarea:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 2px rgba(0, 217, 255, 0.2);
}
```

Note the ring is a fixed cyan even in the grey and light themes.

**Checkboxes** are `15px × 15px` with `accent-color: var(--accent)`.

**Buttons** – the only place button colours are defined (theme.css):

```css
button {
  background: var(--bg-panel);
  color: var(--fg);
  border: 1px solid var(--border-strong);
}
button:hover:not(:disabled) { background: var(--bg-hover); }
button:disabled { opacity: 0.6; cursor: not-allowed; }
```

Components add layout only: `padding: 5px 13px`, `border-radius: 4px`,
`font-weight: bold`, `font-size: 14px`, `transition: all 0.3s`, and a
`translateY(-1px)` lift on hover. Compact buttons on the QSL row are
`height: 1.4rem`, `padding: 0 7px`, `0.8rem` text.

## 7. Tables (Tabulator)

```css
.tabulator            { background: transparent; border: none; font-size: 0.8rem; }
.tabulator-header     { background: var(--bg-header); color: var(--fg);
                        font-weight: 600; border: none; }
.tabulator-col        { background: var(--bg-header); border-right: 1px solid var(--border); }
.tabulator-row        { background: var(--bg-alt); color: var(--fg);
                        border-bottom: 1px solid var(--border); height: 25px; }
.tabulator-row:hover  { background: var(--bg-panel); }
.tabulator-row.tabulator-row-even { background: var(--bg-hover); }
.tabulator-cell       { border-right: 1px solid var(--border);
                        padding: 2px 8px; line-height: 1.2;
                        vertical-align: middle; }
```

The list panel itself is transparent-bordered (`border-radius: 6px`) inside the
main list panel.

## 8. Light-mode quirks

Light Mode keeps the structure but forces readability:

```css
html.theme-light .form-container,
html.theme-light .form-container label,
html.theme-light .form-container span,
html.theme-light .form-container input,
html.theme-light .form-container select,
html.theme-light .form-container textarea {
  color: #000 !important;
}

/* Labels stay accented after the black-text override. */
html.theme-light .form-container label { color: var(--accent) !important; }
```

Dark Mode is fully monochrome: the accent itself becomes `#e8e8e8`, so panels,
labels and focus highlights are grey rather than blue.

## 9. Recreating it elsewhere – checklist

1. Copy the three token blocks above into a shared `theme.css`; keep the names
   (`--bg`, `--bg-alt`, `--bg-panel`, `--bg-header`, `--bg-hover`, `--fg`,
   `--fg-dim`, `--fg-muted`, `--accent`, `--border`, `--border-strong`,
   `--danger`, `--success`).
2. Set the font stack and `line-height: 1.5`, `font-weight: 400` globally.
3. Apply `theme-light` / `theme-dark` classes on `<html>` before first paint and
   set `color-scheme` to match.
4. Style controls with the metrics in section 6 (11pt text, 1.4rem rows, 4px
   radius, `--bg-header` fill, `1px --border`, accent focus ring).
5. Wrap content in panels with a `2px` accent border, `10px` radius and the
   soft shadow; use `--bg-alt` inside.
6. Use `--bg-header` for table headers, `--bg-alt`/`--bg-hover` for rows and
   `1px --border` for every grid line.
7. Paint native window/webview backgrounds to the theme's `--bg` (section 4).
8. Keep shadows black and subtle, radii small, and never introduce a second
   accent hue – the palette has exactly one accent per theme.
