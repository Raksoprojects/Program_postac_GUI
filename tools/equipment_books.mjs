// Dodaje do public/data/weapons.json bron i pancerze z dodatkow, ktorych brak
// w katalogu Generatora BN: Podrecznik Gracza: Krasnoludy (s. 93-95: bron
// inzynieryjna, materialy wybuchowe, zbroje gromrilowe, kolczy fartuch, helm
// gorniczy), Podrecznik Gracza: Wysokie Elfy (s. 33-34: elfia bron, pancerze
// ithilmarowe i smocze, skora Bialego Lwa) oraz podrecznik podstawowy (bomby,
// pancerze uproszczone, Zalety przedmiotow). Nazwy Cech z przekladu podrecznika
// krasnoludow zamienione na nazwy z podstawki (Impet = Druzgocząca, Raniąca =
// Przebijająca, Przebijająca = Przekłuwająca, Tłukąca = Ogłuszająca,
// Trwała = Wytrzymały, Doskonała = Wyśmienity, Elastyczna = Giętki...).
// Uruchom po tools/weapons_core.mjs:  node tools/equipment_books.mjs
import fs from "node:fs";

const P = new URL("../public/data/weapons.json", import.meta.url);
const raw = fs.readFileSync(P, "utf8");
const w = JSON.parse(raw);

const PGK = { source: "Podręcznik Gracza: Krasnoludy" };
const PGE = { source: "Podręcznik Gracza: Wysokie Elfy" };
const CORE = { source: "Podręcznik podstawowy" };

const melee = (group, hands, damage, reach, qualities, flaws, enc, availability, price, extra = {}) => ({
  group, hands, damage, sb: true, reach, twoHanded: hands === "dwuręczna", qualities, flaws, enc, availability, price, ...extra
});
const ranged = (group, hands, damage, sb, range, qualities, flaws, enc, availability, price, extra = {}) => ({
  group, hands, damage, sb, range, twoHanded: hands === "dwuręczna", qualities, flaws, enc, availability, price, ...extra
});
const armour = (type, locations, ap, qualities, enc, price, availability, extra = {}) => ({
  type, locations, ap, qualities, enc, price, availability, ...extra
});

const FIRE = "Poza Obrażeniami nakłada na trafione cele Stan Podpalenie.";

const MELEE = {
  "Świder parowy": melee("Inżynieryjna", "dwuręczna", 6, "Średnia", ["Druzgocząca", "Nadziewająca"], [], "3", "Bardzo rzadka", "12 ZK", { ...PGK, page: 93 }),
  "Topór zębaty": melee("Inżynieryjna", "jednoręczna", 4, "Średnia", ["Rąbiąca", "Przekłuwająca", "Łamacz mieczy"], [], "1", "Egzotyczna", "15 ZK", { ...PGK, page: 93 }),
  "Rękawica parowa": melee("Inżynieryjna", "jednoręczna", 7, "Kontaktowa", ["Ogłuszająca", "Tarcza 1"], [], "1", "Egzotyczna", "40 ZK", { ...PGK, page: 93, shield: 1 }),
  // Elfie wersje broni z podstawki: profile z podstawki + Wytrzymały 1, Wyśmienity 1.
  "Elfi miecz": melee("Podstawowa", "jednoręczna", 4, "Średnia", ["Wytrzymały 1", "Wyśmienity 1"], [], "1", "Powszechna", "4 ZK", { ...PGE, page: 33 }),
  "Elfi sztylet": melee("Podstawowa", "jednoręczna", 2, "Bardzo krótka", ["Wytrzymały 1", "Wyśmienity 1"], [], "0", "Powszechna", "3 ZK 4 s", { ...PGE, page: 33 }),
  "Elfia tarcza": melee("Podstawowa", "druga ręka", 2, "Bardzo krótka", ["Tarcza 2", "Parująca", "Wytrzymały 1", "Wyśmienity 1"], ["Tępa"], "1", "Powszechna", "8 ZK", { ...PGE, page: 33, shield: 2 }),
  "Elfia kopia": melee("Kawaleryjska", "jednoręczna", 6, "Bardzo długa", ["Druzgocząca", "Nadziewająca", "Wytrzymały 1", "Wyśmienity 1"], [], "3", "Rzadka", "4 ZK", { ...PGE, page: 33, note: "Liczy się jako Broń Improwizowana w Turze bez Szarży." }),
  "Elfia halabarda": melee("Drzewcowa", "dwuręczna", 4, "Długa", ["Nadziewająca", "Parująca", "Rąbiąca", "Wytrzymały 1", "Wyśmienity 1"], [], "3", "Powszechna", "8 ZK", { ...PGE, page: 33 }),
  "Elfia włócznia": melee("Drzewcowa", "dwuręczna", 4, "Bardzo długa", ["Nadziewająca", "Wytrzymały 1", "Wyśmienity 1"], [], "2", "Powszechna", "3 ZK", { ...PGE, page: 33 }),
  "Elfi wielki topór": melee("Dwuręczna", "dwuręczna", 6, "Długa", ["Druzgocząca", "Rąbiąca", "Wytrzymały 1", "Wyśmienity 1"], ["Ciężka"], "3", "Ograniczona", "16 ZK", { ...PGE, page: 33 })
};

