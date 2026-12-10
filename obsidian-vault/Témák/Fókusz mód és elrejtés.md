---
tags: [simple-3d-viewer, hasznalat]
---
# Fókusz mód és elrejtés

Vissza: [[00 Kezdőlap]] · Modul: [[parts.js]]

- **Kijelölés**: bal kattintás egy alkatrészen (Ctrl/Shift+kattintás: több). Üres helyre kattintás: kijelölés törlése.
  A kijelölt alkatrész kéken kiemelve, a neve az állapotsorban.
- **Jobb kattintás** (húzás nélkül) egy alkatrészen: menü — Fókusz erre, Elrejtés, Csak ez látszódjon, Ráközelítés,
  Összes megjelenítése, Kijelölés megszüntetése. Érintőképernyőn hosszú nyomás.
- **Fókusz mód** (szem ikon vagy `I`): a kijelölt alkatrész(ek) normálisan látszanak, minden más ~90%-ban átlátszó.
  Fókuszban is lehet kijelölni; a mérés csak a nem átlátszó részeken illeszt. Kilépés: `Esc` vagy újra a gomb.
- **Elrejtés**: `H` (vagy a gomb / menü); megjelenítés: „Rejtett: N” gomb vagy `Shift+H`.

Műszaki: minden alkatrésznek megvan az eredeti anyaga (`userData.base`); az átlátszó és a kiemelt változat
anyagonként egyszer készül (klón), így ezer alkatrésznél is gyors.
