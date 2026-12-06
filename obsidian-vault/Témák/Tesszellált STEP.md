---
tags: [simple-3d-viewer, muszaki]
---
# Tesszellált STEP (Onshape)

Vissza: [[00 Kezdőlap]] · Kód: [[loaders.js]]

Az Onshape tud „tesszellált” STEP-et is exportálni (AP242, `COMPLEX_TRIANGULATED_FACE`):
ebben nincs pontos B-rep geometria, csak háromszögháló.

## Tünet
Az alkatrész egyszínű sötét foltnak látszott, a lyukak és hornyok nem látszottak, élek sem voltak.

## Ok
A beolvasó hibás normálisokat adott: a háromszögek ~72%-ánál ellentétes irányba mutattak, mint a háromszög
körüljárása, így a fény rossz oldalról érte a felületet. B-rep lapok híján CAD élek sem keletkeztek.

## Megoldás
- Betöltéskor ellenőrzés: a normálisok egyeznek-e a háromszögek irányával (legalább 90%-ban, mintavétellel).
  Ha nem, újraszámolás 30°-os törésszöggel (az éles élek élesek maradnak).
- Ha nincs CAD él, a háromszöghálóból számolt élek jelennek meg (25°).

## Tipp
Onshape-ből lehetőleg a **normál (nem tesszellált) STEP** exportot érdemes választani: pontosabb geometria,
pontosabb mérés, és a színek is átjönnek. A tesszellált fájl saját színe jelenleg nem töltődik be.
