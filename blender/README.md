# Modely z Blenderu

## Kormorán

Celý model (síť, kostra, pózy, textury) staví skript `cormorant.py`. Potřebuje Blender jako modul Pythonu:

```
uv venv --python 3.13 .venv-blender
uv pip install --python .venv-blender/bin/python bpy pillow numpy
.venv-blender/bin/python blender/cormorant.py            # přepíše src/assets/cormorant.glb a cormorant.blend
.venv-blender/bin/python blender/cormorant.py --preview  # navíc kontrolní rendery do .shots/bl_*.png
```

- `PROFILE` tvar těla a hlavy, `wing()` a `feather()` křídla, `paint()` barvy a struktura peří, `poses()` složená a sušící se křídla.
- `cormorant.blend` je k prohlížení. Ruční úpravy v něm další spuštění skriptu přepíše.
- Hra hledá kosti podle jmen (`body`, `neckA`–`neckC`, `head`, `tail`, `hum`/`uln`/`hand` + `R`/`L`, pera `T`, `S`, `P`). Přejmenování ji rozbije.

## Lidé a auto

`props.py` se spouští stejně a přepíše `src/assets/props.glb` a `props.blend`.

- `body()` skládá postavu z objemů, `dress()` ji oblékne, `WHO` je seznam typů. Každý typ má i verzi `_far` pro dálku.
- Barvy v modelu nejsou, jen čísla oblastí (kůže, svršek, spodek, vlasy…). Každého obarví až hra.
- Postoje a chůze nejsou v Blenderu, ale v `src/entities/people.ts`.
