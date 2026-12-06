---
tags: [simple-3d-viewer, hasznalat]
---
# Fájltársítás (alapértelmezett megnyitás)

Vissza: [[00 Kezdőlap]] · Lásd még: [[Asztali alkalmazás]] · Kód: `js/assoc.js`, `desktop/winreg.js`

## Az asztali alkalmazásban (ajánlott)
Az [[Asztali alkalmazás]] **első indításakor** felugrik az ablak: „Legyen a Simple 3D Viewer az alapértelmezett?”.
Később: ⋮ menü → **Fájltársítások…**

- Minden formátum külön sorban, saját ikonnal és pipával: STEP, IGES, BREP, STL, 3MF, OBJ, PLY, glTF/GLB, FBX.
- **Összes formátum** pipa (részleges választásnál köztes állapot).
- A pipák a **mostani** állapotot mutatják (melyik kiterjesztés nyílik már ezzel a programmal).
- **Alkalmaz** (pajzs ikon) → a Windows engedélyt kér (UAC) → „Kész!”.
  Ha nem adsz engedélyt, semmi sem változik, és ezt ki is írja.
- Pipa levétele + Alkalmaz: az a formátum visszakerül a korábbi programjához.
- Ha a régi, böngészős változat még fent van, az ablak tetején sárga sáv kínálja fel az eltávolítását.

### Mit ír be a Windowsba?
Gépszinten (rendszergazdai engedéllyel):
- formátumonként egy ProgId: `Simple3DViewer.step`, `Simple3DViewer.stl`, … (ikon, „STEP 3D model” típusnév, megnyitó parancs);
- a kiválasztott kiterjesztések alapértelmezett kezelője (`HKLM\Software\Classes\.step`);
- minden kiterjesztés „Társítás” listájába (`OpenWithProgids`), a Beállítások → Alapértelmezett alkalmazások közé
  (`RegisteredApplications`, `Capabilities`) és az `Applications\Simple 3D Viewer.exe` alá.

A felhasználónál:
- a kiválasztott kiterjesztéseknél törli a korábbi egyéni választást (`UserChoice`, `UserChoiceLatest`) és a felhasználói
  felülbírálást (`HKCU\Software\Classes\.ext`), hogy a gépszintű beállítás érvényesüljön;
- a régi, böngészős változathoz készült beállító fájl maradékát (`Simple3DViewer.Model`).

### Önjavítás
A Chrome a böngészős változat eltávolításakor törli a saját bejegyzését, de a `.step` alapértelmezését és a „Társítás”
listát ráhagyja a már nem létező bejegyzésre, ami eltakarja a mi beállításunkat. Ezért az alkalmazás **minden indításkor**,
az Alkalmaz után és a böngészős változat tényleges eltávolítása után kitakarítja a 13 kiterjesztésnél a felhasználó
olyan beállításait, amelyek nem létező bejegyzésre mutatnak (`healScript` a `desktop/winreg.js`-ben). Ez a v1.0.1 óta van.

## A webes változatban
A böngészőben futó oldal nem tud Windows-beállítást módosítani. Windowson ezért az eszköztáron a
**Windows-alkalmazás** gomb jelenik meg (az asztali telepítő letöltése). A böngészőből telepített változatban
a Fájltársítás ablak második lépése is az asztali alkalmazást ajánlja, alatta a kézi Windows-beállítás útmutatóval:
**Windows beállítások megnyitása** → Alapértelmezett alkalmazások → a kiterjesztés beillesztése (Másolás gomb) →
„Simple 3D Viewer” → Alapértelmezett beállítása.

## Előzmény
Korábban egy letölthető `.cmd` beállító fájl próbálta a böngészős (Chrome/Edge PWA) változatot alapértelmezetté
tenni. Egy másik gépen nem találta a telepített alkalmazást, ezért lett helyette rendes [[Asztali alkalmazás]].
