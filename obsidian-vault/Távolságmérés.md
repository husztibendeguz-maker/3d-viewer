---
tags: [simple-3d-viewer, hasznalat]
---
# Távolságmérés

Vissza: [[00 Kezdőlap]] · Kód: [[measure.js]]

1. `M` vagy a **Mérés** gomb.
2. Kattints az első pontra, majd a másodikra. A távolság (mm) megjelenik a modellen és a jobb oldali listában.
3. `Esc`: megszakítás / kilépés. A kuka gomb az összes mérést törli, a listában egyenként is törölhetők.

## Illesztés (snap), elsőbbségi sorrendben
1. **Kör középpontja**: körív élre mutatva a kör közepe (az átmérő is kiíródik). `Shift`: kikapcsolja.
2. **Csúcspont**
3. **Él**: a legközelebbi pont az élen
4. **Felület**: a pont a lapon

A körillesztés a [[CAD élek|CAD élek]] láncaira illeszt kört. A találatkeresés BVH-gyorsítással működik
(three-mesh-bvh), így nagy modelleken is gyors.
