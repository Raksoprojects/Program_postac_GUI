# Struktura projektu i opis plików

Ten dokument wyjaśnia, z jakich plików i katalogów składa się aplikacja
**Karta Postaci Interaktywna (WFRP 4ed)**, do czego służy każdy element i jak
można go bezpiecznie modyfikować. Jest to mapa dla osób, które chcą rozwijać
projekt lub zmieniać dane gry.

Powiązane przewodniki (tylko w lokalnej kopii autora, poza repozytorium):
`ROZSZERZANIE_DANYCH.md` — dodawanie talentów, umiejętności i profesji;
`DODAWANIE_PROFESJI_Z_DODATKU.md` — dodawanie profesji spoza podstawki.

---

## Przegląd architektury

Aplikacja to **statyczna strona SPA** (Vite + Svelte 5 + TypeScript), która działa
w 100% po stronie przeglądarki (także offline jako PWA). Nie ma serwera ani bazy
danych — postać przechowywana jest lokalnie (`localStorage`) oraz eksportowana do
plików **JSON** i **PDF**.

Podział odpowiedzialności:

- **`src/lib/`** — logika niezależna od interfejsu (reguły gry, model postaci,
  koszty, dane gry, import/eksport). Czysty TypeScript, w pełni testowalny.
- **`src/components/`** — warstwa widoku (komponenty Svelte): zakładki i okna.
- **`public/data/`** — dane gry (JSON) edytowane ręcznie w repozytorium.
- **`Program Python/`** — zarchiwizowana, samodzielna wersja desktopowa (kopia
  awaryjna; nie jest częścią aplikacji webowej).

Większość plików w `src/lib/` to port wcześniejszej wersji w Pythonie — stąd
adnotacje „port z …” w nagłówkach plików.

---

## Katalog główny (konfiguracja)

| Plik | Do czego służy | Czy modyfikować |
|------|----------------|-----------------|
| `package.json` | Zależności i skrypty npm (`dev`, `build`, `test`, `check`). | Tak, przy zmianie zależności lub poleceń. |
| `vite.config.ts` | Konfiguracja Vite + PWA. Pole `base` ustawia ścieżkę hostingu (GitHub Pages). | Ostrożnie — `base` musi pasować do adresu repo. |
| `vitest.config.ts` | Konfiguracja testów (środowisko `node`, wzorzec `src/**/*.{test,spec}.ts`). | Rzadko. |
| `svelte.config.js` | Konfiguracja kompilatora Svelte. | Rzadko. |
| `tsconfig*.json` | Konfiguracja TypeScript (aplikacja, narzędzia, testy). | Rzadko. |
| `index.html` | Punkt wejścia HTML (montuje aplikację). | Rzadko. |
| `.github/workflows/deploy.yml` | Automatyczny build i deploy na GitHub Pages. | Przy zmianie procesu CI/CD. |

Polecenia (z katalogu głównego):

```powershell
npm install      # instalacja zależności
npm run dev      # serwer deweloperski (hot-reload)
npm run build    # build produkcyjny (svelte-check + vite build + PWA)
npm run check    # sprawdzenie typów aplikacji
npm test         # testy jednostkowe (Vitest)
```

---

## `src/` — kod aplikacji webowej

| Plik | Rola |
|------|------|
| `main.ts` | Punkt startowy: montuje `App.svelte`, rejestruje service workera (PWA). |
| `App.svelte` | Główny układ: nagłówek, przełącznik zakładek, montowanie zakładek i okien. |
| `vite-env.d.ts` | Deklaracje typów środowiska Vite. |
| `styles/global.css` | Globalne style i zmienne CSS (kolory, odstępy, typografia). Tu zmieniasz wygląd całej aplikacji. |

### `src/lib/` — logika (bez interfejsu)

