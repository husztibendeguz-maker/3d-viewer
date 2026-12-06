---
tags: [simple-3d-viewer, muszaki]
---
# Architektúra

Vissza: [[00 Kezdőlap]]

Build nélküli, statikus webalkalmazás (PWA): sima HTML + ES modulok, a könyvtárak CDN-ről (jsDelivr) importmap-pel.

## Könyvtárak
| Könyvtár | Verzió | Mire |
|---|---|---|
| three.js | 0.187.0 | megjelenítés, kamerák, betöltők (STL, OBJ, PLY, 3MF, glTF, FBX) |
| three-mesh-bvh | 0.10.0 | gyors találatkeresés a [[Távolságmérés\|méréshez]] |
| occt-import-js | 0.0.23 | OpenCascade WebAssembly: STEP / IGES / BREP (max. 2 GB memória) |
| replicad-opencascadejs | 1.2.1 | nagyobb OpenCascade build (max. 4 GB) a [[Nagy STEP fájlok\|nagy STEP fájlokhoz]] |

## Fájlok
```
index.html              felület, importmap
manifest.webmanifest    PWA: ikonok, fájltársítás, megosztás fogadása
sw.js                   service worker: offline, frissítés, megosztott fájl
css/style.css           megjelenés
js/main.js              jelenet, kamerák, vezérlés, eszköztár
js/loaders.js           formátumok betöltése, CAD workerek kezelése
js/occt-worker.js       STEP/IGES/BREP normál fájlokhoz
js/occt-big-worker.js   nagy STEP fájlokhoz
js/face-edges.js        CAD élek kinyerése (mindkét worker használja)
js/measure.js           távolságmérés
js/viewcube.js          nézetkocka
js/i18n.js              magyar / angol szövegek
samples/                mintamodellek
tools/                  fejlesztői segédoldalak
icons/                  ikonok
```

## Adatfolyam
1. Fájl → [[loaders.js]] a kiterjesztés alapján.
2. CAD formátum → háttérszál (worker): [[occt-worker.js]] vagy (40 MB felett / ha az üres eredményt ad) [[occt-big-worker.js]].
   A worker háromszögel, lapazonosítót rendel minden háromszöghöz, és kinyeri a [[CAD élek|CAD éleket]].
3. Hálóformátum → three.js betöltő → Z-felfelé forgatás, mm-re skálázás, normálisok.
4. [[main.js]] `setModel`: anyagok ([[Színek és árnyékolás]]), élek, igazítás, mérés előkészítése.
5. Megjelenítés csak változáskor rajzol (render on demand), a közeli/távoli vágósík a modellhez igazodik.

Modulok: [[main.js]] · [[loaders.js]] · [[occt-worker.js]] · [[occt-big-worker.js]] · [[face-edges.js]] · [[measure.js]] · [[viewcube.js]] · [[i18n.js]] · [[sw.js]]
