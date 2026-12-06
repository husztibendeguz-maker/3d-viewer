---
tags: [simple-3d-viewer, muszaki]
---
# Szabad forgatás

Vissza: [[00 Kezdőlap]] · Kód: [[main.js]]

## Probléma
Az OrbitControls a pólusoknál megáll: vízszintesen 360°, függőlegesen csak 180° volt forgatható.

## Megoldás
- Az OrbitControls csak mozgatást és nagyítást végez; a forgatás saját, kvaternió alapú trackball.
- Húzáskor a kamera a **képernyő** függőleges és vízszintes tengelye körül fordul, így minden irányban
  korlátlanul (át a tetején is) forgatható; a kamera „fel” iránya mindig a képernyő felfelé iránya.
- A nézetváltások (nézetkocka, gombok, `1–6`, `0`) kvaternió-interpolációval animálnak, és
  kiegyenesítik a modellt (Z felfelé; felül/alulnézetben ±Y felfelé).
- A [[Nézetkocka]] nyilai 90°-os lépésekben fordítanak / gördítenek.
