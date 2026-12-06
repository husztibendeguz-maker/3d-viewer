---
tags: [simple-3d-viewer, telepites]
---
# Frissítés

Vissza: [[00 Kezdőlap]] · Kód: [[sw.js]], [[main.js]]

**Webes változat:** az új verzió a GitHubra feltöltéssel (push) jelenik meg; a GitHub Pages kb. 1 perc alatt élesíti.
Semmit nem kell újratelepíteni.

## Hogyan jut el az eszközökre?
- A **service worker** a program fájljait mindig a hálózatról kéri először (network first), és csak offline
  használja a tárolt másolatot. A CDN-ről jövő könyvtárak (verziózottak) a gyorsítótárból jönnek.
- A **nyitva hagyott ablak** magától nem tölt újra, ezért a program figyeli az új verziót:
  induláskor, ablakra váltáskor és 5 percenként lekéri a `js/main.js` időbélyegét (HEAD kérés).
  - ha nincs megnyitott modell: **magától újratölt**;
  - ha van: felül kék gomb jelenik meg („Új verzió érhető el – kattints ide a frissítéshez”),
    így a megnyitott modell nem vész el.

## Asztali alkalmazás
Az [[Asztali alkalmazás]] nem a weboldalról fut, hanem a telepített fájljaiból, ezért a push önmagában nem változtat rajta.
Új verzió = új kiadás a GitHub Releases-en (`v1.0.1` címke → GitHub Actions megépíti; lásd [[Asztali alkalmazás#Kiadás (új verzió)]]).
- Induláskor (8 mp után) és 6 óránként megnézi, van-e újabb kiadás; kézzel: ⋮ menü → **Frissítések keresése**.
- Ha van: felül kék sáv „Új verzió érhető el (1.0.1) – kattints a frissítéshez”.
- Kattintásra letölti (százalék látszik), utána „A frissítés letöltődött – kattints az újraindításhoz és telepítéshez”.
- Telepítéskor a Windows engedélyt kér; a fájltársítások és a beállítások megmaradnak.
- Kattintás nélkül semmit nem tölt le és nem telepít.

## Ha mégis a régi látszik
Zárd be teljesen az alkalmazás ablakát és nyisd meg újra, böngészőben `Ctrl+Shift+R`.
