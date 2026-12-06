# Simple 3D Viewer: közzététel, telepítés, frissítés

Az alkalmazás egy webes app (PWA). Egyszer felteszed egy ingyenes tárhelyre, utána minden
eszközre telepíthető. A frissítéseket elég a tárhelyre feltölteni, az eszközök maguktól átveszik őket.

A tárhelyre **csak maga a program** kerül fel. A megnyitott STEP/STL fájlok mindig csak a saját
eszközödön dolgozódnak fel, sehova nem töltődnek fel.

## Windows: asztali alkalmazás

Windowsra rendes telepítő is van (fájltársítás, frissítésjelzés, eltávolítás a programból):
<https://github.com/husztibendeguz-maker/3d-viewer/releases/latest/download/Simple-3D-Viewer-Setup.exe>

Új asztali verzió kiadása: push a `main` ágra, majd egy új címke (`git tag v1.0.1`, `git push origin v1.0.1`).
A GitHub Actions megépíti és kiadja; a telepített programok jelzik az új verziót.
Részletek: `obsidian-vault/Asztali alkalmazás.md`.

## Mit kell feltölteni?

Ezeket a fájlokat és mappákat, a mappaszerkezetet megtartva:

```
index.html
manifest.webmanifest
sw.js
css/
js/
icons/
```

(A `.claude` mappát és ezt a `TELEPITES.md` fájlt nem kell feltölteni.)

## 1. Közzététel GitHub Pages-en (ingyenes, git telepítése nélkül)

1. Regisztrálj a <https://github.com> oldalon (ha még nincs fiókod).
2. Jobb fent: **+** → **New repository**.
   - Repository name: például `3d-viewer`
   - Láthatóság: **Public** (az ingyenes GitHub Pages ehhez kell; a program kódja lesz nyilvános,
     a modelljeid nem)
   - **Create repository**
3. Az üres repository oldalán kattints az **uploading an existing file** linkre.
4. Húzd rá a fenti fájlokat és mappákat (Chrome vagy Edge alatt a mappák is ráhúzhatók),
   majd lent: **Commit changes**.
5. **Settings** → bal oldalt **Pages** → *Build and deployment*:
   - Source: **Deploy from a branch**
   - Branch: **main**, mappa: **/ (root)** → **Save**
6. 1–2 perc múlva a Pages oldal tetején megjelenik a címed, valahogy így:
   `https://FELHASZNALONEV.github.io/3d-viewer/`

Ezt a címet kell megnyitni az eszközökön.

> Ha nem szeretnéd, hogy a program kódja nyilvános legyen: a Cloudflare Pages vagy a Netlify
> privát tárolóból vagy közvetlen feltöltéssel is működik, és a hozzáférés jelszóval / e-mailes
> belépéssel korlátozható (például Cloudflare Access).

## 2. Telepítés

### Windows (Edge vagy Chrome)

1. Nyisd meg a címet.
2. Kattints a program eszköztárán jobb fent megjelenő **Telepítés** gombra
   (vagy a címsor végén lévő „Alkalmazás telepítése” ikonra).
3. Ezután saját ikonnal, külön ablakban fut, a Start menüből is indítható, és internet nélkül is működik.

**STEP fájlok megnyitása dupla kattintással:** jobb klikk egy `.step` fájlon → **Társítás** →
**Másik alkalmazás választása** → **Simple 3D Viewer** → pipáld be, hogy mindig ezzel nyissa meg.
Első alkalommal a böngésző engedélyt kér a fájlok megnyitására, ezt engedélyezd.

### Android (Chrome)

1. Nyisd meg a címet a Chrome-ban.
2. Koppints a **Telepítés** gombra, vagy a ⋮ menüben a **Telepítés** /
   **Hozzáadás a kezdőképernyőhöz** pontra.
3. Fájl megnyitása: az alkalmazásban a **Megnyitás** gombbal, vagy egy fájlkezelőben
   (vagy e-mail mellékletnél) **Megosztás** → **Simple 3D Viewer**.

## 3. Frissítés

1. A GitHub repository oldalán: **Add file** → **Upload files**.
2. Húzd rá a megváltozott fájlokat (vagy egyszerűen az összeset újra). A régieket felülírja.
3. **Commit changes**.

Az eszközök a következő indításkor, ha van internet, már az új változatot töltik be. Semmit
nem kell újratelepíteni. Ha egy eszköz még a régit mutatná, zárd be és nyisd meg újra a programot.

## Billentyűparancsok

| Billentyű | Művelet |
|---|---|
| Ctrl+O | Fájl megnyitása |
| F | Igazítás a képernyőhöz |
| 1–6 | Elöl / hátul / bal / jobb / felül / alul nézet |
| 0 | Izometrikus nézet |
| E | Élek be/ki |
| P | Ortografikus / perspektivikus vetítés |
| M | Távolságmérés be/ki |
| Shift (mérés közben) | Kör-középpont illesztés kikapcsolása |
| Esc | Mérés megszakítása / kilépés a mérésből |
