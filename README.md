# VDesignLab

Precision 2D laser cutting CAD studio with millimeter-exact vector tools, line-to-polygon joining, selectable millimeter measurements, and true 1:1 scale **SVG** and **AutoCAD R12 DXF** export.

## Core Capabilities

- **Vector Drawing Tools**: Pen Draw (`P`), Line (`L`), Rectangle (`R`), Circle (`C`), Select/Transform (`V`), and Pan (`H`).
- **Join Lines into Polygons (`J`)**: Stitch any 2 or more selected or touching lines into a closed, editable polygon (and explode polygons back into lines anytime).
- **Selectable Millimeter Measurements**: Dynamic millimeter rulers, live dimension HUD, clickable measurement annotations (click to include in export, double-click to edit exact `mm` values), and a dedicated **Dims** panel.
- **Laser Operation Layers**: Industry-standard Cut (`#DC2626` / `LASER_CUT`), Score (`#2563EB` / `LASER_SCORE`), and Engrave (`#0F172A` / `LASER_ENGRAVE`) color layers.
- **True 1:1 mm Export (SVG & DXF)**:
  - **SVG**: Physical millimeter `width`/`height` and `viewBox`, configurable laser hairline stroke widths (`0.01 mm`–`0.25 mm`), and optional selected measurements layer.
  - **DXF**: AutoCAD R12 (`AC1009`) metric millimeter (`$INSUNITS = 4`) with bottom-left Cartesian origin, true fillet arcs, closed polylines, ACI laser layers, and `MEASUREMENTS_MM` annotations.

## Web Development

```bash
npm install
npm run dev
```

## Desktop App Development (Electron)

```bash
npm install
npm run electron:dev
```

## Building Desktop Binaries Locally

Generate native installers and executables into `./release/`:

```bash
# Current OS
npm run dist

# Platform-specific targets
npm run dist:mac     # macOS .dmg + .zip (arm64 & x64)
npm run dist:win     # Windows NSIS installer .exe + portable .exe (x64)
npm run dist:linux   # Linux .AppImage + .deb (x64)
```

## Publishing a GitHub Release with Desktop Binaries

This repository includes `.github/workflows/release.yml`, which automatically compiles and attaches macOS (`.dmg`, `.zip`), Windows (`.exe` installer & portable), and Linux (`.AppImage`, `.deb`) binaries to a GitHub Release whenever a version tag is pushed:

```bash
git add .
git commit -m "Release v1.0.0"
git tag v1.0.0
git push origin main --tags
```

You can also trigger a dry-run binary build anytime from the **Actions** tab using **Run workflow** (`workflow_dispatch`).
