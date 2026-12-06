---
tags: [simple-3d-viewer, muszaki]
---
# Nagy STEP fájlok

Vissza: [[00 Kezdőlap]] · Kód: [[occt-big-worker.js]], [[loaders.js]]

## Probléma
Egy ~96 MB-os Onshape összeállításnál „A fájl nem tartalmaz megjeleníthető geometriát” hiba jött:
az occt-import-js eléri a 2 GB-os WebAssembly memóriakorlátot, és csendben üres hálókat ad vissza.

## Megoldás
- **40 MB felett** a STEP közvetlenül a nagy fájl workerre megy; kisebbnél, ha a normál út üres eredményt ad,
  automatikusan újrapróbálja a nagy úton.
- A nagy út a **replicad-opencascadejs** 4 GB-os buildjét használja.
- Beolvasás után a STEP modell felszabadul (`reader.delete()`), csak utána jön a háromszögelés.
- **Alkatrészenként** háromszögel (egy hibás alkatrész nem dönti be az egészet; a globális háromszögelés
  „memory access out of bounds” hibát adott).
- Kicsit durvább felbontás (szögtűrés 0,5; lineáris 0,15% a befoglaló méretből): a 96 MB-os modell
  kb. 4 millió háromszög, ~90 mp alatt, gördülékenyen forgatható.
- Futás után a worker leáll, így a memória felszabadul.
- Közben folyamatjelzés: szakasz, „kész / összes” alkatrész, eltelt idő.

## Korlát
Ezen az úton a színek nem töltődnek be (lásd [[Ötletek és teendők]]).
