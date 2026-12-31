# Roadmapa

## Hotovo (0.1)

- Let se setrvačností, náklonem, vyhýbáním terénu a měkkými hranicemi mapy
- Dotyk jedním prstem, myš, klávesnice; kamera na výšku i na šířku
- Celé pobřeží: marina, pláž, městečko, zátoka, maják, borový háj, ostrov, laguna
- Shader moře, čtyři denní doby, stíny, vítr, houpání lodí
- Přistávání a sušení křídel, plavání, potápění, šest druhů ryb
- Syntetizovaný zvuk, cestovní deník, pohlednice, spořič obrazovky

## Hotovo (0.2)

- Dvojklik přistává: na zemi, na hladině i na lodích včetně jedoucích plachetnic; výš nad mořem loví
- Kroužek ukazuje místo, na které pták míří; návod k ovládání v deníku
- Skály, útesy, balvany, keře a stromy bez hranatých tvarů, dvě úrovně detailu

## Hotovo (0.3)

- Kormorán z Blenderu: kostra, jednotlivá pera, textury, složená a sušící se křídla, plovací nohy
- Stejný model zblízka i pro kolonii na skalách

## Hotovo (0.4)

- Vlnky dobíhají na pláže, lámou se a voda vybíhá po písku; u skal se převaluje pěna
- Lidé z Blenderu: méně, zato oblečení, v přirozených postojích, někteří se procházejí
- Kormorán zmenšený vůči světu, na obrazovce stejně velký
- Pobřežní silnice, dlážděné uličky, náměstí, polní cesta, zaparkovaná a pár jedoucích aut
- Mraky z předpočítaného šumu (ostrý přechod na mobilu)

## Hotovo (0.5)

- Nadílka: klepnutí dvěma prsty (pravé tlačítko, P) a kdo je dole, zahrozí pěstí v malé pohlednici. Hra to neprozradí hned, jen napoví
- Úvodní obrazovka s ukazatelem načítání
- Hezčí lodě: oblé trupy, kokpity, zábradlí, každá ve vlastních barvách
- Pobřežní silnice bez smyček, se zářezy a náspy
- Když je na lov mělko nebo vysoko, kormorán řekne proč

## Další kroky

Po Novém roce sundat přání „PF 2027“ (`.pf` v `index.html`, `ui/hud.ts` a `style.css`).

1. **Ladění na skutečném telefonu** – citlivost, rychlost, vzdálenost kamery, FPS. Bez toho nemá smysl přidávat obsah.
2. Volba obráceného svislého ovládání (`Gestures.invertY` už existuje, chybí přepínač)
3. Voda zblízka: brázda za ptákem, kruhy na hladině
4. Podmořský svět: posidonie, skály, světelné paprsky
5. Život: další ptáci, delfíni u ostrova
6. Počasí: vítr, bezvětří, letní déšť
7. Rovná hrana stínů kopců při nízkém slunci (okraj stínové mapy)
8. Offline režim (service worker) a PNG ikony pro iOS
9. Další destinace

## Záměrně ne

Energie, hlad, životy, časové limity, denní úkoly, přihlašování.
