---
tags: [simple-3d-viewer, modul]
---
# loaders.js

Vissza: [[Architektúra]] · Fájl: `js/loaders.js`

Fájlformátumok betöltése ([[Támogatott formátumok]]).

- CAD (STEP/IGES/BREP) → háttérszálak: [[occt-worker.js]] (normál) és [[occt-big-worker.js]] (nagy STEP, 40 MB felett vagy üres eredmény esetén).
- Normálisok ellenőrzése a háromszögek irányával; hibásnál újraszámolás ([[Tesszellált STEP]]).
- Hálóformátumok three.js betöltőkkel: Z-felfelé forgatás, mm-skála, tükrözött transzformációk javítása, éles élek megtartása STL-nél.
- Kimenet: alkatrészlista `{ geometry, color, edges, name }`.
