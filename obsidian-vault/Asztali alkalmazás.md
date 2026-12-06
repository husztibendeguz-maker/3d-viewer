---
tags: [simple-3d-viewer, telepites, windows]
---
# Asztali alkalmazás (Windows)

Vissza: [[00 Kezdőlap]] · Lásd még: [[Telepítés]], [[Frissítés]], [[Fájltársítás]]
Kód: `desktop/main.js`, `desktop/preload.js`, `desktop/winreg.js`, `js/desktop.js`, `build/installer.nsh`, `package.json`

A webes változat mellett a Simple 3D Viewer rendes, telepíthető Windows-programként is elérhető
(`Simple-3D-Viewer-Setup.exe`). Ugyanaz a nézegető fut benne, de **a saját, telepített fájljaiból**
(a könyvtárakkal együtt), így offline is működik, és csak akkor változik, amikor a felhasználó frissít.

Letöltés: https://github.com/husztibendeguz-maker/3d-viewer/releases/latest/download/Simple-3D-Viewer-Setup.exe
(a weboldalon Windowson a **Windows-alkalmazás** gomb is ide visz).

## Telepítés
1. A telepítő elindítása → a Windows engedélyt kér (UAC), mert a `Program Files` mappába telepít, minden felhasználónak.
2. Ha a Windows figyelmeztet („A Windows megvédte a számítógépet”): **További információ → Futtatás mindenképp**.
   Ez azért van, mert a program nincs digitálisan aláírva (az aláíró tanúsítvány évi díjas).
3. Telepítés közben a program bekerül a „Társítás” listába és a Beállítások → Alapértelmezett alkalmazások közé.
4. A végén elindul, és **felugrik a [[Fájltársítás]] ablak**: formátumonkénti pipák ikonokkal, „Összes formátum”.
   **Alkalmaz** → a Windows engedélyt kér → kész.
5. Ha a gépen még fent van a korábbi, **böngészőből telepített változat**, az ablak szól, és egy gombbal eltávolítható
   (a Chrome / Edge a saját ablakában kér megerősítést).

## Menü (⋮ a jobb felső sarokban)
- **Fájltársítások…**: a pipák a mostani állapotot mutatják; módosítás után Alkalmaz → Windows-engedély.
  Egy formátum pipájának levétele visszaadja azt a korábbi programnak.
- **Frissítések keresése**
- **Böngészős változat eltávolítása** (csak ha még fent van)
- **Eltávolítás…**: megerősítés után elindítja az eltávolítót (Windows-engedéllyel), az alkalmazás bezárul.
- A menü alján a verziószám.

## Mit töröl az eltávolítás?
- a program fájljait, a Start menü és az asztali parancsikont;
- az összes fájltársítást és registry-bejegyzést (gépszintű és felhasználói): ProgId-k, „Társítás” lista,
  Alapértelmezett alkalmazások bejegyzés, a felhasználó saját választásai, ha a Simple 3D Viewerre mutattak;
- a beállításokat (`%APPDATA%\Simple 3D Viewer`) és a letöltött frissítéseket (`%LOCALAPPDATA%\simple-3d-viewer-updater`);
- kérésre a böngészős változatot is.

Frissítéskor az eltávolító is lefut a háttérben, ilyenkor a fájltársítások és a beállítások **megmaradnak**.

## Frissítés
Lásd [[Frissítés#Asztali alkalmazás]]. Röviden: induláskor és 6 óránként megnézi a GitHub Releases-t; ha van újabb,
felül kék sáv: „Új verzió érhető el – kattints a frissítéshez” → letöltés (százalék) → „Újraindítás és telepítés”
(Windows-engedély). Kattintás nélkül semmit nem tölt le és nem telepít.

## Hogyan működik?
- **Electron** (Chromium + Node.js), `electron-builder` NSIS telepítővel, `electron-updater` a frissítéshez.
- Az oldal az `app://local/` címről töltődik; a webes változat CDN-címeit (`cdn.jsdelivr.net/npm/...`) a program
  a telepített `node_modules` másolatokra irányítja át (three, three-mesh-bvh, occt-import-js, replicad-opencascadejs).
- Dupla kattintásra a Windows a fájl útvonalával indítja a programot; ha már fut, a meglévő ablakban nyílik meg.
- A fájltársításokat PowerShell-szkriptek írják (`desktop/winreg.js`). A gépszintű részhez a program önmagát indítja
  rendszergazdaként (`--s3v-elevated=...`), ezért a UAC-ablakban „Simple 3D Viewer” látszik.
  A telepítő `--s3v-register`, az eltávolító `--s3v-unregister` kapcsolóval hívja ugyanezt.

## Kiadás (új verzió)
1. A változtatás push-olása a `main` ágra (a weboldal ettől azonnal frissül).
2. Új címke: `git tag v1.0.1` majd `git push origin v1.0.1`.
3. A GitHub Actions (`.github/workflows/desktop.yml`) Windowson megépíti a telepítőt, és kiadja (Release).
   A verziószám a címkéből jön. Kézzel indítva (workflow_dispatch) csak megépíti, nem adja ki.
4. A telepített alkalmazások a következő ellenőrzéskor jelzik az új verziót.