const RANGED = {
  "Smoczy miotacz": ranged("Inżynieryjna", "dwuręczna", 12, false, "30", ["Prochowa", "Przebijająca", "Przekłuwająca"], ["Niebezpieczna", "Przeładowanie 4"], "3", "Bardzo rzadka", "20 ZK", { ...PGK, page: 94, note: FIRE }),
  "Torpeda trollobójcza": ranged("Inżynieryjna", "dwuręczna", 14, false, "40", ["Prochowa", "Druzgocząca"], ["Niebezpieczna", "Przeładowanie 6"], "1", "Egzotyczna", "5 ZK", { ...PGK, page: 94, note: `Amunicja do Smoczego miotacza (jedna torpeda). ${FIRE}` }),
  "Pistolet smoczego ognia": ranged("Inżynieryjna", "jednoręczna", 11, false, "20", ["Prochowa", "Przebijająca", "Przekłuwająca", "Pistolet"], ["Niebezpieczna", "Przeładowanie 4"], "1", "Egzotyczna", "25 ZK", { ...PGK, page: 94, note: FIRE }),
  "Powtarzalna krasnoludzka hakownica": ranged("Inżynieryjna", "dwuręczna", 10, false, "50", ["Prochowa", "Przebijająca", "Nadziewająca", "Przekłuwająca", "Wielostrzał 3"], ["Niebezpieczna", "Przeładowanie 4"], "3", "Egzotyczna", "10 ZK", { ...PGK, page: 94 }),
  "Grabiarka urazów": ranged("Inżynieryjna", "dwuręczna", 10, false, "30", ["Prochowa", "Odłamkowa 1", "Przebijająca", "Nadziewająca", "Przekłuwająca", "Salwa 2"], ["Niebezpieczna", "Przeładowanie 3"], "2", "Egzotyczna", "15 ZK", { ...PGK, page: 94 }),
  "Ładunek wybuchowy": ranged("Materiały Wybuchowe", "jednoręczna", 12, false, "BS", ["Odłamkowa 2", "Druzgocząca", "Przekłuwająca"], ["Niebezpieczna"], "0", "Rzadka", "2 ZK", { ...PGK, page: 94, note: FIRE }),
  "Bomba żarowa": ranged("Materiały Wybuchowe", "jednoręczna", 10, false, "BS×2", ["Odłamkowa 5", "Druzgocząca", "Przekłuwająca"], ["Niebezpieczna"], "0", "Egzotyczna", "3 ZK", { ...PGK, page: 94 }),
  "Bomba": ranged("Materiały Wybuchowe", "jednoręczna", 12, false, "BS", ["Druzgocząca", "Odłamkowa 5"], ["Niebezpieczna"], "0", "Rzadka", "3 ZK", { ...CORE, page: 295 }),
  "Ładunek zapalający": ranged("Materiały Wybuchowe", "jednoręczna", 0, false, "BS", ["Odłamkowa 4"], ["Niebezpieczna"], "0", "Ograniczona", "1 ZK", { ...CORE, page: 295, note: "Objęty działaniem cel otrzymuje 1+PS Stanów Podpalenie (Obrażenia specjalne)." })
};

