// Dodaje do public/data/weapons.json bron i pancerze z fanowskiego dodatku
// "Nacje Ludzkosci" (s. 52-55) jako tresc opcjonalna (optional: "nacje").
// Dane i oficjalne nazwy Cech pochodza z Kompendium zasad
// (data/entries/nacje-wyposazenie.json). Skrypt mozna uruchamiac wielokrotnie.
//   node tools/equipment_nacje.mjs [sciezka/do/Kompedium_zasad_WFRP]
// Uruchom po tools/weapons_core.mjs i tools/equipment_books.mjs.
//
// Pominiete: amunicja (katalog nie ma takiego dzialu) i przystawki do broni.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kompendium = path.resolve(process.argv[2] ?? path.join(root, "../Kompedium_zasad_WFRP"));
const file = path.join(root, "public/data/weapons.json");

const w = JSON.parse(fs.readFileSync(file, "utf8"));
const entries = JSON.parse(fs.readFileSync(path.join(kompendium, "data/entries/nacje-wyposazenie.json"), "utf8"));

const REACH = {
  Osobisty: "Kontaktowa",
  "Bardzo krótki": "B. krótka",
  Krótki: "Krótka",
  Średni: "Średnia",
  Długi: "Długa",
  "Bardzo długi": "B. długa"
};
const FLAWS = /^(Tępa|Ciężka|Powolna|Niebezpieczna|Przeładowanie \d+)$/;
const MISFIRE = "Pech parzysty (00, 88…): wybuch – pełne Obr. w ciebie, broń zniszczona.";
const NOTES = {
  "bron-nacje-granatnik": "Obrażenia z amunicji: Nabój granatnikowy (3 ZK) +10, Odłamkowa 3, Druzgocząca.",
  "bron-nacje-rewolwer": "Naboje rewolwerowe (6 sztuk, 10 s): +2 Obrażenia, Nadziewająca, Przekłuwająca.",
  "bron-nacje-granaty-torinoko": "Obrażenia specjalne – zależą od efektu wybranego dla Zalety Ninjutsu.",
  "bron-nacje-wiatrowka": "Bez Zalet Prochowa i Przebijająca (Zaleta Wytłumiona).",
  "pancerz-nacje-trofea-z-czaszek": "Można nosić na dowolnej Lokacji; bez PP."
};

const QUALITIES = {
  Ukryta:
    "Broń ukryta pod ubraniem: zwykła Percepcja jej nie wykryje, potrzebne jest dokładne przeszukanie. Użyta na zaskoczonym celu zyskuje tymczasowo Zalety Przebijająca i Druzgocząca. [Nacje Ludzkości 53]",
  Miażdżąca:
    "Trafienie Krytyczne oprócz zranienia celu uszkadza trafiony element pancerza albo tarczę o 2 punkty. Przy Trafieniach Krytycznych ignorujesz Zaletę pancerza Nieprzebijalny. [Nacje Ludzkości 53]",
  Hakowata:
    "Po udanym ataku w zwarciu możesz zamiast Obrażeń ściągnąć wroga: Test Przeciwstawny Siły, sukces go przewraca. Jeździec zostaje ściągnięty z wierzchowca, ale nie jest Powalony. [Nacje Ludzkości 53]",
  "Salwa (Nacje)":
    "W pełni załadowana broń wystrzeliwuje kilka pocisków w jednej Akcji (do wartości Wielostrzału): jeden wspólny Test US, Obrażenia rosną za każdy dodatkowy pocisk, ale Trafienie Krytyczne daje tylko jedną Ranę Krytyczną. Krytyczna Porażka: dwa rzuty w tabeli, liczy się wyższy. [Nacje Ludzkości 53]",
  Ninjutsu:
    "Jeden efekt wybrany na stałe dla całej partii bomb. Odwrócenie uwagi: wszyscy w promieniu 50 jardów słyszą wybuch i idą go sprawdzić. Dym: każdy w promieniu granatu jest Zaskoczony i dostaje 1+PS Oślepień. Ogłuszenie: Test Odporności (+0) albo 1+PS Oszołomień. Trucizna: Test Odporności (+0) albo 1+PS Zatruć. [Nacje Ludzkości 53]",
  Wytłumiona:
    "Strzał nie alarmuje od razu wrogów; broń traci Zalety Prochowa i Przebijająca. [Nacje Ludzkości 54]",
  Zapalająca: "Źródło nie podaje opisu tej Zalety – rozstrzyga MG. [Nacje Ludzkości 53]",
  Zepsuty:
    "Zrasta się z ciałem i nie da się go zdjąć; k10+8 Punktów Zepsucia za każdy założony element. Kto sprzeciwia się Mrocznym Bogom, traci 1 Żyw za każdy Punkt Zepsucia. Kto przyjmie ich wolę i nosi komplet, może nie potrzebować jedzenia, snu ani picia, jest odporny na Zmęczenie, a zbroja odzyskuje 1 PP dziennie. [Nacje Ludzkości 54]",
  "Odporny na Pociski":
    "Ataki bronią zasięgową w ten element mają Obrażenia mniejsze o 2 i tracą Zaletę Przebijająca, także broń prochowa i inżynieryjna. [Nacje Ludzkości 55]",
  Kolczasty:
    "Trafienie w zwarciu bronią o długości Krótkiej lub mniejszej: atakujący otrzymuje k10 Ran pomniejszonych o swój BWt. Działa też, gdy noszący wygra zapasy. Uszkodzenie pancerza o 1 PP lub więcej niszczy kolce. [Nacje Ludzkości 55]",
  Nieporęczny:
    "Obciążenie większe o 1; ubranie i pancerz mają Obc. 1 nawet noszone, a kary ze Zmęczenia w takiej zbroi są podwojone.",
  Strach: "Noszący ma Cechę Strach o podanej wartości. [Nacje Ludzkości 54]"
};

