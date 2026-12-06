---
tags: [simple-3d-viewer, hasznalat]
---
# Nézetkocka

Vissza: [[00 Kezdőlap]] · Kód: [[viewcube.js]]

Jobb fent látható, a fő kamera irányát követi. Kinézete az Onshape kockáját követi:
egyszínű szürkéskék lekerekített kocka, a lapokon fehér lekerekített címkemezők, a sarkokon fehér körök,
vékony X (piros), Y (zöld), Z (kék) tengelyek az origó sarkán.

## Kattintás
- **Lap**: arra a szabványos nézetre fordít (pl. Elöl, Felül)
- **Lekerekített él**: két lap közötti 45°-os nézet
- **Sarok (fehér kör)**: izometrikus jellegű nézet arról a sarokról
- Rámutatáskor a kiválasztható rész kéken kiemelődik

## Nyilak a kocka körül
- **Háromszögek (fel / le / balra / jobbra)**: 90°-os fordítás abba az irányba
  (elölnézetből a felső nyíl felülnézetet ad)
- **Íves nyilak felül**: a kép elforgatása 90°-kal (bal: óramutatóval ellentétesen, jobb: azzal megegyezően)
- **Kis kocka ikon jobb alul**: Nézetek menü

## Koordináta-rendszer
Z felfelé (mint az Onshape-ben): elöl = −Y, jobb = +X, felül = +Z.
Felülnézetben a +Y mutat felfelé, alulnézetben a −Y.
