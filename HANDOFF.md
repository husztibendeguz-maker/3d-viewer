# Simple 3D Viewer: átadási dokumentum (handoff)

Állapot: **2026-12-10**, utolsó kiadás **v1.0.1** (commit `8853581`, `main`).
Folyamatban (2026-12-10 este): párhuzamos STEP betöltés, fókusz mód / elrejtés, metszet nézet — lásd 8. pont „Nincs kipróbálva”.
Ez a fájl egy új fejlesztőnek / AI-asszisztensnek szól: ebből (és a forráskódból) mindent tud folytatni.
Részletesebb, témánkénti leírás: `obsidian-vault/` (31 jegyzet, magyarul; kezdőlap: `00 Kezdőlap.md`).

---

## 1. Mi ez?

CAD-szerű, **csak megtekintésre** szolgáló 3D nézegető: STEP (elsősorban Onshape exportok), IGES, BREP, STL, 3MF,
OBJ, PLY, glTF/GLB, FBX. Igazítás a képernyőhöz, szabványos nézetek, Onshape-stílusú nézetkocka, CAD élek,
távolságmérés, magyar/angol felület. A modellek soha nem töltődnek fel sehova, minden az eszközön fut.

Két formában létezik, **ugyanazzal a kóddal**:

| | Webes változat (PWA) | Asztali Windows-alkalmazás |
|---|---|---|
| Hol | https://husztibendeguz-maker.github.io/3d-viewer/ | `Simple-3D-Viewer-Setup.exe` (GitHub Releases) |
| Kinek | Android, böngésző, bármi | Windows 10/11 x64 |
| Frissül | minden push után azonnal (GitHub Pages) | csak új kiadásra (`vX.Y.Z` címke), a felhasználó kattintására |
| Fájltársítás | nem tud (csak kézi útmutató) | igen, Windows-engedéllyel (UAC) |
| Technológia | statikus oldal + service worker | Electron 45 + electron-builder (NSIS) + electron-updater |

Linkek:
- Forráskód: https://github.com/husztibendeguz-maker/3d-viewer (publikus, ág: `main`)
- Telepítő (mindig a legújabb): https://github.com/husztibendeguz-maker/3d-viewer/releases/latest/download/Simple-3D-Viewer-Setup.exe
- Kiadások: https://github.com/husztibendeguz-maker/3d-viewer/releases
- Build: https://github.com/husztibendeguz-maker/3d-viewer/actions (workflow: „Desktop app”)

---

## 2. A tulajdonos kérései (állandó munkaszabályok)

- **Nyelv:** a felhasználó magyarul ír; a felület, a jegyzetek és a commit üzenetek magyarok. Kódkommentek angolul.
- **Automatikus feltöltés:** minden **kipróbált, működő** változást commitolni és pusholni kell a `main` ágra, kérdezés nélkül,
  és megírni a felhasználónak, mi változott. A webes változat ettől azonnal élesedik.
- **Asztali kiadás:** ha a változás az asztali alkalmazást is érinti, push után új címke kell (következő patch verzió):
  `git tag v1.0.2` → `git push origin v1.0.2`. A GitHub Actions megépíti és kiadja; a telepített appok jelzik.
- **Commit szerző:** `husztibendeguz-maker`, GitHub noreply címmel; soha ne kerüljön bele a felhasználó valódi e-mail címe.
- **Soha ne kerüljön a repóba:** `_test/` (a felhasználó saját modelljei, pl. `robot.step`), `.claude/`, `node_modules/`, `dist/`, `vendor/`.
- **Ketten használják:** a felhasználó és egy társa (másik Windows gép, Remote Controlon keresztül ugyanabban a chatben).
  A másik gépre nem látni rá; ott a hibákat a felhasználók leírása / képernyőképe alapján kell kideríteni.
- Előzmény: az Onshape-szerű kinézet fontos (nézetkocka a referenciakép alapján, ne legyenek túl sötét/világos színek).

---

## 3. Gyors kezdés

