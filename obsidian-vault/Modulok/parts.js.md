---
tags: [simple-3d-viewer, modul]
---
# parts.js

Vissza: [[00 Kezdőlap]] · Téma: [[Fókusz mód és elrejtés]]

`Parts` osztály: alkatrészlista, kijelölés, fókusz (`setFocus`), elrejtés (`hide`, `isolate`, `showAll`),
anyagváltozatok (átlátszó, kiemelt), `solidMeshes()` a méréshez/metszethez, `boxOf()` a ráközelítéshez.
A segéd `pick.js` végzi a sugárkövetést: csak látható részek, a metszet levágott oldala kihagyva, BVH csak a sugár közelében lévő részekre épül.
