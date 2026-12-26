# Duel

Rodinný kvíz pre dva tímy podľa televíznej súťaže. Hrá sa pri jednej obrazovke alebo online, každý zo svojho zariadenia. Funguje v prehliadači a dá sa nainštalovať ako aplikácia.

## Pravidlá

Vychádzajú zo [štatútu súťaže Duel](https://www.stvr.org/media/a542/file/item/sk/0002/statut_televiznej_sutaze_duel.bCJ3.pdf). V tíme je 1 až 4 hráči, tímy sa striedajú v ťahoch a v tíme odpovedajú všetci spolu. Keď hrá tím online z viacerých zariadení, o kategórii, stávke aj odpovedi hlasuje: každý svoju voľbu označí a potvrdí, a odošle sa, až keď sa zhodnú všetci pripojení. Kto začne, určí žreb.

1. **kolo:** každý tím má 60 sekúnd na 10 otázok. Správna je za 30 bodov, všetkých desať pridá 100.
2. **kolo:** tím si vyberie kategóriu a stávku 20 až 100. Získa ju, alebo o ňu príde. Po chybe môže za rovnakú stávku riskovať súper.
3. **kolo:** kategóriu vyberá súper, stávka je 20 až 350 a súper už odpovedať nemôže.

Tím, v ktorom je hráč označený ako dyslektik, má v 1. kole 75 sekúnd.

Skóre môže ísť do mínusu. Pri rovnosti rozhodne počet správnych odpovedí.

Oproti televízii má každá otázka štyri možnosti a na odpoveď je 20 sekúnd, lebo otázku nikto nečíta nahlas. Zápas „Ako v televízii“ má 50 otázok, „Kratší“ 36. Body a časy sú v `src/lib/engine.ts` (konštanta `RULES`).

Klávesy: `1` až `4` odpoveď, `0` neviem, `medzerník` ďalej.

## Online hra

Jeden hráč hru vytvorí a ostatní sa pripoja kódom, odkazom alebo QR kódom. Hostiteľ drží celý zápas, preto musí mať hru stále otvorenú. V hre je chat pre všetkých alebo len pre svoj tím a píše aj to, kto sa odpojil a kto sa vrátil. Z jedného zariadenia môže hrať aj viac ľudí a hostiteľom môže byť aj notebook pri televízore, na ktorom nehrá nikto.

Vlastný server netreba. Správy idú naraz cez dve verejné MQTT služby (EMQX a HiveMQ, zoznam je v `src/lib/room.ts`) a sú šifrované kľúčom odvodeným z kódu hry. Služby sú bezplatné a bez záruky dostupnosti.

Na vyskúšanie v domácej Wi-Fi otvor hru na počítači cez jeho sieťovú adresu, nie cez `localhost`, aby odkaz a QR kód fungovali aj na mobiloch.

## Spustenie

Treba Node.js 22.18 alebo novší.

```sh
npm install
npm run dev      # vývoj
npm test         # testy pravidiel, šifrovania a otázok
npm run check    # kontrola typov
npm run build    # hotová stránka v dist/
```

## Otázky

- `src/data/questions.json`: vlastné slovenské otázky
- `src/data/opentdb.json`: výber z [Open Trivia Database](https://opentdb.com), preložený do slovenčiny a miestami upravený. Tento súbor je pod licenciou [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Polia: `q` otázka, `a` správna odpoveď, `wrong` tri nesprávne, `cat` téma, `level` obtiažnosť 1 až 3, `id` jedinečné označenie.

Ďalšie otázky pridávaj priamo v hre cez „Vlastné otázky“, do existujúcej kategórie alebo do novej. Keď sa názov podobá kategórii, ktorá už existuje, hra sa opýta, či otázka patrí tam (iné slová pre kategórie sú v `src/lib/categories.ts`). Nová kategória sa na tabuli objaví od troch otázok a kategórie od hráčov zaberú najviac polovicu tabule. Otázky ostávajú v danom zariadení, v online hre sa použijú tie, ktoré má hostiteľ.

## GitHub Pages

Po odoslaní do vetvy `main` stránku zostaví a nasadí `.github/workflows/deploy.yml`. V nastaveniach repozitára treba raz zvoliť **Settings > Pages > Source: GitHub Actions**. Stránka je verejná pre každého, kto pozná adresu.
