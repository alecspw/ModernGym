---
name: openGym
description: A self-hosted training log that plans your next lift and reads your progress back to you.
colors:
  brand-lime: "#a3e635"
  brand-lime-light: "#84cc16"
  brand-ink-light: "#4a7a0e"
  on-lime: "#0c0e12"
  page-dark: "#000000"
  elevated-dark: "#0e0e10"
  card-dark: "#1c1c1e"
  raised-dark: "#2c2c2e"
  control-dark: "#3a3a3c"
  page-light: "#f2f2f7"
  card-light: "#ffffff"
  pressed-light: "#ececef"
  control-light: "#e3e3e8"
  label-dark: "#ffffff"
  label-light: "#000000"
  label-secondary-dark: "rgba(235,235,245,.60)"
  label-secondary-light: "rgba(60,60,67,.75)"
  status-orange: "#ff9f0a"
  status-red: "#ff453a"
typography:
  large-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-.028em"
  title:
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-.021em"
  body:
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.29
    letterSpacing: "-.01em"
    fontFeature: "tnum"
  subhead:
    fontSize: ".9375rem"
    fontWeight: 400
    lineHeight: 1.33
  footnote:
    fontSize: ".8125rem"
    fontWeight: 400
    lineHeight: 1.38
  caption:
    fontSize: ".75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  control-sm: "8px"
  control: "10px"
  card: "12px"
  card-lg: "16px"
  sheet: "22px"
spacing:
  half: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  pad: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.brand-lime}"
    textColor: "{colors.on-lime}"
    rounded: "{rounded.card}"
    height: "44px"
  segmented-track:
    backgroundColor: "{colors.control-dark}"
    rounded: "{rounded.control}"
    padding: "2px"
  segmented-thumb:
    rounded: "{rounded.control-sm}"
  card:
    backgroundColor: "{colors.card-dark}"
    rounded: "{rounded.card-lg}"
    padding: "16px"
  sheet:
    backgroundColor: "{colors.elevated-dark}"
    rounded: "{rounded.sheet}"
---

# Design System: openGym

The source of truth is `frontend/src/index.css` (tokens at the top, fallbacks at the end). This file
describes how to use it. `frontend/src/a11y-contrast-transparency.test.js` measures the contrast
rules below, so a token change that breaks one fails the build.

## Overview

**Creative North Star: "A precise instrument on a dark gym floor"**

openGym is calm, exact and focused. The surfaces are matte black and white with a few grey steps
between them. Numbers are what you look at: the weight, the reps, the rest clock. Everything else
steps back so those stay legible from arm's length, mid-set, with sweaty hands.

The moments that carry the product are the live set with its rest timer on the workout screen, the
3D movement figure and the progress charts. Lime is a "live" mark, not a decoration: it says this
set, this action, this new record.

The system started from four rules, and they still hold: one type scale at mostly regular weight,
a neutral surface ramp, hairlines instead of borders, and motion that acknowledges rather than
animates.

**Key Characteristics:**
- Dark theme on a true black page with layered greys; light theme on an off-white page with white cards.
- One accent, lime, spent on a few percent of any screen.
- Liquid Glass on the navigation layer only.
- Tabular figures everywhere, sentence case everywhere.
- Every text role measured at 4.5:1 or better on every surface it sits on.

## Colors

A neutral ramp in two themes, one lime accent, and system status colours for state.

