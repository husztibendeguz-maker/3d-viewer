---
tags: [simple-3d-viewer, hasznalat]
---
# Fájltársítás (alapértelmezett megnyitás)

Vissza: [[00 Kezdőlap]] · Kód: `js/assoc.js`

A telepített alkalmazás **első indításakor Windowson** felugrik egy ablak: „Legyen a Simple 3D Viewer az alapértelmezett?”.
Később bármikor elérhető az eszköztár **Fájltársítás** gombjával.

## 1. lépés: formátumok kiválasztása
- Minden formátum külön sorban, saját ikonnal és pipával: STEP, IGES, BREP, STL, 3MF, OBJ, PLY, glTF/GLB, FBX.
- **Összes formátum** pipa: mindet ki- vagy bekapcsolja (részleges választásnál köztes állapotot mutat).
- A választást a program megjegyzi.

## 2. lépés: beállítás
### Egy kattintással (ajánlott)
Úgy, ahogy a Bambu Studio vagy a PrusaSlicer telepítője csinálja: a program legenerál egy kis beállító fájlt
(`Simple-3D-Viewer-fajltarsitas.cmd`) a kiválasztott kiterjesztésekkel. Elindítva:
1. megkeresi, milyen azonosítóval (ProgId, pl. `Chrome.3987825561`) regisztrálta a böngésző (Chrome, Edge…) a telepített alkalmazást;
   ha ilyet nem talál, az alkalmazás Start menüs / asztali parancsikonjából (`--app-id=…`) saját azonosítót regisztrál
   (`Simple3DViewer.Model`); ha az sincs, kiírja a hasonló nevű parancsikonokat hibakereséshez;
2. a kiválasztott kiterjesztésekhez ezt állítja be alapértelmezettnek (`HKCU\Software\Classes\.ext`);
3. törli az adott kiterjesztés korábbi egyéni választását (`UserChoice`), hogy az új beállítás érvényesüljön;
4. szól az Intézőnek, hogy frissítse a társításokat.

Csak a saját felhasználó beállításait módosítja, rendszergazdai jog nem kell. Mivel internetről letöltött fájl,
a Windows első futtatáskor figyelmeztethet („További információ” → „Futtatás mindenképp”).
Próbafuttatás változtatás nélkül: `S3V_DRYRUN=1` környezeti változóval; a parancsikonos út kipróbálása: `S3V_FORCE_SHORTCUT=1`.

### Kézzel
A „Inkább kézzel állítanám be a Windowsban” résznél: **Windows beállítások megnyitása** → Alapértelmezett alkalmazások →
a kiterjesztés beillesztése (Másolás gomb) → „Simple 3D Viewer” → Alapértelmezett beállítása. A **Kész** pipával követhető.

Másik mód: jobb klikk egy fájlon → Társítás → Másik alkalmazás választása → Simple 3D Viewer → Mindig.

## Háttér
A Chrome telepítéskor a manifest `file_handlers` alapján az összes formátumhoz regisztrálja az alkalmazást
(megjelenik a Társítás listában). Az első fájlos indításnál a Chrome még egyszer rákérdez, hogy megnyithatja-e.
Androidon nincs ilyen beállítás, ott a Megosztás menü működik.