### Webes rész futtatása helyben
Nincs build lépés. A repó gyökerében:
```powershell
python -m http.server 8765 --bind 127.0.0.1
```
majd http://localhost:8765/. (A `.claude/launch.json` „viewer” néven ugyanezt indítja.)
Konzolból: `window.viewer` → `loadBuffer(name, arrayBuffer)`, `setView('front'|…|'iso')`, `fitView()`,
`setProjection(ortho)`, `measure`, `model`, `camera`, `target`, `meshes`.

### Asztali app építése
- **A fejlesztő gépen nincs Node.js**, ezért az asztali app **csak a GitHub Actionsben épül** (`.github/workflows/desktop.yml`, `windows-latest`).
  - Kézi build (kiadás nélkül): `gh workflow run desktop.yml --ref main` → az eredmény artifactként tölthető le
    (`gh run download <run-id>`): `Simple-3D-Viewer-Setup.exe`, `latest.yml`, `win-unpacked/`.
  - Kiadás: `vX.Y.Z` címke push → a workflow a címkéből veszi a verziót (`npm version`), és `--publish always`.
- Ha van Node: `npm install` → `npm run vendor` → `npm start` (fejlesztői futtatás) vagy `npm run dist`.

### Kiadás lépései
1. Változtatás, teszt, commit, push `main`.
2. `git tag v1.0.2 && git push origin v1.0.2`
3. Kb. 2 perc múlva kész a Release (`gh release view v1.0.2`).

---

## 4. Felépítés (fájlok)

```
index.html              oldal + import map (three, three/addons/, three-mesh-bvh a jsDelivr CDN-ről)
manifest.webmanifest    PWA: név, ikonok, file_handlers, share_target (Android „Megosztás”)
sw.js                   service worker (VERSION='v3'): app fájlok network-first, CDN könyvtárak cache-first, share inbox
css/style.css           minden stílus (eszköztár, menük, nézetkocka, modális ablakok, értesítések)
js/main.js              (804 sor) jelenet, kamera, saját kvaternió-trackball (szabad forgatás), nézetek, fitView,
                        anyagok + színkorlát, betöltés, eszköztár, menük, mérés UI, nyelv, PWA, webes frissítésfigyelés,
                        asztali mód indítása (initDesktop)
js/loaders.js           formátumonkénti betöltés; STEP → szétbontás + OpenCascade worker pool (loadStepParallel,
                        időkorlát, újrapróbálás, meshParams), többi CAD → egy worker; normálvektor-ellenőrzés
js/step-plan.js         STEP indexelés bájtszinten, összeállítás-gráf, mátrixok, alkatrészenkénti önálló STEP (Node-ban is fut)
js/step-plan-worker.js  modul worker: planStep + buildJob igény szerint (az eredeti fájl itt marad)
js/parts.js             alkatrészek: kijelölés, fókusz (90% átlátszó többi), elrejtés, anyagváltozatok
js/section.js           metszet: vágósík X/Y/Z/nézet, csúszka, húzható nyíl, stencil kitöltés
js/pick.js              sugárkövetés: csak látható, vágósík szerint szűrve, lusta BVH
js/occt-worker.js       klasszikus worker, occt-import-js 0.0.23 (STEP/IGES/BREP), színek, CAD élek
js/occt-big-worker.js   modul worker, replicad-opencascadejs 1.2.1 (4 GB wasm) – 40 MB feletti STEP-ekhez, színek nélkül
js/face-edges.js        CAD élek kinyerése (B-rep lapok határai)
js/measure.js           távolságmérés (three-mesh-bvh raycast, kör-középpont illesztés, CSS2D címkék)
js/viewcube.js          Onshape-stílusú nézetkocka (saját geometria, vásznas címkék, SVG forgató nyilak, nézetek menü)
js/i18n.js              HU/EN szótár, t(key, vars), applyDom (data-i18n, data-i18n-title)
js/assoc.js             fájltársítás ablak (asztali: Alkalmaz+UAC; web: asztali app letöltés + kézi útmutató)
js/desktop.js           csak asztali módban: fájlnyitás argumentumból, ⋮ menü, frissítési sáv, eltávolítás ablak
desktop/main.js         Electron főfolyamat (helper módok, app:// protokoll, IPC, frissítés, egyszeri példány)
desktop/preload.js      window.desktop híd (contextBridge)
desktop/winreg.js       minden Windows registry munka PowerShell szkriptekkel (lásd 6. pont)
desktop/vendor.js       build lépés: CDN könyvtárak → vendor/npm/ (electron-builder kidobná a three/examples mappát)
build/installer.nsh     NSIS kiegészítés: telepítéskor --s3v-register, eltávolításkor --s3v-unregister + updater cache törlés
package.json            verzió, függőségek, electron-builder konfiguráció (perMachine, assisted, hu/en, GitHub publish)
.github/workflows/desktop.yml  Windows build + kiadás
samples/                mintamodellek (Minták menü, samples/index.json)
tools/                  generate-samples.html (replicad), debug-step.html (STEP diagnosztika)
obsidian-vault/         részletes dokumentáció (magyar)
TELEPITES.md            telepítési útmutató felhasználóknak
```

