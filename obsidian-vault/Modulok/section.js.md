---
tags: [simple-3d-viewer, modul]
---
# section.js

Vissza: [[00 Kezdőlap]] · Téma: [[Metszet nézet]]

`Section` osztály: `setActive`, `setAxis('x'|'y'|'z'|'view')`, `flip`, `setT(0..1)`, `setShowPlane`.
`beforeRender` (állandó méretű nyíl), `renderCaps` (stencil kitöltés a modell rajzolása után).
A nyíl húzása capture-fázisú pointer eseményekkel, így nem indít forgatást.
A [[main.js]] két menetben rajzol: modell (vágósíkkal) + kitöltés, majd az `overlayScene` (mérések, sík) vágás nélkül.