| Plik | Do czego służy | Typowe zmiany |
|------|----------------|----------------|
| `types.ts` | Definicje typów TypeScript (postać, profesja, rasa, umiejętność, talent, dane gry). | Przy zmianie kształtu danych lub modelu. |
| `rules.ts` | Reguły gry WFRP 4ed: koszty rozwinięć cech/umiejętności/talentów, lista kodów cech (`ATTRIBUTES`). | Gdy zmieniają się progi/koszty mechaniki. |
| `character.ts` | `DataManager` — model postaci: cechy, umiejętności, talenty, profesja, ścieżka kariery, import/eksport, tworzenie nowej postaci. Serce logiki. | Przy zmianie zachowania modelu postaci. |
| `creation.ts` | Tworzenie postaci: rzuty kośćmi (k100, 2k10), losowanie rasy, wyliczanie Żywotności i ruchu. Funkcje czyste (przyjmują generator losowy → testowalne). | Przy zmianie zasad tworzenia postaci. |
| `magic.ts` | Zaklęcia i modlitwy: profil z talentów (Magia Prosta/Tajemna/Chaosu, Błogosławieństwo, Inwokacja), dostępność i wykluczenia, koszty wg podstawki (Prosta: BSW darmowych, potem 50 PD × krotność BSW; Tajemna: 100 PD × krotność BInt; cuda: 100 PD × liczba znanych). Funkcje czyste. | Przy zmianie zasad nauki zaklęć/cudów. |
| `artefacts.ts` | Generator przedmiotów magicznych (przeniesiony z Generatora BN): tabele k100 z *Treasure & Artefacts*, Zalety/Wady, klątwy, runy krasnoludzkie i Klausera, Broń Chaosu/demoniczna, przedmioty z podręczników. `rollArtefact`, `categoryList`, `categoryChoices`, `artefactToText`. | Przy zmianie zasad losowania przedmiotów. |
| `career.ts` | Awans profesji jako zmiana oczekująca („Cofnij zmiany” przywraca profesję i PD); blokada awansu na tę samą profesję i poziom. | Przy zmianie zasad awansu. |
| `stoneCurse.ts` | Klątwa Kamienia (Warriors of Chaos, s. 46): kara zapisana przy każdym zaklęciu Hashuta (`SpellEntry.curse`) i modyfikator `klatwa-kamienia` jako ich suma (Zw, Szybkość, PP na lokacjach). Funkcje czyste; nanoszenie w `DataManager.applyStoneCurse` / `syncStoneCurse`. | Przy zmianie zasad Klątwy Kamienia. |
| `equipment.ts` | Broń i pancerz: kopia pozycji z katalogu, Obrażenia (+BS), umiejętność ataku, PP na lokacjach, Tarcza, suma Obciążenia. Funkcje czyste. | Przy zmianie zasad broni/pancerza. |
| `luck.ts` | Pule Przeznaczenia i Szczęścia w obu zapisach: osobne (podręcznik) i wspólne (domowe), przeliczanie przy zmianie wariantu, próg Stresu. Funkcje czyste. | Przy zmianie zasad Przeznaczenia lub Stresu. |
| `creationCareer.ts` | Krok profesji w kreatorze: tabele losowania, premie PD, limity rozwinięć, wyposażenie, pieniądze, wiek i wygląd. Funkcje czyste. | Przy zmianie zasad tworzenia postaci. |
| `dice.ts` | Kości i losowanie z wstrzykiwanym RNG (`seedRng` do testów). | Rzadko. |
| `modifiers.ts` | Modyfikatory postaci (mutacje, wampiryzm, Dary Chaosu/Krwi, własne): rzuty kośćmi z katalogu, tworzenie modyfikatora, sumowanie zmian cech/umiejętności/Żywotności. Funkcje czyste. | Przy zmianie zasad działania modyfikatorów. |
| `pending.ts` | Silnik „oczekujących zmian”: zakup od razu zmniejsza PD, zatwierdzenie utrwala, cofnięcie zwraca PD. | Przy zmianie mechaniki wydawania PD. |
| `gameData.ts` | Dostęp do danych gry (`public/data/*.json`): wczytywanie, wyszukiwanie profesji/klas/ras, dopasowywanie nazw, rozwijalność w profesji, mapowanie nazw cech na kody. | Przy dodawaniu akcesorów do danych. |
| `storage.ts` | Trwałość: autozapis w `localStorage`, pobieranie i wczytywanie plików JSON/PDF (działa na telefonie i desktopie). | Przy zmianie sposobu zapisu/odczytu. |
| `postacie.ts` | Lista postaci zapisanych na urządzeniu (`localStorage`). | Przy zmianie listy postaci. |
| `kod.ts` | Kod gracza: losowanie, klucze, adres serwera (`SERWER`) i przełączanie między kodem a GitHubem. Serwer jest w `serwer/worker.js`. | Przy zmianie adresu serwera albo działania kodów. |
| `synchronizacja.ts`, `chmura.ts` | Synchronizacja przez GitHub: wspólny silnik (ten sam plik w Generator_NPC i Cennik_Warhammer_4ed) i wybór danych tego programu. | Przy dodawaniu danych do synchronizacji; silnik zmieniaj we wszystkich trzech programach. |
| `pdfIo.ts` | Import/eksport karty z/do formularza **PDF** (biblioteka `pdf-lib`). Ładowany leniwie tylko przy operacjach PDF. | Przy zmianie mapowania pól PDF. |
| `pdfConstants.ts` | Stałe: nazwy pól w formularzu PDF, mapowania. | Gdy zmienia się szablon PDF. |
| `store.svelte.ts` | Reaktywny store (Svelte 5 *runes*) opakowujący `DataManager` i silnik PD. Łącznik między logiką a komponentami; dostarcza dane do widoków i akcje. | Przy dodawaniu nowych akcji/danych dla UI. |
| `uiScale.ts` | Skalowanie interfejsu (przyciski `+/−`, `Ctrl`+kółko), zapamiętywane między sesjami. | Rzadko. |

