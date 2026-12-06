---
tags: [simple-3d-viewer, modul]
---
# occt-worker.js

Vissza: [[Architektúra]] · Fájl: `js/occt-worker.js`

Klasszikus worker, occt-import-js (OpenCascade WebAssembly, max. 2 GB).

- Mértékegység mm, lineáris tűrés a befoglaló méret 0,08%-a, szögtűrés 0,35.
- Lapszínek → csúcsszínek (lineáris színtér).
- Lapazonosítók → [[CAD élek]] ([[face-edges.js]]).
