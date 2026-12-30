# Cormorant – Mediterranean Escape

Relaxační 3D hra pro mobilní prohlížeč. Hráč je kormorán a létá nad středomořským pobřežím. Žádné životy, skóre, časové limity ani povinné úkoly.

**Test úspěchu:** baví pět minut jen tak létat nad vodou? Když si změna konkuruje s pocitem z letu nebo klidem, vyhrává let a klid.

## Práce s gitem

- Všechno jde **rovnou do `main`**: commit a `git push origin HEAD:main`. Žádné pull requesty ani další větve, pokud o ně uživatel neřekne. Z `main` nasazuje Vercel, takže rozbitý build znamená rozbitou hru.
- Malé ucelené commity, zpráva česky, v prvním řádku co se změnilo pro hráče nebo pro kód.
- Před pushem musí projít `npm run check`.
- Fotky od uživatele do repa nepatří (jsou na nich lidé). Vizuální směr je popsaný v `docs/vizual.md`.

## Příkazy

| Příkaz | K čemu |
| --- | --- |
| `npm run dev` | vývoj, dostupné i z telefonu v síti |
| `npm run check` | typy, testy a build – povinné před pushem |
| `npm run build && npm run shots [-- start cala …]` | snímky z pevných míst do `.shots/`, vypíše i počet trojúhelníků |
| `npm run build && npm run play` | skutečná gesta v běžící hře |

`shots` a `play` potřebují Playwright; v cloudovém prostředí Claude Code je předinstalovaný, není v závislostech.

**Každou vizuální změnu ověř snímkem a opravdu se na něj podívej.** Adresa s `#debug` zpřístupní `window.game` a nespustí smyčku.

`blender/cormorant.py` staví kormorána, `blender/props.py` lidi a auto, viz `blender/README.md`. Soubory v `src/assets/` jsou vygenerované, neupravuj je ručně.

Z Blenderu je jen to, co má oblé tvary a vidí se zblízka (pták, lidé, auta). Domy, terén, voda, cesty, rostliny a obloha vznikají v kódu.

`play` pouštěj samostatně. Vedle běžících `shots` nestíhá a hlásí falešné chyby.

## Technologie

Vite, TypeScript (strict), Three.js s `WebGLRenderer`. Bez Reactu, bez Nextu, bez backendu. Hostování je statické (Vercel pozná Vite sám). Než přidáš závislost, zkus to bez ní.

## Architektura

```
src/sim/       Čistá logika BEZ importu three: let, terén, vlny, kolize, autopilot, místa. Tady jsou testy.
src/input/     Gesta → { x, y, brake } + tap / doubleTap / hold
src/render/    Atmosféra, moře, obloha, materiály, terén, kamera, částice, kvalita
src/entities/  Kormorán, lodě, lidé a auta, rostliny, ryby, rackové
src/world/     Stavba lokalit: marina, pueblo, coast (pláž, zátoka, maják, ostrov, příroda)
src/audio/     Syntetizovaný zvuk, žádné soubory
src/ui/        HUD, deník, úvodní obrazovka, styly
src/game/      Game.ts – jediné místo, kde se vše propojuje
```

Pravidla:

- `Joint` v `entities/joint.ts` otáčí kosti v osách těla (pták i lidé). U kormorána jsou pózy `fold` a `dry` z Blenderu, mávání a krk dělá kód.
- `sim/` nesmí importovat `three` ani sahat na DOM.
- `terrainHeight(x, z)` je jediný zdroj pravdy o tvaru světa. Čte ho fyzika, mesh i shader moře. Skládá se z krajiny (`naturalHeight` v `sim/land.ts`) a zářezů a náspů silnice (`grade` v `sim/roads.ts`).
- Cesty jsou čáry v `sim/roads.ts`. Kreslí je shader terénu z `render/roadMap.ts`, stavba světa se jim vyhýbá přes `roadDist()`.
- Příboj je v `SURF_GLSL` (`render/ocean.ts`) a řídí se vzdáleností od břehu z `shoreField()` v `terrainMesh.ts`.
- Lidé: `ctx.people.add(kdo, póza, …)`, pózy a chůze jsou úhly kloubů v `entities/people.ts`. Zaparkované auto: `ctx.park()`.
- Lodě: tvary v `entities/boatModels.ts`, pohyb a barvy v `entities/boats.ts`.
- Nadílka (easter egg): pád a zaměření v `sim/droppings.ts`, reakce člověka v `entities/reaction.ts`, kaňky v `render/splats.ts`, pohlednice v rohu v `render/peek.ts`, hlášky v `ui/phrases.ts`. Zůstává tajná: v návodu ani v uvítacích nápovědách ji neprozrazuj přímo.
- Svět se staví po etapách v `Game.create()`, mezi nimi se překreslí ukazatel. Úvodní obrazovka je přímo v `index.html` (i se styly), aby byla vidět před stažením hry; nadpis v ní musí sedět s `.title` v `style.css`. Přidáš-li etapu, doplň i `STAGES` v `main.ts`.
- Šum do shaderů ber z textury (`render/textures.ts`). Hash přes `fract()` se na mobilech liší a dělá ostré čáry.
- `WAVES` v `sim/waves.ts` sdílí shader i lodě. Měň jen tam.
- Ladění letu patří do `TUNING` v `sim/bird.ts`.
- Všechny světové materiály vytváří `worldMaterial()`. Jinak objekt nedostane opar a za soumraku bude svítit.
- Barva oblohy, odrazu a oparu pochází ze `skyBase()` v `render/atmosphere.ts`.
- Kdo postaví něco pevného, zaregistruje to v `ctx.colliders`: `box` pro budovy, `pole` pro tenké věci, `perch` pro místo k přistání. Na pohyblivém místě (loď) měň souřadnice a `heading` téhož objektu, pták jede s ním.
- Dvojklik řeší jediná metoda `Bird.act()`. Když změníš ovládání, uprav i návod v deníku (`HOW` v `ui/hud.ts`).
- Svět je deterministický: ve stavbě světa `rng(seed)`, nikdy `Math.random()`.

## Souřadnice

Metry. Kormorán je schválně větší než ve skutečnosti (`SCALE` v `entities/cormorant.ts`), ale menší než lidé a dveře; když ho měníš, uprav stejným poměrem i vzdálenost kamery. +x východ, +z jih (moře), hladina y = 0. `yaw` jako v Three.js: dopředu = (-sin, 0, -cos), kladný doleva. `bank` kladný doprava. Mapa je zhruba 2 × 2 km kolem počátku.

## Výkon

- Cíl: 60 FPS na novějších telefonech, stabilních 30 na slabších. `Quality` snižuje rozlišení a nakonec vypne stíny.
- Rozpočet na snímek včetně stínů: do 1,4 mil. trojúhelníků a 320 draw calls. Hlídej výpis `npm run shots`.
- Skály a terén mají dvě úrovně detailu (`scatterLod`, `lods` v `terrainMesh.ts`), blízká se kreslí jen do pár desítek až stovek metrů.
- Opakované věci přes `ctx.scatter()` (instance po buňkách), drobnosti s `maxDist`.
- Žádné alokace v horkých smyčkách, pokud to jde. Žádný post-processing bez měření na telefonu.

## Styl

- UI česky, názvy míst španělsky. Texty krátké a klidné.
- Komentáře česky a jen tam, kde vysvětlují proč.
- UI minimální: nic, co by zakrývalo výhled.

## Kam dál

Viz `docs/roadmap.md`. Aktualizuj ho, když něco dokončíš.