> Zasada: logika (`character.ts`, `rules.ts`, `pending.ts`, `creation.ts`,
> `gameData.ts`) nie zna interfejsu. Reaktywność i powiązanie z widokiem dodaje
> dopiero `store.svelte.ts`. Dzięki temu logikę można testować bez przeglądarki.

### `src/components/` — widok (Svelte)

| Plik | Co wyświetla |
|------|--------------|
| `TabCechy.svelte` | Zakładka **Cechy**: 10 cech (początkowa/rozwinięcie/wartość/maks), przyciski `±1/±5`, filtr „tylko rozwijalne”, wartości drugorzędne. |
| `TabUmiejetnosci.svelte` | Zakładka **Umiejętności**: lista z filtrem, dodawanie własnych, oznaczanie profesyjnych. |
| `TabTalenty.svelte` | Zakładka **Talenty**: dodawanie z listy/własnych, maksima, opisy. |
| `TabMagia.svelte` | Zakładka **Zaklęcia/Modlitwy**: znane zaklęcia (wg tradycji), błogosławieństwa z talentu, cuda; okno wyszukiwania całej bazy z kosztem, Zgodą MG i opcją „bez kosztu PD”. |
| `TabModyfikatory.svelte` | Zakładka **Modyfikatory**: katalog mutacji/wampiryzmu/darów, modyfikatory własne, włączanie/wyłączanie, edycja. |
| `CharacterDetails.svelte` | Panel **Opis postaci** pod podsumowaniem: imię, rasa, płeć, wiek, wzrost, włosy, oczy, status, ambicje — edycja; odczyt z karty PDF i zapis na kartę. |
| `TabKartaPdf.svelte` | Zakładka **Karta PDF**: podgląd karty z bieżącym stanem postaci, generowany tylko po wejściu w zakładkę i przyciskiem „Odśwież” (w telefonie — „Otwórz w nowej karcie”). |
| `PdfReviewModal.svelte` | Okno po wczytaniu PDF: pozycje z karty spoza bazy (talenty, umiejętności, broń, pancerz) — dopasowanie do pozycji z bazy (podpowiedzi `gameData.suggestMatches`) albo zostawienie jako własne. |
| `TabBron.svelte` | Zakładka **Broń i pancerz**: broń i pancerz z katalogu lub własne, wartość testu (umiejętność albo sama cecha), Obrażenia z BS, PP na lokacjach (+BWt), Tarcza, Obciążenie. Eksport na stronę 2 karty PDF. |
| `TabPrzedmioty.svelte` | Zakładka **Przedmioty magiczne**: generator (losowy / pół-losowy / własny) i lista przedmiotów zapisanych w postaci. Dane generatora ładowane leniwie przy pierwszym otwarciu. |
| `ArtefactCard.svelte` | Karta wylosowanego przedmiotu (SW, Zalety/Wady, moce, zaklęcia z opisem, klątwa; przerzut, kopiowanie, „Dodaj do postaci”). |
| `ModifierEditorModal.svelte` | Okno edycji modyfikatora (zmiany cech, umiejętności, Szybkości, Żywotności, Przeznaczenia/Bohatera, lokalizacja). |
| `SpecializationModal.svelte` | Wybór specjalizacji dla wpisów „(Dowolna)” / „A albo B” (także przypisanie posiadanej pozycji). Przy wpisie dowolnym pokazuje podpowiedzi z danych (`gameData.specializationSuggestions`: specjalizacje z profesji, ras i pochodzeń, tradycje z `spells.json`, bóstwa z `prayers.json`). Otwiera się też przy dodawaniu szablonu („Język (...)”, „Magia Tajemna (Tradycja)”). |
| `TabProfesja.svelte` | Zakładka **Profesja**: status kompletowania, edytor klasy/profesji/poziomu, ścieżka kariery, schemat poziomów 1–4. |
| `TabKoszty.svelte` | Zakładka **Koszty**: kalkulator na żywo i tabela progów rozwinięć. |
| `TabDoswiadczenie.svelte` | Zakładka **Doświadczenie**: ustawianie/dodawanie PD. |
| `TabHistoria.svelte` | Zakładka **Historia**: log zdarzeń ze znacznikami czasu. |
| `CreatorModal.svelte`, `Creator*.svelte` | Kreator nowej postaci: rasa i pochodzenie, cechy, punkty, umiejętności i talenty rasowe, profesja z rozwinięciami, wyposażenie, wiek i wygląd, podsumowanie. Kroki są w osobnych komponentach. |
| `SummaryCards.svelte` | Karty podsumowania (wartości drugorzędne). |
| `Modal.svelte` | Bazowe okno modalne (wielokrotnego użytku). |
| `Autocomplete.svelte` | Pole z podpowiedziami (np. wybór profesji/umiejętności). |

