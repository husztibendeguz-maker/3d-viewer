---
tags: [simple-3d-viewer, moc]
---
# Simple 3D Viewer

CAD-szerű, **csak megtekintésre** szolgáló 3D nézegető STEP (elsősorban Onshape), STL és más 3D formátumokhoz.
Webes alkalmazás (PWA, Androidon és böngészőben) és telepíthető Windows-program ([[Asztali alkalmazás]]).

- Élő változat: https://husztibendeguz-maker.github.io/3d-viewer/
- Forráskód: https://github.com/husztibendeguz-maker/3d-viewer

> A megnyitott modellek soha nem töltődnek fel sehova: minden feldolgozás az eszközön, a böngészőben történik.

## Használat
- [[Funkciók]]: mit tud a program
- [[Kezelés és billentyűk]]: egér, érintés, billentyűparancsok
- [[Nézetkocka]]
- [[Távolságmérés]]
- [[Fókusz mód és elrejtés]]
- [[Metszet nézet]]
- [[Támogatott formátumok]]
- [[Mintamodellek]]
- [[Fájltársítás]]: alapértelmezett megnyitás Windowson

## Telepítés és üzemeltetés
- [[Telepítés]]: Windows, Android
- Átadás új fejlesztőnek: `HANDOFF.md` a repó gyökerében
- [[Asztali alkalmazás]]: Windows-telepítő, frissítés, eltávolítás
- [[Frissítés]]: hogyan jut el az új verzió az eszközökre
- [[Közzététel GitHub Pages-en]]

## Műszaki háttér
- [[Architektúra]]: felépítés, könyvtárak, fájlok
- [[Fejlesztés]]: helyi futtatás, tesztelés, git
- Témák: [[Párhuzamos STEP betöltés]] · [[Nagy STEP fájlok]] · [[Tesszellált STEP]] · [[Szabad forgatás]] · [[Színek és árnyékolás]] · [[CAD élek]]
- Modulok: [[main.js]] · [[loaders.js]] · [[step-plan.js]] · [[parts.js]] · [[section.js]] · [[occt-worker.js]] · [[occt-big-worker.js]] · [[face-edges.js]] · [[measure.js]] · [[viewcube.js]] · [[i18n.js]] · [[sw.js]]

## Napló
- [[Változásnapló]]
- [[Ötletek és teendők]]