Koordináták: **Z felfelé, mm**. Alapszín: `#a9b4c2`.

---

## 5. Fontos műszaki döntések és buktatók (amit már megtanultunk)

**Párhuzamos STEP betöltés (2026-12-10)** — részletek: vault `Témák/Párhuzamos STEP betöltés.md`
- A STEP-et JS bontja szét (`step-plan.js`): minden különböző geometria egy önálló kis STEP, ezeket N worker
  (CPU-mag − 1, max 8, memória szerint kevesebb) olvassa occt-import-js-szel. Ismétlődő alkatrész egyszer hálózódik,
  a jelenetben közös geometria + mátrix (`part.matrix`). A modell menet közben épül (`beginModel/addParts/finishModel`).
- Hálózás finomsága: `meshParams` (fájlméret szerint 4 fokozat, abszolút eltérés a teljes modell átlójához mérve).
- Ha a szétbontó nem érti a fájlt (`null`), marad a régi út (occt-worker / occt-big-worker).
- A jelenet két menetben rajzol: `scene` (vágósíkkal) + metszet-kitöltés, majd `overlayScene` (mérés, sík) vágás nélkül.
  A renderer `stencil: true`.
- Mérés: az élek tömbje a rész saját koordinátáiban van, a `measure.js` oda-vissza transzformál.

**Megjelenítés**
- **Szabad forgatás** minden irányban: saját kvaternió-trackball; az OrbitControls csak pan/zoom (zoomToCursor, screenSpacePanning).
  A `flyTo` explicit „fel” vektorral slerpel.
- **Tesszellált Onshape STEP** sötét volt: a normálok ~72%-a fordított. `normalsMatchWinding` (mintavételezett, ≥90% egyezés),
  különben `toCreasedNormals(30°)`. Üres CAD éleknél EdgesGeometry(25°).
- **Színkorlát:** HSL világosság 0,42–0,82 közé szorítva (`liftColor`, `liftVertexColors`), hogy a lyukak/mélyedések látsszanak.
- **Nagy STEP** (> 40 MB, pl. 96 MB-os robot.step: 677 test, 4 M háromszög, ~110 s): külön worker, futás után leáll
  (a wasm memória nem zsugorodik). Kisebb fájlnál, ha az occt-import-js üreset ad (memória), automatikusan átvált.
