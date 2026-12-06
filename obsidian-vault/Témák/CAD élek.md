---
tags: [simple-3d-viewer, muszaki]
---
# CAD élek

Vissza: [[00 Kezdőlap]] · Kód: [[face-edges.js]]

A CAD programokhoz hasonló élvonalak: a B-rep **lapok határai**, nem a háromszögháló élei.

- A worker minden háromszöghöz megjegyzi, melyik B-rep laphoz tartozik.
- A `face-edges.js` összevarrja az egybeeső csúcsokat, és azokat a háromszögéleket gyűjti ki, amelyek két
  különböző lap között vannak (vagy szabad élek).
- Ha nincs lapinformáció (hálóformátumok, [[Tesszellált STEP]]), a three.js `EdgesGeometry` adja az éleket
  törésszög alapján.
- `E` kapcsolja ki/be. A [[Távolságmérés]] él- és kör-illesztése is ezeket használja.
