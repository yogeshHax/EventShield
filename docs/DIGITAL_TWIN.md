# 3D Digital Twin & Venue Studio

- **Venue Studio (`/app/venue-studio`)**: 2D SVG blueprint editor supporting multiple floors, drag-and-drop rooms and objects, corner resize handles, rotation, grid snapping, zoom/pan, undo/redo, resource linking, and PNG/JPG/PDF floor-plan reference uploads (manual trace only — no fake auto-reconstruction).
- **3D Digital Twin (`/app/digital-twin`)**: Real Three.js / React Three Fiber / Drei scene (`frontend/src/three/DigitalTwinScene.tsx`).
  - Exploded multi-floor view or single-floor focus.
  - Real 3D geometry for rooms, walls, stages, diesel generators, server racks, cylindrical water tanks, food stations, desks, and seating.
  - 3D infrastructure conduits connecting linked resources; dashed red conduits mark active fault cascades.
  - Live pulsing beacons and color-coded status overlays driven directly by backend simulation results.
