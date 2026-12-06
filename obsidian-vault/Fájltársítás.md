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

## 2. lépés: jóváhagyás a Windowsban
Biztonsági okból a Windows **egyetlen programnak sem** engedi, hogy saját magát állítsa be alapértelmezettnek
(a hagyományos telepített programoknak sem), ezt a felhasználónak kell egyszer jóváhagynia. A program végigvezet:
1. **Windows beállítások megnyitása** gomb → Alapértelmezett alkalmazások.
2. A felső fájltípus-keresőbe a kiterjesztés beillesztése (minden kiterjesztés mellett **Másolás** gomb).
3. Találat → „Simple 3D Viewer” → Alapértelmezett beállítása.
4. A listában **Kész** pipával követhető, mi van már beállítva.

Másik mód: jobb klikk egy fájlon → Társítás → Másik alkalmazás választása → Simple 3D Viewer → Mindig.

## Háttér
A Chrome telepítéskor a manifest `file_handlers` alapján az összes formátumhoz regisztrálja az alkalmazást
(megjelenik a Társítás listában). Az első fájlos indításnál a Chrome még egyszer rákérdez, hogy megnyithatja-e.
Androidon nincs ilyen beállítás, ott a Megosztás menü működik.