const GROMRIL = "Gromril: ataki w chronione miejsca nie zadają Ran Krytycznych z rzutu na Trafienie Krytyczne (wciąż przy spadku do 0 Żywotności). Krasnoludy go nie sprzedają — cena to minimum materiałowe.";
const ITHIL = "Pancerz ithilmarowy zachowuje się jak płytowy (–10 do Skradania przy noszeniu).";
const DRAGON = "Pancerz smoczy zachowuje się jak płytowy (–10 do Skradania przy noszeniu).";
const plate = ["Nieprzebijalny", "Wrażliwe punkty"];

const ARMOUR = {
  "Gromrilowy napierśnik": armour("Gromril", ["korpus"], 3, ["Wytrzymały 4", "Wyśmienity 1", ...plate], "3", "1280 ZK", "nd.", { ...PGK, page: 95, note: GROMRIL }),
  "Gromrilowy hełm otwarty": armour("Gromril", ["głowa"], 3, ["Wytrzymały 4", "Wyśmienity 1", "Częściowy"], "1", "256 ZK", "nd.", { ...PGK, page: 95, penalty: "-10 do Percepcji", note: GROMRIL }),
  "Gromrilowe naramienniki": armour("Gromril", ["ramiona"], 3, ["Wytrzymały 4", "Wyśmienity 1", ...plate], "3", "1024 ZK", "nd.", { ...PGK, page: 95, note: GROMRIL }),
  "Gromrilowe nagolenniki": armour("Gromril", ["nogi"], 3, ["Wytrzymały 4", "Wyśmienity 1", ...plate], "3", "1280 ZK", "nd.", { ...PGK, page: 95, penalty: "-10 do Skradania", note: GROMRIL }),
  "Gromrilowy hełm": armour("Gromril", ["głowa"], 3, ["Wytrzymały 4", "Wyśmienity 1", ...plate], "2", "384 ZK", "nd.", { ...PGK, page: 95, penalty: "-20 do Percepcji", note: GROMRIL }),
  "Kolczy fartuch": armour("Kolczuga", ["nogi"], 2, ["Giętki", "Częściowy"], "2", "1 ZK", "Rzadka", { ...PGK, page: 95 }),
  "Hełm górniczy (otwarty)": armour("Płytowy", ["głowa"], 2, ["Częściowy"], "1", "2 ZK", "Powszechna", { ...PGK, page: 95, penalty: "-10 do Percepcji", note: "Gniazda na świece albo kierunkową latarnię sztormową." }),
  "Ithilmarowy napierśnik": armour("Ithilmar", ["korpus"], 2, ["Wytrzymały 2", "Wyśmienity 2", ...plate], "1", "1280 ZK", "Rzadka", { ...PGE, page: 34, note: ITHIL }),
  "Ithilmarowy hełm otwarty": armour("Ithilmar", ["głowa"], 2, ["Wytrzymały 2", "Wyśmienity 2", "Częściowy"], "0", "256 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-10 do Percepcji", note: ITHIL }),
  "Ithilmarowe naramienniki": armour("Ithilmar", ["ramiona"], 2, ["Wytrzymały 2", "Wyśmienity 2", ...plate], "1", "1024 ZK", "Rzadka", { ...PGE, page: 34, note: ITHIL }),
  "Ithilmarowe nagolenniki": armour("Ithilmar", ["nogi"], 2, ["Wytrzymały 2", "Wyśmienity 2", ...plate], "1", "1280 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-10 do Skradania", note: ITHIL }),
  "Ithilmarowy hełm": armour("Ithilmar", ["głowa"], 2, ["Wytrzymały 2", "Wyśmienity 2", ...plate], "0", "384 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-20 do Percepcji", note: ITHIL }),
  "Hełm ithiltaenowy": armour("Ithilmar", ["głowa"], 2, ["Wytrzymały 2", "Wyśmienity 4", ...plate], "0", "1536 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-20 do Percepcji", note: `${ITHIL} PP nieczytelne w tabeli podręcznika — przyjęto 2 jak pozostałe hełmy ithilmarowe.` }),
  "Smoczy napierśnik": armour("Smoczy", ["korpus"], 2, ["Wytrzymały 3", "Wyśmienity 2", ...plate], "3", "10240 ZK", "Rzadka", { ...PGE, page: 34, note: DRAGON }),
  "Smoczy hełm otwarty": armour("Smoczy", ["głowa"], 2, ["Wytrzymały 3", "Wyśmienity 2", "Częściowy"], "1", "2048 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-10 do Percepcji", note: DRAGON }),
  "Smocze naramienniki": armour("Smoczy", ["ramiona"], 2, ["Wytrzymały 3", "Wyśmienity 2", ...plate], "3", "8192 ZK", "Rzadka", { ...PGE, page: 34, note: DRAGON }),
  "Smocze nagolenniki": armour("Smoczy", ["nogi"], 2, ["Wytrzymały 3", "Wyśmienity 2", ...plate], "3", "10240 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-10 do Skradania", note: DRAGON }),
  "Smoczy hełm": armour("Smoczy", ["głowa"], 2, ["Wytrzymały 3", "Wyśmienity 2", ...plate], "2", "3072 ZK", "Rzadka", { ...PGE, page: 34, penalty: "-20 do Percepcji", note: DRAGON }),
  "Skóra Białego Lwa": armour("Skóra", ["korpus"], 2, ["Wyśmienity 2", "Częściowy"], "2", "20 ZK", "Egzotyczna", { ...PGE, page: 34, note: "Peleryna ze skóry Białego Lwa z Chrace." }),
  // Zasada opcjonalna "Szybki pancerz" (podrecznik podstawowy, s. 301).
  "Lekki pancerz (uproszczony)": armour("Uproszczony", ["głowa", "ramiona", "korpus", "nogi"], 1, ["Giętki"], "1", "2 ZK", "Powszechna", { ...CORE, page: 301, note: "Zasada opcjonalna Szybki pancerz." }),
  "Średni pancerz (uproszczony)": armour("Uproszczony", ["głowa", "ramiona", "korpus", "nogi"], 2, ["Giętki"], "5", "5 ZK", "Ograniczona", { ...CORE, page: 301, penalty: "-10 do Percepcji, -10 do Skradania", note: "Zasada opcjonalna Szybki pancerz." }),
  "Ciężki pancerz (uproszczony)": armour("Uproszczony", ["głowa", "ramiona", "korpus", "nogi"], 3, [...plate], "6", "30 ZK", "Rzadka", { ...CORE, page: 301, penalty: "-20 do Percepcji, -20 do Skradania", note: "Zasada opcjonalna Szybki pancerz." })
};

