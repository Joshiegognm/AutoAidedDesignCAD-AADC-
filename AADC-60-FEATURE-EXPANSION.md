# AADC 2D CAD Studio — 60-feature expansion

This document defines the next product milestone beyond the existing 50-tool starter set. It is a development specification, not a claim that these 60 capabilities are already implemented in the current application.

The application remains **2D-only** in this milestone. The goal is a more complete technical drafting workflow: precise construction, selection, modification, annotation, layer control, reusable symbols, and printable drawing sheets.

## A. Additional drawing and geometry tools

1. **Construction line (XLINE)** — create an infinite reference line that does not behave like a finite segment.
2. **Ray** — create a one-direction reference line extending from a base point.
3. **Multiline (MLINE)** — draft parallel line sets with configurable spacing and alignment.
4. **Donut** — create filled rings using inner and outer diameters.
5. **Revision cloud** — mark drawing revisions with adjustable arc size.
6. **Boundary detection** — generate a closed polyline from an enclosed region.
7. **Region creation** — convert closed planar outlines into region-like editable objects.
8. **Wipeout** — mask geometry behind a selected polygonal area.
9. **Centerline** — create associative or linked centerlines between parallel edges.
10. **Center mark** — add center marks to circles and arcs.

## B. Additional modify and geometry-edit tools

11. **True radius fillet** — replace the current straight-corner approximation with an actual tangent-radius arc.
12. **Distance chamfer** — specify one or two chamfer distances.
13. **Lengthen** — change a line or open polyline length by delta, total length, or percentage.
14. **Break at two points** — remove a selected portion of a line or curve while retaining both remaining pieces.
15. **Divide** — place evenly spaced point markers or split geometry into equal segments.
16. **Measure along geometry** — place markers at a specified interval along a line or polyline.
17. **Reverse direction** — reverse the vertex order of a polyline.
18. **Edit polyline vertices** — move, add, remove, and convert individual vertices.
19. **Close/open polyline** — toggle a polyline between open and closed states.
20. **Precision join** — join multiple compatible segments using a configurable endpoint tolerance.

## C. Selection and transformation tools

21. **Window selection** — select only objects fully inside a left-to-right selection rectangle.
22. **Crossing selection** — select objects touched by a right-to-left selection rectangle.
23. **Lasso selection** — select objects enclosed or crossed by a freehand boundary.
24. **Quick Select** — filter entities by type, layer, color, linetype, or other properties.
25. **Select Similar** — select entities matching a chosen object's type and properties.
26. **Named group manager** — create, rename, edit, and select named object groups.
27. **Polar array** — distribute copies around a center point by count and angle.
28. **Rectangular array** — create rows and columns with independent spacing.
29. **Path array** — distribute copies along a line, arc, or polyline path.
30. **Reference-based transform** — scale or rotate an object by matching source and destination reference lengths/angles.

## D. Precision drafting and cursor assistance

31. **Endpoint object snap** — snap to line and polyline endpoints.
32. **Midpoint object snap** — snap to segment midpoints.
33. **Center object snap** — snap to circle, arc, and ellipse centers.
34. **Quadrant object snap** — snap to the four cardinal points of circles and arcs.
35. **Intersection object snap** — snap to actual intersections between entities.
36. **Perpendicular object snap** — construct a point perpendicular to a selected segment.
37. **Tangent object snap** — construct tangent points on circles and arcs.
38. **Nearest object snap** — snap to the nearest point on supported geometry.
39. **Polar tracking** — guide cursor movement at configurable angle increments.
40. **Dynamic input** — show and accept live distance, angle, coordinate, and command values near the cursor.

## E. Annotation and drafting standards

41. **Multiline text (MTEXT)** — create and edit paragraph text with width, alignment, and formatting controls.
42. **Text styles** — define reusable font, height, width-factor, and annotation settings.
43. **Dimension styles** — control units, precision, arrows, text height, offsets, and tolerances consistently.
44. **Baseline dimensions** — create dimensions from a shared datum.
45. **Continue dimensions** — continue a dimension chain from the previous dimension.
46. **Ordinate dimensions** — dimension X or Y coordinates from a defined origin.
47. **Geometric tolerances** — add tolerance frames and datum references as 2D annotations.
48. **Multileaders** — create leaders with configurable arrowheads, landing, and text blocks.
49. **Drafting tables** — insert editable tables for schedules, notes, and title information.
50. **Hatch library** — support solid, ANSI-style, crosshatch, and user-configurable hatch patterns with scale and angle.

## F. Layers, reusable content, files, and output

51. **Freeze/thaw layers** — separate layer freezing from ordinary visibility toggling.
52. **Layer isolate/unisolate** — temporarily show one or more working layers and restore the prior state.
53. **Layer rename/delete/merge** — manage layer lifecycle while safely reassigning entities before deletion.
54. **Layer filters and states** — save named layer visibility, lock, and current-layer configurations.
55. **Match Properties (MA)** — copy layer, color, linetype, lineweight, and other compatible properties between objects.
56. **2D blocks** — create, insert, rename, edit, and reuse named symbol definitions with insertion points and scale/rotation.
57. **External references and underlays** — attach, reposition, scale, clip, and unload supported image/PDF/SVG references.
58. **Paper-space layouts** — create named sheets with page size, orientation, margins, and model-space viewports.
59. **Plot/print to PDF** — configure plot scale, lineweight display, monochrome output, and printable area.
60. **Drawing audit and purge** — detect invalid references, duplicate or unused definitions, and unused layers/styles; offer safe cleanup.

## Delivery phases

- **Phase 1 — Geometry quality:** 1–20. Prioritize real geometry algorithms and reliable editing behavior.
- **Phase 2 — Selection and precision:** 21–40. Add selection filters, object snaps, polar tracking, and dynamic input.
- **Phase 3 — Annotation standards:** 41–50. Add reusable styles and technical annotation.
- **Phase 4 — Drawing management and output:** 51–60. Add mature layer workflows, 2D blocks, references, layouts, PDF plotting, and audit tools.

## Engineering requirements

- Keep the existing React + TypeScript client, Node/Express API, and shared CAD data model unless a focused refactor is required.
- Put geometry operations in the CAD engine rather than embedding geometry math in UI event handlers.
- Make every edit undoable and redoable; persist new document settings with the project.
- Keep commands, toolbar labels, keyboard shortcuts, and help text consistent.
- Never show a tool as fully available when it is only a placeholder. Mark incomplete capabilities as disabled or experimental.
- Add tests for geometry algorithms, DXF parsing/export, selection filters, and project migrations.
- Maintain compatibility with existing project files and make a backup before any data-model migration.
- Continue to support Chromebook browsers and GitHub Codespaces; avoid heavyweight 3D or GPU-only dependencies.

## Compatibility note

The scope targets a capable 2D CAD workflow, not full native AutoCAD compatibility. DWG fidelity, associative constraints, advanced spline kernels, and complete external-reference behavior require separate engineering work and explicit compatibility testing.
