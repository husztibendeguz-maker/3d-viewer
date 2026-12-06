---
tags: [simple-3d-viewer, modul]
---
# viewcube.js

Vissza: [[Architektúra]] · Fájl: `js/viewcube.js`

Onshape-stílusú nézetkocka ([[Nézetkocka]]).

- Saját geometria Z-felfelé: 6 lap (címke-textúra fehér lekerekített mezővel), 12 lekerekített él, 8 gömbnyolcad sarok fehér pöttyel.
- Világítás nélküli (MeshBasicMaterial) egyszínű megjelenés, kék kiemelés rámutatáskor.
- Vékony, mindig látható X/Y/Z tengelyek.
- SVG nyilak (fel/le/balra/jobbra, két íves) és nézetek menü gomb.
- Visszahívások: `onSelect(dir)`, `onRotate(kind)`, `onMenu(button)`.
