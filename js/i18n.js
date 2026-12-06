// Simple HU / EN translations. The chosen language is remembered in localStorage.

const dict = {
  hu: {
    appTitle: '3D Nézegető',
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
  },
  en: {
    appTitle: '3D Viewer',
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
