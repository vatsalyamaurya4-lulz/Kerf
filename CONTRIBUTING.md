# Contributing to VDesignLab

Contributions, bug reports, and feature requests are welcome.

## Development Workflow

1. Fork the repository and create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. Install dependencies and start the development server:
   ```bash
   npm install
   npm run dev
   ```
3. Before opening a pull request, verify TypeScript types and the production build pass cleanly:
   ```bash
   npm run lint
   npm run build
   ```
4. Commit your changes with clear, descriptive messages and open a pull request describing the change and how it was tested.

## Geometry & Export Standards

- Store all internal CAD coordinates and dimensions directly in **millimeters (mm)**.
- Ensure exported `.svg` files preserve `width="...mm" height="...mm"` 1:1 physical scaling.
- Ensure exported `.dxf` files remain compliant with **AutoCAD R12 (`AC1009`)** metric conventions so LightBurn, RDWorks, and standard CAD software import them without errors.
