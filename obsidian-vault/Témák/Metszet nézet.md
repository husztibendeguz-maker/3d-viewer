---
tags: [simple-3d-viewer, hasznalat]
---
# Metszet nézet

Vissza: [[00 Kezdőlap]] · Modul: [[section.js]]

- Bekapcsolás: **Metszet** gomb vagy `S`. Bal felül megjelenik a panel.
- Irány: **X / Y / Z**, vagy **Nézet** (a sík a képernyővel párhuzamos, a bekapcsolás pillanatának nézetirányából).
- **Csúszka** (görgővel is): a sík helye; alatta a pozíció mm-ben. A ⇅ gomb a másik oldalt tartja meg.
- 3D-ben a sík halványkék keretként látszik, a **kék kettős nyíl húzásával** is mozgatható (bármilyen nézetből).
- A vágott felületek **kitöltve** látszanak (homokszín), mint a CAD programokban; a „Sík mutatása” pipával a keret elrejthető.

Műszaki: a renderer globális vágósíkja vágja a modellt és az éleket; a kitöltés stencil-technikával készül
(minden látható test hátsó/elülső lapjai paritást váltanak a stencil-pufferben, ahol páratlan, ott a sík a test
belsejében van). Egymásba lógó testeknél a kitöltés hiányozhat. A mérés és a kijelölés a levágott részt figyelmen kívül hagyja.
