---
tags: [simple-3d-viewer, muszaki]
---
# Színek és árnyékolás

Vissza: [[00 Kezdőlap]] · Kód: [[main.js]], [[occt-worker.js]]

- A STEP alkatrész- és lapszínei megjelennek (lapszínek csúcsszínként).
- Szín nélküli alkatrész: alapszürke `#a9b4c2`.
- **Világossági sáv:** minden szín világossága 0,42 és 0,82 közé kerül (a színárnyalat marad). A túl sötét
  (pl. fekete) vagy szinte fehér szín elrejtené az árnyékolást, és nem látszanának a lyukak, bemélyedések.
- Fények: égbolt (hemisphere) fény + a kamerát követő irányfény, így mindig a nézet felől van megvilágítva.
- Anyag: MeshStandardMaterial, kétoldalas, polygon offset (az élvonalak ne villódzzanak).
- Hibás normálisok javítása: [[Tesszellált STEP]].
