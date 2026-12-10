---
tags: [simple-3d-viewer, tema, teljesitmeny]
---
# Párhuzamos STEP betöltés

Vissza: [[00 Kezdőlap]] · Lásd még: [[Nagy STEP fájlok]], [[loaders.js]], [[step-plan.js]]

## A probléma
Az OpenCascade egy STEP fájlt **egyetlen szálon** olvas, és egy teljes, 100+ MB-os összeállításhoz gigabájtos
WebAssembly-memória kell. Egy 150 MB-os összeállítás az RTX 3060 + i7-10700F gépen ~3,5 perc volt, egy gyengébb gépen
45 perc után is „betöltés” állapotban maradt (valószínűleg kifogyott a memóriából / lapozott).

## A megoldás (2026-12-10)
1. **Szétbontás JavaScriptben** ([[step-plan.js]], külön workerben: `step-plan-worker.js`): a fájl bájtjait
   indexeli (nincs óriási string), követi az összeállítás szerkezetét, és minden **különböző** alkatrész-geometriából
   egy kis, önálló STEP fájlt készít. 500 MB-os fájl indexelése ~7 s.
2. **Párhuzamos olvasás**: annyi OpenCascade worker fut, ahány CPU-mag van (−1, legfeljebb 8, a memória szerint
   kevesebb). Mindegyik kis fájlokat kap, így kevés memória kell.
3. **Ismétlődő alkatrészek egyszer**: ugyanaz a csavar 50 helyen csak egyszer hálózódik; a 3D-ben közös geometria,
   csak a helyzete (mátrix) más.
4. **Menet közbeni megjelenítés**: amint az első alkatrészek elkészülnek, a modell látszik és forgatható; a betöltés
   kártyája alulra húzódik (Mégse gombbal: a már kész részek megmaradnak).
5. **Durvább hálózás nagy fájlnál**: a felbontás a teljes modell méretéhez igazodik (egy csavarnak nem kell 0,02 mm
   pontosság egy 2 m-es robotban). Fájlméret szerint 4 fokozat (`meshParams` a [[loaders.js]]-ben).
6. **Nincs végtelen várakozás**: alkatrészenkénti időkorlát; összeomló worker helyett új indul, a hibás rész egyszer
   újrapróbálva, majd kihagyva (értesítés: „N alkatrészt nem sikerült beolvasni”).
7. **Gyorsabb CAD élek**: [[face-edges.js]] ~6,5× gyorsabb (csak a lapok határait nézi, számkulcsokkal).
8. Ez az út **a színeket is beolvassa** a nagy fájloknál (a régi nagyfájl-út nem tudta).

## Szerkezet, amit a szétbontó követ
- `PRODUCT_DEFINITION` + `SHAPE_DEFINITION_REPRESENTATION` → a termék reprezentációja
- `NEXT_ASSEMBLY_USAGE_OCCURRENCE` + `CONTEXT_DEPENDENT_SHAPE_REPRESENTATION` + `ITEM_DEFINED_TRANSFORMATION` → beépítés helye
  (gyerek→szülő mátrix = M(szülőbeli tengely) · M(gyerekbeli tengely)⁻¹; mindkét irányú írásmódot kezeli)
- `SHAPE_REPRESENTATION_RELATIONSHIP` transzformáció nélkül → ugyanaz a koordinátarendszer
- `MAPPED_ITEM` / `REPRESENTATION_MAP` → beépítés leképezéssel
- mértékegység reprezentációnként (mm, inch, …)
- színek: a geometriára mutató `STYLED_ITEM`-ek egy új `MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION`-be kerülnek
- egy nagy (> 6 MB) reprezentáció testenként több részre bomlik, hogy az is párhuzamosan menjen

Ha a fájlban nem talál értelmezhető geometriát, a régi úton (egész fájl egy workerben) olvas.
Összehasonlításhoz a konzolból: `viewer.loadBuffer(név, buffer, { legacy: true })`.

## Tesztek
- Node-ban: minden minta + mesterséges összeállítás (NAUO/CDSR, fordított irány, inch, MAPPED_ITEM), a kis fájlok
  önállóak (minden hivatkozás feloldható), 150 / 500 MB-os mesterséges fájl időmérése.
- **Még hátra van**: böngészőben / asztali appban a valódi `robot.step` és a 150 MB-os összeállítás mérése.
