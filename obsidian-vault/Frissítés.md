---
tags: [simple-3d-viewer, telepites]
---
# Frissítés

Vissza: [[00 Kezdőlap]] · Kód: [[sw.js]], [[main.js]]

Az új verzió a GitHubra feltöltéssel (push) jelenik meg; a GitHub Pages kb. 1 perc alatt élesíti.
Semmit nem kell újratelepíteni.

## Hogyan jut el az eszközökre?
- A **service worker** a program fájljait mindig a hálózatról kéri először (network first), és csak offline
  használja a tárolt másolatot. A CDN-ről jövő könyvtárak (verziózottak) a gyorsítótárból jönnek.
- A **nyitva hagyott ablak** magától nem tölt újra, ezért a program figyeli az új verziót:
  induláskor, ablakra váltáskor és 5 percenként lekéri a `js/main.js` időbélyegét (HEAD kérés).
  - ha nincs megnyitott modell: **magától újratölt**;
  - ha van: felül kék gomb jelenik meg („Új verzió érhető el – kattints ide a frissítéshez”),
    így a megnyitott modell nem vész el.

## Ha mégis a régi látszik
Zárd be teljesen az alkalmazás ablakát és nyisd meg újra, böngészőben `Ctrl+Shift+R`.
