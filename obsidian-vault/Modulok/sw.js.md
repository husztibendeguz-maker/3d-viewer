---
tags: [simple-3d-viewer, modul]
---
# sw.js

Vissza: [[Architektúra]] · Fájl: `sw.js`

Service worker ([[Frissítés]]).

- Saját fájlok: network first (mindig a legfrissebb, offline a tárolt másolat).
- CDN könyvtárak: cache first.
- Android megosztás fogadása (`POST ./share`): a fájl egy átmeneti gyorsítótárba kerül, az alkalmazás onnan nyitja meg.