### Primary
- **Brand lime** (`--acc`, dark theme): the primary action (Finish, Skip, the tab bar's Start disc),
  the current set, the selected day or tab, progress fills, PR and new-record marks. Text on it is
  the near-black on-lime (12.8:1).
- **Light lime** (`--acc` in the light theme): the next shade of the same lime. A labelled control on
  it (Finish, Skip, Start) is named by its near-black label (9.8:1), so the fill needs no 3:1 against
  the page (WCAG 1.4.11; it is 1.8:1). Where lime is the only sign of a thing (a progress fill) it
  carries a 1px edge in the ink shade (`--acc-edge`, 4.6:1 on the page, 5.2:1 on a card).
- **Lime ink** (`--acc-ink`): the accent as words, icons and focus rings. The fill itself in the dark
  theme; a darker shade in the light theme (4.6:1 on the page, 5.2:1 on a card). Other accent
  presets (sky, orange, violet, pink, red, teal, gold, lime) keep the same contract per preset.

### Neutral
- **Page** (`--bg`): black / `#f2f2f7`.
- **Elevated** (`--bg-el`): sheets and bars.
- **Card** (`--surface`): grouped lists and cards; white in the light theme.
- **Pressed / nested** (`--surface-2`) and **control** (`--surface-3`): pressed rows, segmented tracks, switches off.
- **Raised** (`--surface-raised`): what floats (dialogs, tooltips, the rest timer's opaque fallback).
- **Labels**: `--label` (primary), `--label-2` (secondary), `--label-dim` (quiet text that is still
  read), `--label-3` and `--label-4` (placeholders, disabled things and hairline icons only, never
  text to read).

### Measured contrast (WCAG ratio)

| Role | Dark: page / card / raised | Light: page / card / raised |
| --- | --- | --- |
| `--label` | 21.0 / 17.0 / 13.9 | 18.8 / 21.0 / 21.0 |
| `--label-2` | 6.4 / 6.0 / 5.3 | 4.9 / 5.2 / 5.2 |
| `--label-dim` | 5.4 / 5.2 / 4.7 | 4.9 / 5.2 / 5.2 |
| `--acc-ink` (brand) | 13.9 / 11.3 / 9.2 | 4.6 / 5.2 / 5.2 |
| `--acc` fill | 13.9 / 11.3 / 9.2 | 1.8 / 2.0 / 2.0 (labelled; lone marks take `--acc-edge`, 4.6 / 5.2 / 5.2) |
| `--label-3` (not for text) | 2.4 / 2.7 / 2.6 | 1.7 / 1.7 / 1.7 |

Increase Contrast (`prefers-contrast: more`) firms up the secondary labels, the hairlines and the
system colours, and turns glass solid.

### Named Rules
**The Live Mark Rule.** Lime appears only on the primary action, the current or live set, the
selection, and PR or new-record marks. A hint line, a back link, an icon tile, a quote rule or an
eyebrow is never lime; give it `--label` or `--label-2`.

**The Lime Edge Rule.** In the light theme, lime that stands alone (no label on it) takes `inset 0 0 0 1px var(--acc-edge)`.

**The No Glow Rule.** No coloured halos, no gradients on content chrome (the glass rim is the one gradient). A lifted control gets a neutral
shadow with an offset, or nothing.

## Typography

**Body Font:** the platform's system face (SF Pro on Apple devices, Segoe UI, Roboto), one family.

**Character:** the iPhone's text styles in rem, so the reader's own text size and zoom scale the
words and the layout together.

### Hierarchy
- **Large title** (600, 2.125rem; 1.875rem under 420px wide): the screen title, in sentence case.
- **Title** (600, 1.25rem): card titles, an exercise name, section heads.
- **Body** (400, 1.0625rem): row titles and running text.
- **Subhead / Callout** (400, .9375rem / 1rem): values and secondary lines; inputs.
- **Footnote** (400, .8125rem): subtitles, the small line over a title, column heads.
- **Caption** (400, .75rem / .6875rem): meta, axis text, tab labels (11px is the floor).

### Named Rules
**The Tabular Rule.** Every figure is tabular (`font-variant-numeric: tabular-nums` on the body), so
a ticking clock or a column of weights never jitters.

**The Prose Rule.** Help and explanation text (section footers, empty states) sets at `--lh-prose` (1.45) and no wider than `--measure` (62ch); row titles keep `--lh-body`.

**The Sentence Case Rule.** No uppercase, no tracked-out labels. Column heads, eyebrows and section
labels are footnote size, weight 600, `--label-2`, written the way the sentence is written.

## Layout

A single column, at most 560px wide, with 16px side padding (`--pad`). Spacing follows a 4px grid
(4, 8, 12, 16, 24, 32); a 2px half-step is allowed inside tight controls for optical alignment
(a segmented thumb's inset, a chip's vertical padding). Rows in a list sit 2 to 8 apart, groups 12
to 24, sections 24 to 32. Large geometry (the room left for the tab bar, the docked timer, a sticky
header's scroll padding) is computed from the safe-area insets, not from the grid.

Touch targets are at least 44px. Controls painted smaller (a 36px icon button, a switch, a small
button) widen their hit area with an invisible `::before`, vertically only where a neighbour sits
beside them.

Text scales with the user's font size: the type scale is in rem from a 100% root, and the layout
is checked at 200% zoom. The iOS app's WebView does not follow Dynamic Type on its own (the root is
not `-apple-system-body`); that is a known gap, not a decision.

## Elevation & Depth

Depth comes from tonal steps and hairlines, not shadows. In the dark theme a lifted surface is one
grey step lighter with a hairline of light; in the light theme it is white with a soft neutral
shadow.

### The glass material (navigation layer only)

Apple's Liquid Glass, drawn in CSS. One material, defined once as tokens in `:root` and applied by
one rule near the end of `index.css`:

- `--glass-tint`: 55% (`rgba(30,30,32,.55)` dark, `rgba(255,255,255,.55)` light). Content flows
  under it with its colour carried through.
- `--glass-blur`: `blur(20px) saturate(190%)` with a touch of brightness (.94 dark, 1.06 light).
- `--glass-rim`: the lensing edge, a gradient border brightest at the top-left corner (the tint
  fills the padding box, the rim gradient the border box behind it).
- `--glass-inner`: a 1px inner light line along the top and the left.
- `--glass-band`: a soft highlight inside the top edge (a pseudo-element), brighter for a moment on press.
- `--glass-shadow`: a soft neutral drop shadow.
- `--glass-pill`: the lens under a selected tab or segment, and the timer's small buttons.
- Refraction: in Chromium (Android, desktop) the tab bar and the rest timer also bend their
  backdrop through one small SVG displacement filter (`#lg` in `index.html`, enabled by
  `:root[data-refract]` from `main.jsx`). Safari and the iOS WebView cannot run `url()` in
  `backdrop-filter` and keep blur plus highlights.
- `--glass-fill`: the opaque stand-in.

**Legibility without opacity.** Words on glass are weight 600 with a soft shadow
(`--glass-text-shadow`: a dark one in dark, a light halo in light); secondary words take
`--glass-label-2` (80% / 90% grey); and a scroll-edge scrim (`--scrim-*`, the page colour)
fades content before it passes under a bar. Measured over a mid grey and the lime (dark) or a mid
grey and dark text (light), after the scrim:

| On glass | Dark | Light |
| --- | --- | --- |
| `--label` | 13.1 / 10.5 | 16.3 / 13.6 |
| `--glass-label-2` | 7.7 / 6.3 | 6.6 / 5.6 |
| selected tab ink on its pill | 5.6 / 4.6 | 6.8 / 6.7 |

**Shapes.** Glass floats: the tab bar is a capsule inset 12px from the sides and 8px above the home
indicator, with a pill under the selected tab that slides (transform only). The rest timer, the
toast, the bulk bar and back-to-top are capsules too. Top bars are transparent, a scroll-edge scrim
under the status bar and the pinned headers, with glass capsule buttons: the back or minimise button
alone, and each group of actions sharing one capsule (`.hdr-actions`; the workout's devices, more
and Finish; Stats' report and history), so a group blurs once, not per button. The sync status icon (`SyncIcon`) is the first button of the capsule on the five tab
screens; its red or yellow trouble fill is a flat circle inside the capsule, never a second glass. Stats' section tabs
are a glass capsule with a pill thumb. A sheet's top (grabber and title) is glass; from 64px down it
is solid, since its body is content.

**Where it is not:** lists, set rows, cards, charts, sheets' bodies and text blocks; the connection
banner and the status strip (text over content, so a scrim instead). The dim behind a sheet has no
blur. Badges over an animation or a photo are solid dark pills.

### Named Rules
**The Glass Does Not Sample Glass Rule.** Two glass surfaces never stack; a control group shares one
capsule (Apple's GlassEffectContainer).

**The Four Blurs Rule.** At most four blurred surfaces are on screen at once (measured: Stats four
with the rest timer up, the workout screen three). Blur is recomposited every scroll frame, the most
expensive thing on an Android WebView; refraction is limited to the two large capsules.

**The Accessible Glass Rule.** Reduce Transparency, and a WebView without `backdrop-filter`, get the
opaque fill (end of `index.css`; every blurred selector must be listed there, a test checks it).
Increase Contrast turns glass solid with a firm rim and the plain secondary label. Reduce Motion
stops every transition: the tab pill jumps instead of sliding, nothing shimmers.

### Shadow Vocabulary
- **Floating glass** (`--glass-shadow`: `0 8px 24px rgba(0,0,0,.45)` dark; a .5px hairline plus `0 8px 24px rgba(0,0,0,.1)` light).
- **Start disc** (`0 4px 12px -4px rgba(0,0,0,.35)`): a neutral lift under the tab bar's Start button.

## Shapes

Gently rounded, never pill-shaped by default. Controls 8 to 10px (`--r-sm`, a segmented track
10px), cards 12 to 16px (`--r`, `--r-card`, `--r-lg`), sheets and the toast 22px (`--r-xl`). A
nested shape takes the outer radius minus the padding between them: the segmented thumb is 8px
inside a 10px track with 2px padding. Round only what is round by meaning (icon buttons, the set
tick, the Start disc, chips).

Icons are one drawn set (`components/Icon.jsx`) at 1em, stroke 1.7 (`--icon-stroke`), in the colour
of the text beside them. The tab bar draws its icons at 25px.

## Components

### Buttons
- **Shape:** 12px radius; at least 44px tall for anything used mid-set.
- **Primary:** brand lime with the on-lime label. One per screen region: Finish, Skip, Add to my plan.
- **Secondary:** the pressed surface (`--surface-2`) with the label colour.
- **Motion tokens:** `--fast` 140ms, `--med` 220ms, `--slow` 320ms, `--sheet` 420ms, `--draw` 700ms, all on `--ease`; sheets alone use `--spring` (a critically damped `linear()` curve, ~2% overshoot).
- **Press:** scale to .97 (round ones .92, cards .985) on pointer-down within 140ms; rows fill instead of moving.
- **Focus:** a 2.5px ring in `--acc-ink`, 2px off the edge, on every focusable control.

### Segmented control
- **Track:** `--surface-3` (dark) or a 12% grey (light), 10px radius, 2px padding.
- **Thumb:** the card colour, 8px radius, a small neutral shadow, sliding on `--ease` over 220ms.
- Unselected segments are `--label-2` at weight 400.

### Cards and lists
- **Corner style:** 14 to 16px. **Background:** `--surface`. **Border:** none; rows are split by
  hairlines inset past the icon rail. **Padding:** 16px.
- Icon tiles (29px box) are monochrome: no tile fill, the glyph in `--label-2`. Red (`--red-ink`) only for a destructive row; lime only on the primary menu action. Category is carried by the glyph and the label, not by colour.

### Navigation
- **Tab bar:** a floating glass capsule; labels 11px weight 600 in `--glass-label-2`; the selected
  tab on a sliding glass pill, in `--glass-ink`; the centre Start disc in lime (orange while a
  workout runs), raised half out of the capsule.
- **Screen header:** a large title at weight 600 in sentence case, a subhead under it, glass capsule
  buttons on the right (44px alone, a shared capsule for a group). Settings pages open with a back
  link in the label colour.
- **Bottom sheets:** a 22px top radius, a glass top region with the grabber, a solid body.

### Rest timer (signature)
One row: the clock (28px, weight 600, tabular) and its controls in a floating glass capsule, with a
thin progress line inside the top edge in lime (edged in the light theme). Above the tab bar on most
screens, above the home indicator on the workout screen. A 1px lime ring while a timed set runs.
Press: glass controls scale to .97 and their highlight brightens (transform and opacity, 140ms).

## Do's and Don'ts

### Do:
- **Do** take every colour, radius and blur from a token in `index.css`; add a token before adding a one-off.
- **Do** use `--acc-ink` for accent words and focus rings, `--acc` only for fills.
- **Do** measure new text against the surfaces it sits on, in both themes, and extend `a11y-contrast-transparency.test.js` when a new combination appears.
- **Do** list any new blurred surface in both opaque fallbacks at the end of `index.css`.
- **Do** keep spacing on the 4px grid, with 2px half-steps only inside tight controls.

### Don't:
- **Don't** put glass on content: lists, set rows, cards, charts, sheets' bodies or text.
- **Don't** use lime for decoration: hint lines, eyebrows, back links, icon tiles, borders.
- **Don't** use gradients or coloured glows outside the glass rim and the scroll-edge scrims.
- **Don't** write uppercase or tracked-out labels.
- **Don't** animate layout properties or use `transition: all`; transition colour, background, border, opacity and transform.
- **Don't** use bounce or elastic easing on controls (spring only for sheets); `--ease` (`cubic-bezier(.32,.72,0,1)`) is the curve.