// Ponowne uruchomienie: najpierw usun wpisy dodane poprzednio.
for (const kind of ["melee", "ranged", "armour"]) {
  for (const [name, def] of Object.entries(w[kind])) if (def.optional === "nacje") delete w[kind][name];
}
const taken = new Set(["melee", "ranged", "armour"].flatMap((k) => Object.keys(w[k])).map((n) => n.toLowerCase()));

const dash = (s) => (!s || /^[–-]$/.test(s) ? undefined : s);
const list = (s) => (dash(s) ? s.split(",").map((q) => q.trim()) : []);
const count = { melee: 0, ranged: 0, armour: 0, skipped: 0 };

function add(kind, name, def) {
  const free = taken.has(name.toLowerCase()) ? `${name} (Nacje)` : name;
  if (taken.has(free.toLowerCase())) throw new Error(`Powtórzona nazwa: ${free}`);
  taken.add(free.toLowerCase());
  // JSON.stringify pomija pola undefined.
  w[kind][free] = def;
  count[kind]++;
}

for (const e of entries) {
  const f = e.facts;
  let name = e.title.replace(/ \(Nacje Ludzkości\)$/, "");
  const common = {
    enc: f["Obc."],
    availability: dash(f["Dostępność"]),
    price: dash(f.Cena),
    source: "Nacje Ludzkości",
    page: e.refs[0].page,
    optional: "nacje"
  };
  const qualities = list(f["Zalety i Wady"]).map((q) => (q === "Salwa" ? "Salwa (Nacje)" : q));

  if (e.kind === "pancerz") {
    const penalty = dash(f.Kara)?.replace(/^−(\d+) /, "-$1 do ");
    add("armour", name, {
      type: f.Typ,
      locations: f.Lokacja === "dowolna" ? [] : f.Lokacja.split(",").map((l) => l.trim()),
      ap: Number(dash(f.PP) ?? 0),
      qualities,
      penalty,
      note: NOTES[e.id],
      ...common
    });
    continue;
  }
  if (f.Kategoria === "Amunicja") {
    count.skipped++;
    continue;
  }

  const twoHanded = f.Kategoria.endsWith("(dwuręczna)");
  if (e.id.endsWith("-dwureczna")) name += name === "Buzdygan" ? " dwuręczny" : " (dwuręczna)";
  const melee = f.Kategoria.startsWith("Biała");
  const group = /\((.+)\)$/.exec(f["Umiejętność"])[1].replace("Materiały wybuchowe", "Materiały Wybuchowe");
  const dmg = /^(BS)?\+(\d+)$/.exec(f["Obrażenia"]);
  const powder = (group === "Prochowa" || group === "Eksperymentalna") && !qualities.includes("Wytłumiona");
  const good = qualities.filter((q) => !FLAWS.test(q));
  // Podrecznik podstawowy s. 298: kazda bron Prochowa i Eksperymentalna ma te Zalety.
  if (powder) good.unshift("Prochowa", "Przebijająca");
  const shield = /^Tarcza (\d+)$/.exec(good.find((q) => q.startsWith("Tarcza")) ?? "");
  const reach = melee ? REACH[f["Długość"]] : undefined;
  if (melee && !reach) throw new Error(`Nieznana długość: ${name}`);
  add(melee ? "melee" : "ranged", name, {
    group,
    hands: twoHanded ? "dwuręczna" : "jednoręczna",
    damage: dmg ? Number(dmg[2]) : 0,
    sb: Boolean(dmg?.[1]),
    reach,
    range: melee ? undefined : f["Zasięg"],
    twoHanded,
    qualities: good,
    flaws: qualities.filter((q) => FLAWS.test(q)),
    note: [NOTES[e.id], powder ? MISFIRE : ""].filter(Boolean).join(" ") || undefined,
    shield: shield ? Number(shield[1]) : undefined,
    ...common
  });
}

Object.assign(w.qualities, QUALITIES);
fs.writeFileSync(file, JSON.stringify(w, null, 2));
console.log(count);
