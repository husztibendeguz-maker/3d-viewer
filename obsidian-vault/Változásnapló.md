---
tags: [simple-3d-viewer, naplo]
---
# Változásnapló

Vissza: [[00 Kezdőlap]]

## 2026-12-12
- Böngészőben kipróbálva: a 7 minta és a 96 MB-os `robot.step` (677 alkatrész) helyesen áll össze, alkatrészenként
  1 mm-en belül egyezik a régi úttal; a robot 56–61 s alatt töltődik be (régi út: 188 s, színek nélkül).
- [[Fókusz mód és elrejtés]]: fókuszban az `Esc` most rögtön kilép a fókuszból (eddig előbb a kijelölést szüntette meg).

## 2026-12-10
- **[[Párhuzamos STEP betöltés]]**: a STEP fájl alkatrészekre bontva, több szálon töltődik; az ismétlődő alkatrészek
  egyszer hálózódnak; a modell menet közben jelenik meg; Mégse gomb; időkorlát és újrapróbálás; nagy fájloknál is színek.
- Gyorsabb CAD él-kinyerés ([[face-edges.js]], ~6,5×).
- **[[Fókusz mód és elrejtés]]**: kijelölés kattintással, jobb klikkes menü, fókusz mód, elrejtés / csak ez / összes.
- **[[Metszet nézet]]**: X/Y/Z/nézet irányú vágósík, csúszka, 3D-ben húzható nyíl, kitöltött vágási felület.

## 2026-12-06
- **Első változat**: STEP/IGES/BREP/STL/OBJ/PLY/3MF/glTF/FBX megnyitás, igazítás, nézetek, nézetkocka, CAD élek, távolságmérés, HU/EN, PWA (telepíthető, offline).
- Telepítési útmutató (`TELEPITES.md`), `.gitignore`.
- [[Mintamodellek]] és Minták menü.
- [[Nagy STEP fájlok]] (pl. 96 MB-os Onshape összeállítás) betöltése.
- [[Szabad forgatás]] minden irányban.
- [[Tesszellált STEP]] helyes árnyékolása, élek; túl sötét / túl világos színek tiltása ([[Színek és árnyékolás]]).
- Automatikus [[Frissítés]]: a nyitva hagyott alkalmazás észreveszi az új verziót.
- Zászlós nyelvválasztó.
- Új [[Nézetkocka]]: először lecsapott élek + XYZ tengelyek, majd lekerekítés, végül Onshape-stílus (fehér címkemezők, sarokpöttyök, forgató nyilak, nézetek menü); a nyilak sötétebbek lettek.
- Obsidian vault a dokumentációhoz (ez).
- [[Fájltársítás]] ablak: formátumonkénti pipák ikonokkal, „Összes” pipa, Windows-beállítás útmutató.
- Az alkalmazás új neve: **Simple 3D Viewer**.
- Egy kattintásos `.cmd` beállító fájl a böngészős változathoz; egy másik gépen nem találta az alkalmazást.
- **[[Asztali alkalmazás]] (Windows)**: telepítő (UAC), első indításkor fájltársítás ablak Windows-engedéllyel,
  frissítésjelzés és frissítés gombnyomásra, eltávolítás az alkalmazás menüjéből (mindent töröl), a régi böngészős
  változat eltávolítása. A weboldal Windowson az asztali telepítőt kínálja. Első kiadás: **v1.0.0**.
- **v1.0.1**: önjavítás: a böngészős változat eltávolítása után ottmaradt, nem létező bejegyzésre mutató alapértelmezések
  törlése (emiatt nyílt volna a `.step` továbbra is a régi változattal).
