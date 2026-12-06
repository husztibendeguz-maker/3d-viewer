---
tags: [simple-3d-viewer, modul]
---
# occt-big-worker.js

Vissza: [[Architektúra]] · Fájl: `js/occt-big-worker.js`

Modul worker a [[Nagy STEP fájlok|nagy STEP fájlokhoz]], replicad-opencascadejs (max. 4 GB).

- STEPControl_Reader → TransferRoots → OneShape, majd a beolvasó felszabadítása.
- Testenként háromszögelés (`ReplicadMeshExtractor.extract`), hibás test kihagyása.
- Folyamatjelzés: kész / összes, memóriahasználat.
- Színeket nem olvas.
