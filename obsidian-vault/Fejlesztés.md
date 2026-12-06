---
tags: [simple-3d-viewer, muszaki]
---
# Fejlesztés

Vissza: [[00 Kezdőlap]] · Lásd még: [[Architektúra]]

## Helyi futtatás
Nincs build lépés, elég egy statikus szerver a repó gyökerében:
```powershell
python -m http.server 8765
```
majd http://localhost:8765/ (a service worker localhoston is működik).

## Feltöltés
Minden tesztelt változás commit + push a `main` ágra; a GitHub Pages kb. 1 perc alatt élesíti,
az eszközök a [[Frissítés|frissítési mechanizmussal]] veszik át.

## Segédoldalak (`tools/`)
- `generate-samples.html`: a [[Mintamodellek]] előállítása replicad-del.
- `debug-step.html?file=...`: STEP diagnosztika occt-import-js-szel (hálók, lapok, színek).

## Tesztelés
- Mintamodellek a Minták menüből, plusz saját Onshape exportok (normál és tesszellált STEP).
- Konzolból: `window.viewer` (`loadBuffer`, `setView`, `fitView`, `setProjection`, `measure`, `model`, `camera`, `target`, `meshes`).
- Saját teszt fájlok a `_test/` mappában (git nem követi).

## Hasznos tudnivalók
- Koordináták: Z felfelé, mm.
- A WebAssembly memória nem zsugorodik, ezért a nagy fájl workere futás után leáll ([[Nagy STEP fájlok]]).
