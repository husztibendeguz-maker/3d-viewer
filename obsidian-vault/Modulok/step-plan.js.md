---
tags: [simple-3d-viewer, modul]
---
# step-plan.js

Vissza: [[00 Kezdőlap]] · Téma: [[Párhuzamos STEP betöltés]]

`planStep(bytes)` → `{ protos, occurrences, bbox, buildJob(k), stats }`, vagy `null`, ha nem értelmezhető.
- Függőség nélküli, workerben (`step-plan-worker.js`) és Node-ban is fut.
- Indexelés: entitásonként kezdő/záró bájt, típus, azonosító (típusos tömbök); id → index tábla (sűrű) vagy hash (ritka id-k).
- `protos`: különböző geometriák (név, méret, helyi befoglaló doboz mm-ben a VERTEX_POINT-okból).
- `occurrences`: elhelyezések (proto, 4×4 mátrix oszlopfolytonosan, terméknév).
- `buildJob(k)`: teljes, önálló STEP fájl (eredeti fejléc, a geometria lezártja, színek, egy kis termékcsomagoló).
