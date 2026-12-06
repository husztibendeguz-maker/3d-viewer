// Simple HU / EN translations. The chosen language is remembered in localStorage.

const dict = {
  hu: {
    appTitle: 'Simple 3D Viewer',
    open: 'Megnyitás',
    openTip: 'Fájl megnyitása (Ctrl+O)',
    fit: 'Igazítás a képernyőhöz (F)',
    views: 'Nézetek',
    viewFront: 'Elölnézet',
    viewBack: 'Hátulnézet',
    viewLeft: 'Bal oldal',
    viewRight: 'Jobb oldal',
    viewTop: 'Felülnézet',
    viewBottom: 'Alulnézet',
    viewIso: 'Izometrikus',
    viewIsoTip: 'Izometrikus nézet (0)',
    edges: 'Élek megjelenítése (E)',
    projection: 'Ortografikus / perspektivikus vetítés (P)',
    projOrtho: 'ORTO',
    projPersp: 'PERSP',
    measure: 'Mérés',
    measureTip: 'Távolságmérés (M)',
    clearMeasure: 'Mérések törlése',
    cubeFront: 'Elöl',
    cubeBack: 'Hátul',
    cubeLeft: 'Bal',
    cubeRight: 'Jobb',
    cubeTop: 'Felül',
    cubeBottom: 'Alul',
    dropTitle: 'Húzd ide a 3D fájlt',
    dropSub: 'vagy kattints ide / a Megnyitás gombra',
    formats: 'Támogatott: STEP, IGES, BREP, STL, OBJ, PLY, 3MF, glTF/GLB, FBX',
    processing: '{name} feldolgozása…',
    loadError: 'Nem sikerült megnyitni: {name}',
    unsupported: 'Nem támogatott formátum: .{ext}',
    emptyModel: 'A fájl nem tartalmaz megjeleníthető geometriát',
    size: 'Befoglaló méret',
    triangles: 'háromszög',
    parts: 'test',
    measurements: 'Mérések',
    measureHint1: 'Kattints az első pontra',
    measureHint2: 'Kattints a második pontra · Esc: mégse',
    snapVertex: 'Csúcspont',
    snapEdge: 'Él',
    snapCenter: 'Kör középpont, Ø {d} mm',
    snapFace: 'Felület',
    shiftTip: 'Shift: középpont-illesztés ki',
    centerOf: 'Ø {d} középpont',
    mouseHelp: 'Bal gomb: forgatás · Jobb/középső: mozgatás · Görgő: nagyítás',
    remove: 'Törlés',
    bigFile: 'Nagy fájl: a betöltés akár néhány percig is tarthat (a színek ilyenkor nem töltődnek be)',
    stage_init: 'OpenCascade indítása…',
    stage_read: 'STEP fájl beolvasása…',
    stage_transfer: 'Geometria felépítése…',
    stage_mesh: 'Felületek háromszögelése…',
    stage_extract: 'Alkatrészek előkészítése…',
    samples: 'Minták',
    samplesTip: 'Mintamodellek a megjelenítés kipróbálásához',
    install: 'Telepítés',
    installTip: 'Telepítés alkalmazásként erre az eszközre',
    updateReady: 'Új verzió érhető el – kattints ide a frissítéshez',
    assoc: 'Fájltársítás',
    assocTip: 'Fájltársítások: mely fájlokat nyissa meg ez a program',
    assocTitle: 'Legyen a Simple 3D Viewer az alapértelmezett?',
    assocIntro: 'Válaszd ki, mely fájltípusokat nyissa meg ez a program, amikor duplán kattintasz rájuk.',
    assocAll: 'Összes formátum',
    assocLater: 'Most nem',
    assocNext: 'Tovább',
    assocStep2Title: 'Utolsó lépés: jóváhagyás a Windowsban',
    assocWhy: 'Biztonsági okból a Windows egyetlen programnak sem engedi, hogy saját magát állítsa be alapértelmezettnek, ezt egyszer neked kell jóváhagynod. Kiterjesztésenként kb. 3 kattintás.',
    assocHow1: 'Kattints a „Windows beállítások megnyitása” gombra (ha a böngésző rákérdez, engedélyezd).',
    assocHow2: 'Felül a fájltípus-keresőmezőbe illeszd be a kiterjesztést (lent a Másolás gombbal másolhatod).',
    assocHow3: 'Kattints a találatra, válaszd a „Simple 3D Viewer” programot, majd az „Alapértelmezett beállítása” gombot.',
    assocOpenSettings: 'Windows beállítások megnyitása',
    assocCopy: 'Másolás',
    assocCopied: 'Másolva ✓',
    assocDone: 'Kész',
    assocAlt: 'Másik mód: jobb klikk egy ilyen fájlon → Társítás → Másik alkalmazás választása → Simple 3D Viewer → Mindig.',
    assocBack: 'Vissza',
    assocClose: 'Bezárás',
    fmt_step: 'CAD modell (Onshape, SolidWorks, Fusion…)',
    fmt_iges: 'CAD felületmodell',
    fmt_brep: 'OpenCascade CAD modell',
    fmt_stl: '3D nyomtatás, háromszögháló',
    fmt_3mf: '3D nyomtatás, színekkel',
    fmt_obj: 'Háromszögháló (Blender stb.)',
    fmt_ply: 'Háló, 3D szkennelés',
    fmt_gltf: 'Webes 3D modell',
    fmt_fbx: 'Animáció, játékmotor',
  },
  en: {
    appTitle: 'Simple 3D Viewer',
    open: 'Open',
    openTip: 'Open file (Ctrl+O)',
    fit: 'Fit to screen (F)',
    views: 'Views',
    viewFront: 'Front',
    viewBack: 'Back',
    viewLeft: 'Left',
    viewRight: 'Right',
    viewTop: 'Top',
    viewBottom: 'Bottom',
    viewIso: 'Isometric',
    viewIsoTip: 'Isometric view (0)',
    edges: 'Show edges (E)',
    projection: 'Orthographic / perspective projection (P)',
    projOrtho: 'ORTHO',
    projPersp: 'PERSP',
    measure: 'Measure',
    measureTip: 'Measure distance (M)',
    clearMeasure: 'Clear measurements',
    cubeFront: 'Front',
    cubeBack: 'Back',
    cubeLeft: 'Left',
    cubeRight: 'Right',
    cubeTop: 'Top',
    cubeBottom: 'Bottom',
    dropTitle: 'Drop a 3D file here',
    dropSub: 'or click here / the Open button',
    formats: 'Supported: STEP, IGES, BREP, STL, OBJ, PLY, 3MF, glTF/GLB, FBX',
    processing: 'Processing {name}…',
    loadError: 'Could not open: {name}',
    unsupported: 'Unsupported format: .{ext}',
    emptyModel: 'The file contains no displayable geometry',
    size: 'Bounding box',
    triangles: 'triangles',
    parts: 'bodies',
    measurements: 'Measurements',
    measureHint1: 'Click the first point',
    measureHint2: 'Click the second point · Esc: cancel',
    snapVertex: 'Vertex',
    snapEdge: 'Edge',
    snapCenter: 'Circle center, Ø {d} mm',
    snapFace: 'Face',
    shiftTip: 'Shift: disable center snap',
    centerOf: 'Ø {d} center',
    mouseHelp: 'Left: rotate · Right/middle: pan · Wheel: zoom',
    remove: 'Remove',
    bigFile: 'Large file: loading may take a few minutes (colours are not loaded in this mode)',
    stage_init: 'Starting OpenCascade…',
    stage_read: 'Reading STEP file…',
    stage_transfer: 'Building geometry…',
    stage_mesh: 'Triangulating surfaces…',
    stage_extract: 'Preparing parts…',
    samples: 'Samples',
    samplesTip: 'Sample models to try the viewer',
    install: 'Install',
    installTip: 'Install as an app on this device',
    updateReady: 'A new version is available – click here to update',
    assoc: 'File types',
    assocTip: 'File associations: which files this app opens',
    assocTitle: 'Make Simple 3D Viewer the default?',
    assocIntro: 'Choose which file types this app should open when you double-click them.',
    assocAll: 'All formats',
    assocLater: 'Not now',
    assocNext: 'Next',
    assocStep2Title: 'Last step: confirm in Windows',
    assocWhy: 'For security, Windows never lets an app make itself the default, so you confirm it once. About 3 clicks per extension.',
    assocHow1: 'Click “Open Windows Settings” (allow it if the browser asks).',
    assocHow2: 'Paste the extension into the file type search box at the top (copy it with the Copy button below).',
    assocHow3: 'Click the result, choose “Simple 3D Viewer”, then “Set default”.',
    assocOpenSettings: 'Open Windows Settings',
    assocCopy: 'Copy',
    assocCopied: 'Copied ✓',
    assocDone: 'Done',
    assocAlt: 'Alternatively: right-click such a file → Open with → Choose another app → Simple 3D Viewer → Always.',
    assocBack: 'Back',
    assocClose: 'Close',
    fmt_step: 'CAD model (Onshape, SolidWorks, Fusion…)',
    fmt_iges: 'CAD surface model',
    fmt_brep: 'OpenCascade CAD model',
    fmt_stl: '3D printing, triangle mesh',
    fmt_3mf: '3D printing, with colours',
    fmt_obj: 'Triangle mesh (Blender etc.)',
    fmt_ply: 'Mesh, 3D scanning',
    fmt_gltf: 'Web 3D model',
    fmt_fbx: 'Animation, game engines',
  },
};

let lang = localStorage.getItem('viewer.lang')
  || ((navigator.language || '').toLowerCase().startsWith('hu') ? 'hu' : 'en');
if (!dict[lang]) lang = 'en';

const listeners = [];

export function t(key, vars) {
  let s = dict[lang][key] ?? dict.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export function getLang() { return lang; }

export function setLang(l) {
  if (!dict[l] || l === lang) return;
  lang = l;
  localStorage.setItem('viewer.lang', l);
  applyDom();
  listeners.forEach((f) => f(l));
}

export function onLangChange(f) { listeners.push(f); }

export function applyDom(root = document) {
  document.documentElement.lang = lang;
  document.title = t('appTitle');
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
    el.setAttribute('aria-label', el.title);
  });
}

/** Number formatting using the current language's decimal separator. */
export function fmt(n, digits = 2) {
  return Number(n).toLocaleString(lang === 'hu' ? 'hu-HU' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
