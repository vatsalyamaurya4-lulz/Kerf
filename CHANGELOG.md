# Changelog

All notable changes to **VDesignLab** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-26

### Added
- **VDesignLab 2D Laser CAD Studio** with millimeter-exact drafting bed, dynamic top/left rulers, adaptive grid, and magnetic endpoint/midpoint/center snapping.
- **Drawing & Editing Tools**: Pen Draw with path simplification, Line, Rectangle (with corner fillet radius), Circle, Select/Transform handles, multi-select marquee, keyboard nudging, and full Undo/Redo history.
- **Line-to-Polygon Joining**: Automatic nearest-endpoint stitching for joining 2+ selected or touching lines into closed polygons, plus polygon vertex editing and explode-back-to-lines support.
- **Selectable Millimeter Measurements**: Toggleable architectural dimension callouts on canvas and in the Dims inspector, inline double-click millimeter editing, and per-measurement export selection.
- **True 1:1 Scale SVG Export**: Millimeter-scaled `.svg` output with grouped `Cut`, `Score`, and `Engrave` layers, configurable laser hairline stroke widths, and optional selected measurement annotations.
- **AutoCAD R12 DXF Export**: Metric `.dxf` (`AC1009`, `$INSUNITS=4`) export with native `LINE`, `CIRCLE`, `ARC`, `POLYLINE`, and `TEXT` entities, bottom-up CAD coordinate orientation, and color-coded laser layers (`LASER_CUT`, `LASER_SCORE`, `LASER_ENGRAVE`, `MEASUREMENTS_MM`).
- **GitHub CI & Release Workflows**: Automated lint/build verification and tagged release artifact packaging.