// Zalety/Wady bez opisu w katalogu.
const QUALITIES = {
  "Wytrzymały": "Przyjmuje dodatkowo tyle Punktów Uszkodzeń, ile wynosi poziom Zalety, zanim wystąpią efekty negatywne; rzut obronny 9+ (k10) przeciw natychmiastowemu złamaniu, łatwiejszy o 1 za każdy kolejny poziom. [PG 292]",
  "Wyśmienity": "Przedmiot skrupulatnie wykonany i cieszący oko — oznaka pozycji społecznej; można wybierać wielokrotnie. [PG 292]",
  "Poręczny": "Łatwy do przenoszenia — Obciążenie mniejsze o 1. [PG 292]",
  "Praktyczny": "Nieudany Test z użyciem przedmiotu otrzymuje +1 PS; kary za noszenie pancerza o jeden poziom niższe. [PG 292]",
  "Brzydki": "Postrzegany negatywnie — powiązane Testy Ogłady mogą mieć karę do -10. [PG 292]",
  "Salwa": "Można strzelić tyle razy, ile wynosi Wartość, przed przeładowaniem; kolejne pociski w serii mają narastającą karę -10. Przeładowanie podnosi Salwę o 1 za każde (Wartość Przeładowania) PS. [PG: Krasnoludy 92]",
  "Obsługiwana": "Pełna sprawność wymaga tylu wyszkolonych Bohaterów, ile wynosi Wartość; przy niepełnej obsłudze podwojone Przeładowanie, przy braku 2+ osób Wada Nieprecyzyjna, 3+ Niebezpieczna. [PG: Krasnoludy 92]"
};

let n = 0;
const add = (rec, items) => {
  for (const [name, def] of Object.entries(items)) {
    if (rec[name]) continue;
    rec[name] = def;
    n++;
  }
};
add(w.melee, MELEE);
add(w.ranged, RANGED);
add(w.armour, ARMOUR);
add(w.qualities, QUALITIES);
const eol = raw.includes("\r\n") ? "\r\n" : "\n";
fs.writeFileSync(P, JSON.stringify(w, null, 2).replace(/\n/g, eol) + (raw.endsWith("\n") ? eol : ""));
console.log("dodano:", n);
