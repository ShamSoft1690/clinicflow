# CLENQI — Option 03: Modular Care Matrix

This is an isolated brand-asset proposal. It does **not** replace or modify the production logo.

## Identity
- Concept: Modular Care Matrix
- Primary: Deep Forest Green `#0F3D34`
- Secondary: Dark Teal `#165B5B`
- Accent: Muted Sage `#7DA396`
- Light surface: Soft Mint `#D8ECE5`
- Dark surface: Graphite `#1E2424`

## Source assets
- `svg/clenqi-mark.svg` — scalable symbol
- `svg/clenqi-horizontal.svg` — primary horizontal lockup
- `svg/clenqi-monochrome.svg` — single-colour mark
- `svg/clenqi-reverse.svg` — white/reverse mark
- `svg/clenqi-dark.svg` — dark-surface lockup
- `svg/android-foreground.svg` — Android adaptive foreground
- `svg/android-monochrome.svg` — Android 13+ themed icon layer

## Generate PNG exports
From the repository root:
```bash
npm install
node branding/clenqi-option-3/scripts/export-assets.mjs
```
Requires the project's existing `sharp` dev dependency. Exports are written to `branding/clenqi-option-3/png/`.

## Export matrix
- favicon: 16, 32, 48 px
- PWA: 192, 512 px
- iOS / Apple touch: 180, 1024 px
- Android launcher: 48, 72, 96, 144, 192, 432 px
- Android adaptive foreground and monochrome layers: 432 px
- Social / presentation: 512 and 1024 px

## Approval gate
Do not copy these files into production paths, update manifests, or regenerate live app icons until the user explicitly approves the final package.