- **Nézetkocka:** H=0.5, ROUND=0.16, testszín 0xcdd5e0, hover 0x7fa8ec, fehér lekerekített címkemezők, fehér sarokpöttyök (52°),
  SVG nyilak (#9aa8bb, hover #2f6fde) 90°-os lépésekkel; mobilon 0.72-es skála.

**Webes frissítés**
- Nyitva hagyott PWA ablak magától nem frissül → 5 percenként / fókuszkor HEAD `js/main.js` (Last-Modified/ETag);
  modell nélkül azonnal újratölt, modellel kék sáv. Asztali módban ez ki van kapcsolva.

**Miért lett asztali app?**
- A böngészőből telepített PWA-t Windowson nem lehet megbízhatóan alapértelmezetté tenni (a `.cmd` beállító fájl
  a második gépen nem találta a telepített appot). Ezért rendes telepítő készült. A webes oldal Windowson
  „Windows-alkalmazás” gombot mutat (a PWA telepítés gombja ott rejtve van).

**Asztali app buktatók**
- **electron-builder alapból kihagyja a `node_modules/*/examples` mappákat** → a three.js addonok hiányoztak (a nézegető el sem indult).
  Megoldás: `desktop/vendor.js` a buildben `vendor/npm/<csomag>/...`-ba másol; a könyvtárak devDependencies-ben vannak.
- Az oldal `app://local/` címről töltődik (`protocol.handle`), a `.js/.html` fájlokban a `https://cdn.jsdelivr.net/npm/`
  előtag `app://local/npm/`-re cserélődik, ami a `vendor/npm`-ből szolgál ki (verziót figyelmen kívül hagyja).
- **Chrome a PWA eltávolításakor** törli a saját ProgId-ját, de a `HKCU\Software\Classes\.step` alapértelmezést és az
  `OpenWithProgids` bejegyzést ráhagyja a nem létezőre, ami felülírja a gépszintű beállítást → `healScript`
  (minden indításkor, Alkalmaz után, és a böngészős app tényleges eltávolítása után). Ez a v1.0.1 javítása.
- A rendszergazdai munkát az app **önmagát indítva** végzi (`--s3v-elevated=<base64 JSON>`), így a UAC ablakban
  „Simple 3D Viewer” látszik; a helper módok még a single-instance lock előtt futnak és `process.exit`-tel lépnek ki.
- Frissítéskor az NSIS az előző verzió eltávolítóját is futtatja → `${isUpdated}` esetén **nem** szabad társításokat törölni.
- **Nincs kódaláírás** → SmartScreen: „További információ → Futtatás mindenképp”. A telepítő ~138 MB.

---

## 6. Windows registry (mit ír az asztali app)

Gépszinten (HKLM, UAC-cal), `machineScript`:
- `Software\Classes\Simple3DViewer.<id>` formátumonként (step, iges, brep, stl, 3mf, obj, ply, gltf, fbx):
  típusnév „STEP 3D model”, `DefaultIcon` = exe,0, `shell\open\command` = `"…\Simple 3D Viewer.exe" "%1"`
- `Software\Classes\.<ext>`: `OpenWithProgids` mindig; alapértelmezett érték csak a kipipáltaknál (a többiről a sajátot leveszi)
- `Software\Simple3DViewer\Capabilities` (+ `FileAssociations`), `Software\RegisteredApplications` → „Simple 3D Viewer”
- `Software\Classes\Applications\Simple 3D Viewer.exe` (FriendlyAppName, SupportedTypes, parancs)

Felhasználónál (HKCU, engedély nélkül), `userScript` + `healScript`:
- kipipált kiterjesztés: más program `UserChoice`/`UserChoiceLatest` választásának és `HKCU\Software\Classes\.ext` felülírásának törlése
- le nem pipált: a saját választásunk törlése
- nem létező ProgId-ra mutató alapértelmezés / UserChoice / OpenWithProgids törlése
- a régi `.cmd` maradéka: `Simple3DViewer.Model`

Egyéb szkriptek: `queryScript` (melyik kiterjesztés a miénk), `browserAppsScript` (Chrome/Edge PWA eltávolító bejegyzései:
`HKCU\…\Uninstall\*` ahol DisplayName ~ „Simple 3D Viewer|3D Nézegető” és `--uninstall-app-id`), `browserCleanupScript`,
`unregisterScript` (minden fenti törlése; az eltávolító hívja). 13 kiterjesztés: `.step .stp .iges .igs .brep .brp .stl .3mf .obj .ply .gltf .glb .fbx`.

Eltávolításkor törlődik még: program fájlok, parancsikonok, `%APPDATA%\Simple 3D Viewer` (deleteAppDataOnUninstall),
`%LOCALAPPDATA%\simple-3d-viewer-updater`.

---

## 7. Hogyan teszteltünk (újra használható módszerek)

- **Webes UI:** helyi szerver + böngésző; asztali UI-t „ál-`window.desktop`”-tal: egy `index.html` másolat a `<head>` elején
  `<base href="/">` + egy `window.desktop = {...}` csonk (info, ready, readFile, onOpenFile, getAssoc, setAssoc, findBrowserApps,
  removeBrowserApps, uninstall, checkUpdate, downloadUpdate, installUpdate, onUpdate), pl. `_test/desktop-stub.html`.
- **PowerShell szkriptek:** a `desktop/winreg.js`-t böngészőben `new Function('require','module','Buffer', code)`-dal betöltve
  le lehet generálni a szkripteket, majd `[System.Management.Automation.Language.Parser]::ParseFile` szintaxis-ellenőrzés;
  a csak olvasó szkriptek (query, browserApps) élesben is futtathatók.
- **Kész asztali app vizsgálata:** `"Simple 3D Viewer.exe" --remote-debugging-port=9333 "fájl.step"`, majd CDP-n
  (`http://127.0.0.1:9333/json` → websocket, `Runtime.evaluate`, `Page.captureScreenshot`). Egy kis PowerShell CDP kliens
  (`ClientWebSocket`) elég; GUI indításhoz a sandboxon kívül kell futtatni. F12 is nyit DevTools-t az appban.
- Dupla kattintás szimulálása: `Start-Process "minta.step"` (ShellExecute „open”).

Kipróbálva ezen a gépen (2026-12-06): telepítés (UAC), regisztráció, első indításos ablak, Alkalmaz (UAC), dupla kattintás,
második fájl ugyanabban az ablakban, 96 MB-os STEP, régi böngészős változat eltávolítása, frissítés 1.0.0 → 1.0.1 (társítások és
beállítások megmaradtak).

---

## 8. Nyitott kérdések, ismert korlátok, teendők

**Nincs kipróbálva**
- **A 2026-12-10-i változások böngészőben / asztali appban** (párhuzamos betöltés, fókusz, elrejtés, metszet): a felhőben
  nem volt elérhető a three.js / OpenCascade CDN, csak a JS logika lett Node-ban tesztelve (szétbontó, élek, lint).
  Első lépés: helyi szerver, a mintákon és a `_test/robot.step`-en kipróbálni, összevetni a `{ legacy: true }` úttal.
- Eltávolítás az app ⋮ menüjéből (és az eltávolító `--s3v-unregister` lépése élesben).
- Telepítés a **második felhasználó gépén** (ott a régi `.cmd` nem találta a PWA-t; Edge-dzsel is lehetett telepítve).
- Edge-dzsel telepített PWA felismerése/eltávolítása (a logika általános, de csak Chrome-mal volt tesztelve).

**Ismert korlátok**
- Nagy STEP úton nincsenek színek; tesszellált STEP saját színe nem olvasódik be.
- Csak x64 Windows; nincs aláírás (SmartScreen figyelmeztet).
- `actions/upload-artifact@v4` Node 20 elavulási figyelmeztetést ad (működik).

**Ötletek / teendők** (vault: `Ötletek és teendők.md`)
- Alkatrészlista panel; nagyon sok alkatrésznél BatchedMesh (kevesebb rajzolási hívás)
- Tesszellált STEP színe
- Teszt 100–150 alkatrészes összeállítással (teljesítmény, memória)
- Érintőképernyős teszt Androidon (szabad forgatás, nézetkocka nyilai, mérés)

---

## 9. Kezelés (röviden)

Egér: bal = forgatás, jobb/középső = mozgatás, görgő = nagyítás a kurzor felé. Érintés: 1 ujj forgat, 2 ujj mozgat/nagyít.
Bal kattintás: kijelölés (Ctrl/Shift: több) · jobb kattintás: alkatrész menü (fókusz, elrejtés, csak ez, ráközelítés).
Billentyűk: `Ctrl+O` megnyitás · `F` igazítás · `1–6` elöl/hátul/bal/jobb/felül/alul · `0` izometrikus · `E` élek ·
`P` orto/perspektíva · `M` mérés · `Shift` (mérés közben) kör-középpont illesztés ki · `I` fókusz · `H` elrejtés ·
`Shift+H` mind látszik · `S` metszet · `Esc` menü/mérés/kijelölés/fókusz bezárása.
Asztali app: jobb felső ⋮ menü → Fájltársítások…, Frissítések keresése, Böngészős változat eltávolítása, Eltávolítás…, verzió.
