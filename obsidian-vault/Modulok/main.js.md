---
tags: [simple-3d-viewer, modul]
---
# main.js

Vissza: [[Architektúra]] · Fájl: `js/main.js`

Az alkalmazás magja.

- Renderer + címkeréteg (CSS2DRenderer), csoportok: modell, élek, mérési overlay.
- Kamerák: perspektivikus (30° látószög) és ortografikus; váltás `P`-vel, a nézet megmarad.
- OrbitControls csak mozgatásra és nagyításra (kurzor felé); forgatás: [[Szabad forgatás]].
- Nézetek: `flyTo` kvaternió-animációval, `fitView`, `turnTo`, `rotateStep` (90°-os lépések a [[Nézetkocka]] nyilaihoz).
- Modell: `setModel`, anyagok és színkorlát ([[Színek és árnyékolás]]), élek, igazítás.
- Betöltés: folyamatjelző szakaszokkal és órával; hibák kiírása.
- Eszköztár, menük (Minták, Nézetek, nyelv), billentyűk ([[Kezelés és billentyűk]]).
- Fájl fogadása: ráhúzás, launchQueue (fájltársítás), Android megosztás.
- Service worker regisztráció, Telepítés gomb, új verzió figyelése ([[Frissítés]]).
- Konzolos segéd: `window.viewer` ([[Fejlesztés]]).
