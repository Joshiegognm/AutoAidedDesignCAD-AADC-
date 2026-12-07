# AADC 2D CAD Studio

A browser-based, full-stack 2D drafting workspace for the AutoAidedDesignCAD (AADC) project. The first release is intentionally 2D-only: it focuses on technical drawing, object editing, layers, dimensions, and file exchange rather than 3D modelling.

## Run in GitHub Codespaces (recommended)

1. Open the AADC repository in GitHub Codespaces.
2. Upload/extract this project into the repository root, keeping the `client`, `server`, and `shared` folders.
3. Open the Codespaces terminal and run:

   ```bash
   npm install
   npm run dev
   ```

4. Codespaces should offer to open forwarded port **5173**. Open that port to use the CAD workspace. The Express API runs on port **3001**.

Use `Ctrl+C` in the terminal to stop both development services.

## Local development

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

## Production build

```bash
npm install
npm run build
NODE_ENV=production npm start
```

The production server serves the Vite build and the API from the same Express process. Project data is stored in `server/data/projects.json` and is created automatically when the first project is saved.

## The 50 core 2D tools

| Category | Tools |
|---|---|
| Draw (12) | Select, Line, Polyline, Rectangle, Circle, Arc, Ellipse, Polygon, Point, Text, Hatch, Spline |
| Modify (19) | Erase, Move, Copy, Rotate, Scale, Mirror, Offset, Trim, Extend, Fillet, Chamfer, Stretch, Array, Align, Break, Join, Explode, Group, Ungroup |
| Annotate (7) | Linear Dimension, Aligned Dimension, Radius Dimension, Diameter Dimension, Angular Dimension, Distance, Area |
| Layers (5) | New Layer, Set Current Layer, Layer Visibility, Layer Lock, Layer Properties |
| View (7) | Grid, Snap, Ortho, Pan, Zoom In, Zoom Out, Zoom Extents |

This is a starter drafting engine. The core drawing and transform flows are implemented, while advanced CAD operations use deliberately simplified 2D geometry rules. Fillet currently produces a straight corner approximation; trim/extend are line-intersection based; offset currently supports selected lines. It is not a full AutoCAD-compatible geometry kernel.

## File exchange

- **DXF import:** supports common `LINE`, `CIRCLE`, `ARC`, `LWPOLYLINE`, and `TEXT` records.
- **DXF export:** writes lines, circles, arcs, polylines/polygons, rectangles, and text.
- **SVG export:** exports visible vector geometry for sharing or use in other drawing tools.

DXF is a broad interchange format; unsupported entity types, blocks, dimensions, external references, and some advanced curve data are not yet preserved.

## Stack

- **Frontend:** React 18, TypeScript, Vite, SVG drafting viewport
- **Backend:** Node.js, Express REST API
- **Persistence:** JSON project store on the server
- **Shared model:** typed CAD project, entity, point, and layer definitions

## API

- `GET /api/health` — service health
- `GET /api/projects` — list drawings
- `POST /api/projects` — create a drawing
- `GET /api/projects/:id` — open a drawing
- `PUT /api/projects/:id` — save a drawing
- `POST /api/projects/:id/duplicate` — duplicate a drawing
- `DELETE /api/projects/:id` — remove a drawing

## Keyboard shortcuts

- `Ctrl+S` — save
- `Ctrl+Z` / `Ctrl+Y` — undo / redo
- `Esc` — cancel the active command
- `Enter` — finish a polyline, spline, or area measurement
- `F7` — grid, `F8` — ortho, `F9` — snap
- Common command shortcuts are shown beside tools. The command line also accepts tool names, aliases, and commands such as `SAVE`, `NEW`, `UNDO`, and `REDO`.

## Next milestone: 60 additional capabilities

A structured expansion specification for 60 additional 2D CAD capabilities is included in [`AADC-60-FEATURE-EXPANSION.md`](AADC-60-FEATURE-EXPANSION.md). These are planned additions, not features already present in this starter build. The specification is organized into geometry, modify, selection, precision drafting, annotation, and drawing-management phases.

## Current scope

AADC Studio currently provides a single-user local project workspace. Authentication, multi-user collaboration, cloud sync, database migrations, DWG support, parametric constraints, layouts/plotting, blocks, and 3D are outside this first 2D milestone and should be added as separate planned features.
