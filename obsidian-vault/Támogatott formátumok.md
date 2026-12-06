---
tags: [simple-3d-viewer, hasznalat]
---
# Támogatott formátumok

Vissza: [[00 Kezdőlap]] · Kód: [[loaders.js]]

| Formátum | Kiterjesztés | Feldolgozás | Megjegyzés |
|---|---|---|---|
| STEP | .step, .stp | OpenCascade (WebAssembly) | Színek, CAD élek; nagy fájlokhoz külön út: [[Nagy STEP fájlok]]; Onshape tesszellált exporthoz: [[Tesszellált STEP]] |
| IGES | .iges, .igs | OpenCascade | |
| BREP | .brep, .brp | OpenCascade | |
| STL | .stl | three.js | Élek a háromszöghálóból (30°-os törésszög) |
| OBJ | .obj | three.js | Y-fel → Z-fel forgatás |
| PLY | .ply | three.js | |
| 3MF | .3mf | three.js | Saját anyagok megmaradnak |
| glTF / GLB | .gltf, .glb | three.js | Méterben → ×1000 mm, Y-fel |
| FBX | .fbx | three.js | Y-fel |

Mértékegység: minden mm-ben jelenik meg.
