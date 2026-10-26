// Uzupelnia public/data/weapons.json (kopia z Generatora BN) danymi z tabel
// podrecznika podstawowego (s. 295-301): ceny broni, Obciazenie/cena/dostepnosc
// pancerzy, poprawki Obrazen. Uruchom po ponownym skopiowaniu weapons.json:
//   node tools/weapons_core.mjs
import fs from "node:fs";

const P = new URL("../public/data/weapons.json", import.meta.url);
const raw = fs.readFileSync(P, "utf8");
const w = JSON.parse(raw);

// Bron Reczna (1 ZK, Obc. 1) - warianty z katalogu.
const HAND = ["Bułat", "Buzdygan", "Miecz", "Młot jednoręczny", "Nadziak jednoręczny", "Pałka", "Topór"];
const PRICE = {
  melee: {
    ...Object.fromEntries(HAND.map((n) => [n, "1 ZK"])),
    "Broń improwizowana": "darmo", "Sztylet": "16 s", "Nóż": "8 s", "Puklerz": "18 s 2 p", "Tarcza": "2 ZK",
    "Tarcza duża": "3 ZK", "Młot kawaleryjski": "3 ZK", "Kopia": "1 ZK", "Floret": "5 ZK", "Rapier": "5 ZK",
    "Pięści i kopniaki": "darmo", "Kastet": "2 s 6 p", "Cep bojowy": "10 s", "Korbacz": "2 ZK", "Kiścień": "3 ZK",
    "Lewak": "1 ZK", "Łamacz mieczy": "1 ZK 2 s 6 p", "Halabarda": "2 ZK", "Włócznia": "15 s", "Pika": "18 s",
    "Kostur": "3 s", "Półtorak": "8 ZK", "Wielki topór": "4 ZK", "Nadziak": "9 s", "Młot bojowy": "3 ZK",
    "Miecz dwuręczny": "10 ZK"
  },
  ranged: {
    "Garłacz": "2 ZK", "Muszkiet hochlandzki": "100 ZK", "Rusznica": "4 ZK", "Pistolet": "8 ZK", "Łuk elfi": "10 ZK",
    "Łuk długi": "5 ZK", "Łuk": "4 ZK", "Krótki łuk": "3 ZK", "Kusza pistoletowa": "6 ZK", "Ciężka kusza": "7 ZK",
    "Kusza": "5 ZK", "Rusznica samopowtarzalna": "10 ZK", "Pistolet samopowtarzalny": "15 ZK", "Arkan": "6 s",
    "Bicz": "5 s", "Proca": "1 s", "Proca drzewcowa": "4 s", "Bolas": "10 s", "Strzałka": "2 s", "Oszczep": "10 s 6 p",
    "Kamień": "darmo", "Topór do rzucania": "1 ZK", "Nóż do rzucania": "18 s"
  }
};
// Obrazenia wg tabel podstawki (generator mial zanizone).
const DAMAGE = {
  ranged: { "Kusza": [9, false], "Kusza pistoletowa": [7, false], "Bolas": [0, true] },
  melee: { "Korbacz": [5, true], "Kiścień": [6, true] }
};
// Pancerze: [Obciazenie, cena, dostepnosc].
const ARMOUR = {
  "Skórzana kurta": ["1", "12 s", "Powszechna"],
  "Skórzany kaftan": ["1", "10 s", "Powszechna"],
  "Skórzane nogawice": ["1", "14 s", "Powszechna"],
  "Skórzany hełm": ["0", "8 s", "Powszechna"],
  "Kolet": ["2", "18 s", "Ograniczona"],
  "Nogawice kolcze": ["3", "2 ZK", "Ograniczona"],
  "Kolczuga": ["3", "3 ZK", "Powszechna"],
  "Czepiec kolczy": ["2", "1 ZK", "Ograniczona"],
  "Kaftan kolczy": ["2", "2 ZK", "Ograniczona"],
  "Napierśnik": ["3", "10 ZK", "Ograniczona"],
  "Hełm otwarty": ["1", "2 ZK", "Powszechna"],
  "Naramienniki": ["3", "8 ZK", "Rzadka"],
  "Nagolenniki płytowe": ["3", "10 ZK", "Rzadka"],
  "Hełm": ["2", "3 ZK", "Rzadka"]
};
// Zalety "albo": zalezne od strony broni, ktora sie uderza (obuch albo szpikulec).
const ALT_QUALITIES = {
  "Młot bojowy": [["Ogłuszający", "Przebijający"], "Ogłuszający albo Przebijający"],
  "Krasnoludzki wielki młot": [["Przebijająca", "Ogłuszająca"], "Ogłuszająca albo Przebijająca"]
};
// Bledna notka generatora: bez Specjalizacji nie mozna wykonywac Testu Broni Zasiegowej (s. 297).
const WRONG_NOTE = /\s*Bez Specjalizacji możesz testować Umiejętności Strzeleckie, ale bez Zalet broni \(Wady działają\)\./;

let n = 0;
for (const kind of ["melee", "ranged"]) {
  for (const [name, price] of Object.entries(PRICE[kind])) {
    if (!w[kind][name]) throw new Error(`brak broni: ${name}`);
    w[kind][name].price = price;
    n++;
  }
  for (const [name, [dmg, sb]] of Object.entries(DAMAGE[kind])) {
    w[kind][name].damage = dmg;
    w[kind][name].sb = sb;
    n++;
  }
}
for (const [name, [pair, alt]] of Object.entries(ALT_QUALITIES)) {
  const def = w.melee[name];
  if (!def) throw new Error(`brak broni: ${name}`);
  if (def.qualities.includes(alt)) continue;
  const rest = def.qualities.filter((q) => !pair.includes(q));
  def.qualities = [alt, ...rest];
  n++;
}
for (const def of Object.values(w.ranged)) {
  if (def.note && WRONG_NOTE.test(def.note)) {
    def.note = def.note.replace(WRONG_NOTE, "").trim() || undefined;
    if (!def.note) delete def.note;
    n++;
  }
}
for (const [name, [enc, price, availability]] of Object.entries(ARMOUR)) {
  if (!w.armour[name]) throw new Error(`brak pancerza: ${name}`);
  Object.assign(w.armour[name], { enc, price, availability });
  n++;
}
const eol = raw.includes("\r\n") ? "\r\n" : "\n";
fs.writeFileSync(P, JSON.stringify(w, null, 2).replace(/\n/g, eol) + (raw.endsWith("\n") ? eol : ""));
console.log("zmian:", n);