### `src/lib/__tests__/` — testy

Testy jednostkowe i integracyjne (Vitest). `loadData.ts` wczytuje dane gry do
testów. Uruchom: `npm test`. Po zmianie logiki lub danych warto dopisać/zaktualizować
test.

---

## `public/` — zasoby statyczne

| Element | Do czego służy |
|---------|----------------|
| `data/professions.json` | Profesje (kariery) i ich 4 poziomy: cechy, umiejętności, talenty, wyposażenie. |
| `data/classes.json` | Klasy i przypisane do nich profesje (lista `careers`). Profesje z `evil: true` (Warriors of Chaos) są domyślnie ukryte — przełącznik „Profesje zła” w zakładce Profesja pokazuje je w osobnych grupach wg klas. |
| `data/races.json` | Rasy: bazowe cechy, ruch, Żywotność, pule Przeznaczenia/Bohatera, tabele losowania. W wariancie „Pełne Domowe” Przeznaczenie i Bohater to jedna pula **Punktów Przeznaczenia**: start = `fate + resilience + extraPoints − 1` albo stała wartość z opcjonalnego pola `luckPool` rasy. Punkty Szczęścia są osobne (maks. = Przeznaczenie + wykupienia talentu Szczęście). |
| `data/statuses.domowe.json` | Status domowy [dom]: klucz `Profesja\|poziom`, `status` = Pozycja, `income` = Dochód, `extra` = dopisek. Tylko poziomy inne niż w podręczniku, dane ze Skarbca. Warianty krasnoludzkie dziedziczą Status niezmienionych poziomów profesji bazowej. |
| `data/origins.json` | Pochodzenia ras (krasnoludy, wysokie elfy, Tilea; Nacje jako `optional`). Pola nadpisują wartości rasy. |
| `data/starting_careers.json` | Tabele k100 profesji początkowej (klucz: `id` + `race`), premie PD i opcjonalne drugie rzuty z dodatków. |
| `data/age_options.json` | Opcje wieku z podręczników ras (Długobrody, Starsi Asurów, Krew Aenariona) ze źródłem i efektami. `variants.domowe` = tekst i efekty bez Punktów Bohatera, `ruled` = wpływ na pulę rozstrzygnięty przez MG. |
| `data/skills.json` | Kanoniczna lista umiejętności (nazwa, cecha wiodąca, czy grupowa). Pole `note` = dopisek [dom] pokazywany przy umiejętności (Zaklinanie Run: dodatek MG). |
| `data/talents.json` | Talenty: limity (maksima), testy, opisy, źródło. `variants.domowe` = opis wg zasad domowych [dom]. Talenty z LAWhammera (21, np. Mistrz Splatania, Bankier, Wybawca) mają źródło „Zasady domowe (LAWhammer Talents 4.3)” i są na liście tylko w wariancie „Pełne Domowe”. |
| `data/spells.json` | Zaklęcia (642) w 36 tradycjach z metadanymi (`group`: petty/arcane/chaos, `aliases` = nazwy w talentach, `optional: "nacje"` = treść ukryta do włączenia). Z bazy Generatora BN, Necromancer Career, Warriors of Chaos (Hashut) i Nacji Ludzkości. |
| `data/prayers.json` | Błogosławieństwa (19), przydział 6 na bóstwo, cuda (185): podstawka, Pod Bronią (Myrmidia), Zwinne Stopy Lekkie Palce (aspekty Ranalda, Taal), Warriors of Salvation i Nacje Ludzkości (opcjonalne). |
| `data/modifiers.json` | Katalog modyfikatorów: mutacje (podręcznik i Mutant's Handbook), Dary Chaosu, przemiana w wampira (tylko zasady domowe), Dary Krwi, Słabości, profile bohatera. Generowany skryptem `tools/import_modifiers.mjs` z danych `Generator_NPC`, potem można edytować ręcznie. |
| `data/weapons.json` | Katalog broni (białej 58, zasięgowej 37), pancerzy (14) i opisów Zalet/Wad. Kopia z `Generator_NPC` uzupełniona skryptem `tools/weapons_core.mjs` danymi z podręcznika podstawowego (ceny, Obciążenie pancerzy, poprawione Obrażenia), potem `tools/equipment_books.mjs` (broń i pancerze z Podręcznika Gracza: Krasnoludy i Wysokie Elfy, bomby, pancerze uproszczone) i `tools/equipment_nacje.mjs` (64 bronie i 29 pancerzy z fanowskich „Nacji Ludzkości”, dane z Kompendium; `optional: "nacje"`, widoczne po włączeniu przełącznika „Nacje Ludzkości” w oknie katalogu; bez amunicji i przystawek; nazwy zajęte mają dopisek „(Nacje)”) — po ponownym skopiowaniu uruchomić trzy skrypty w tej kolejności. |
| `data/profession_origins.json` | Skąd wywodzi się profesja spoza podstawki (np. Piromanta — Czarodziej Kolegium Płomienia). Pokazywane w zakładce Profesja obok źródła. |
| `data/profession_titles.json` | Formy [męska, żeńska] nazw profesji i tytułów poziomów. Kopia z `Generator_NPC` uzupełniona skryptem `tools/titles_overlay.mjs` (profesje kapłańskie, krasnoludzkie, Warriors of Chaos + poprawki form żeńskich) — po ponownym skopiowaniu uruchomić skrypt. |
| `data/names.json` | Imiona i nazwiska wg rasy i płci — przycisk „Losuj imię” w kreatorze. Kopia z `Generator_NPC`. |
| `data/artefacts.json`, `data/treasures.json`, `data/magic_items.json` | Dane generatora przedmiotów magicznych — kopie z `Generator_NPC/public/data` (tam nic nie zmieniamy; po aktualizacji generatora skopiować ponownie). |
| `data/empty_card.pdf` | Pusty szablon formularza PDF używany przy eksporcie nowej postaci. |
| `favicon.svg`, `icon-192.png`, `icon-512.png` | Ikony aplikacji / PWA. |

**Pliki `data/*.json` to kanoniczne źródło danych gry** — edytujesz je ręcznie
w repozytorium (UTF-8). Schematy najłatwiej podejrzeć w istniejących wpisach
tych plików.

Po edycji JSON-a:

1. Sprawdź składnię, np.:
   `node -e "JSON.parse(require('fs').readFileSync('public/data/professions.json','utf-8'))"`
2. Uruchom testy: `npm test`.
3. Sprawdź w aplikacji (`npm run dev`, odśwież stronę po zmianie danych).

> Ważne: nazwa profesji musi być **identyczna** w `professions.json` (klucz),
> w `classes.json` (lista `careers`) i w karcie postaci. Cechy w profesjach
> zapisuj **pełnymi polskimi nazwami** (np. „Siła Woli”), aplikacja sama mapuje
> je na kody (`SW`). Te i inne częste błędy opisano w przewodnikach powyżej.

---

## `Program Python/` — zarchiwizowana wersja desktopowa

Samodzielna, wcześniejsza wersja aplikacji w Pythonie (Tkinter/CustomTkinter).
**Nie jest częścią aplikacji webowej** i nie wpływa na nią. Zachowana jako kopia
awaryjna z własnymi danymi, testami i skryptem budującym `.exe`.

| Element | Rola |
|---------|------|
| `Postac_program_gui.py` | Główna aplikacja desktopowa (GUI). |
| `core/`, `game_data.py`, `pdf_character_io.py` | Logika, dane gry i obsługa PDF wersji desktopowej. |
| `test_*.py` | Testy wersji desktopowej. |
| `requirements.txt` | Zależności Pythona (instalacja przez `pip` w środowisku `venv`). |
| `build_exe.ps1`, `*.spec` | Budowanie pliku wykonywalnego (PyInstaller). |
| `README.txt` | Instrukcje uruchomienia i budowy wersji desktopowej. |

Uruchomienie ze źródeł (z katalogu `Program Python`):

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python Postac_program_gui.py            # aplikacja
python -m unittest discover -p "test_*.py"   # testy
```

---

## Wybory specjalizacji i modyfikatory w zapisie postaci

- **Wybory „(Dowolna)” / „A albo B”** ze schematu profesji są zapisywane w JSON postaci
  w polu `profession_choices` (klucz `profesja|poziom|wpis`, np.
  `Żołnierz|2|Broń Biała (Dowolna)` → `Broń Biała (Drzewcowa)`). Wybrana pozycja jest
  rozwijalna jak każda inna z profesji; każdy wpis „dowolny” to osobny slot. Wpis
  bez wyboru nie odblokowuje całej grupy — w zakładkach Umiejętności/Talenty pojawia
  się jako „Wybierz…”. Listę wyborów (z cofaniem) pokazuje zakładka Profesja.
- **Modyfikatory** (pole `modifiers`) zmieniają wartość cech/umiejętności, ale nie są
  rozwinięciami (nie wpływają na koszty PD ani kompletowanie profesji). Szybkość,
  Przeznaczenie i Punkty Bohatera są doliczane do statystyk przy włączeniu modyfikatora
  i odejmowane przy wyłączeniu/usunięciu. Karta PDF nie przechowuje ani wyborów, ani
  modyfikatorów (eksportowane są tylko ich efekty w wartościach).

Ponowne wygenerowanie katalogu modyfikatorów (nadpisuje ręczne zmiany w pliku):

```powershell
node tools/import_modifiers.mjs            # domyślnie ../Generator_NPC/public/data
```

## Najczęstsze scenariusze modyfikacji

- **Dodać/zmienić talent, umiejętność lub profesję** → edytuj odpowiedni plik
  w `public/data/`.
- **Dodać profesję z dodatku** → nowy wpis w `professions.json` i nazwa profesji
  w liście `careers` klasy w `classes.json` (test `dataConsistency` sprawdza spójność).
- **Oznaczyć umiejętność zarobkową** → przyrostek `+` przy nazwie w `skills` poziomu 1 (np. `"Leczenie+"`). Dziesięć profesji z dodatków nie miało jej w źródle (Straż Morska, Berserker, Zbrojny, Luchador z Lustrii, Krwawy Rycerz, Król Ghuli, Dworka, Lektor, Nocny Łupieżca, Wampirzy Hrabia); została dobrana na polecenie MG [dom].
- **Profesja tylko dla wybranych ras** → `onlyRaces`; odmiana innej profesji → `variantOf`; treść ukryta
  do włączenia → `optional: "nacje"`, profesja zła → `evil: true`. Skąd się wywodzi: `profession_origins.json`.
- **Opis inny w zasadach domowych** → `variants.domowe` we wpisie (tylko zmieniane pola).
- **Zmienić koszty rozwoju / progi** → `src/lib/rules.ts`.
- **Zmienić zasady tworzenia postaci** → `src/lib/creation.ts` i `src/components/CreatorModal.svelte`.
- **Zmienić wygląd** → `src/styles/global.css` (zmienne) lub style w komponentach.
- **Zmienić mapowanie pól PDF** → `src/lib/pdfConstants.ts` i `src/lib/pdfIo.ts`.
- **Dodać nową zakładkę** → nowy komponent w `src/components/` + podpięcie w `App.svelte`.

Po każdej zmianie kodu uruchom `npm run check` (typy) i `npm test` (logika).
Przed wdrożeniem wykonaj `npm run build`.
