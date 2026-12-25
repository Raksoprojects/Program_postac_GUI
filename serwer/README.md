# Serwer kodów graczy

Mały serwer (Cloudflare Worker + baza D1), dzięki któremu gracze synchronizują postacie między komputerem i telefonem samym kodem, bez kont i tokenów. Uruchamia go raz mistrz gry na własnym darmowym koncie. Serwer przechowuje tylko zaszyfrowane pliki i nie zna kodów graczy.

**Stan:** serwer działa, a jego adres jest wpisany w [src/lib/kod.ts](../src/lib/kod.ts). Kroki poniżej są potrzebne tylko przy stawianiu serwera od nowa.

## Uruchomienie (raz, około 10 minut, tylko przeglądarka)

### 1. Konto
1. Otwórz <https://dash.cloudflare.com/sign-up>, załóż darmowe konto i potwierdź adres e-mail. Płatny plan ani własna domena nie są potrzebne.

### 2. Baza danych
1. W menu po lewej otwórz **D1 SQL database** (jest w części **Storage & databases**).
2. Kliknij **Create Database**, wpisz nazwę `karta-postaci` i kliknij **Create**. Tabel nie twórz – serwer zrobi to sam.

### 3. Serwer
1. W menu po lewej otwórz **Workers & Pages** i kliknij **Create application**.
2. Wybierz **Start with Hello World!** (ewentualnie **Get started**), wpisz nazwę `karta-postaci` i kliknij **Deploy**.
3. Na stronie nowego Workera kliknij **Edit code** (ikona `</>`).
4. Usuń cały przykładowy kod i wklej całą zawartość pliku [worker.js](worker.js).
5. Kliknij **Deploy**. Jeżeli jest tylko przycisk **Save**, kliknij go, a potem na stronie Workera wybierz **Deployments** → **Deploy version** → **Deploy**.

### 4. Połączenie serwera z bazą
1. Na stronie Workera otwórz zakładkę **Bindings** i kliknij **Add binding**.
2. Wybierz **D1 database** i jeszcze raz **Add binding**.
3. W polu **Variable name** wpisz dokładnie `DB` (wielkimi literami), z listy wybierz bazę `karta-postaci` i zatwierdź przyciskiem **Add binding**. Jeżeli pojawi się przycisk **Deploy**, kliknij go.

### 5. Sprawdzenie
1. Otwórz adres serwera. Widać go na stronie Workera; wygląda tak: `https://karta-postaci.TWOJA-NAZWA.workers.dev`.
2. Powinien się pokazać tekst `{"ok":true,"info":"Serwer działa."}`. Tekst „Brak bazy” oznacza, że trzeba poprawić punkt 4.

### 6. Wpisanie adresu do programu
1. W pliku [src/lib/kod.ts](../src/lib/kod.ts) wpisz adres serwera (bez ukośnika na końcu) w cudzysłów na końcu wiersza `export const SERWER`.
2. Wypchnij zmianę na GitHub. Dopóki adres jest pusty, gracze nie widzą kodów.
3. Po publikacji sprawdź kod na własnym komputerze i telefonie (niżej).

## Tworzenie i używanie kodu (gracz)

Ta sama instrukcja jest w programie: przycisk **Postacie** → znak **„?”**.

1. Na urządzeniu, na którym jest postać, kliknij **Postacie**, a potem **Utwórz kod**. Pojawi się kod QR i ten sam kod tekstem.
2. Zeskanuj QR aparatem telefonu i otwórz link. Na telefonie kliknij **Połącz** i poczekaj na „Zsynchronizowano”.
3. Na liście „Postacie” kliknij **Otwórz** przy swojej postaci.

- **Bez skanowania** (także iPhone z ikoną programu na ekranie głównym): otwórz program na drugim urządzeniu, kliknij **Postacie**, wpisz kod i kliknij **Połącz**.
- **Kolejne urządzenie:** kod i QR są cały czas widoczne w oknie „Postacie” na każdym połączonym urządzeniu.
- **Zgubiony telefon:** na komputerze kliknij **Odłącz to urządzenie**, a potem **Utwórz kod**. Stary telefon nie dostanie dalszych zmian.
- Każdy gracz tworzy własny kod. Kto zna kod, może czytać i zmieniać postacie zapisane pod nim.

Mistrz gry nie używa kodu, tylko części **Mistrz gry** w tym samym oknie (hasło i token). Wpisanie kodu gracza na urządzeniu mistrza gry połączyłoby obie listy postaci.

## Co warto wiedzieć

- Nie włączaj ochrony Cloudflare Access („Protect with Cloudflare”): wymaga logowania, więc kody przestałyby działać.
- Adres serwera jest jawny i nie jest hasłem. Cloudflare nie potrzebuje żadnego klucza w programie.
- Darmowy plan D1 pozwala na 100 000 zapisów dziennie i 5 GB danych. Po przekroczeniu limitu synchronizacja przestaje działać do następnego dnia, a postacie zostają na urządzeniach.
- Mistrz gry nie odczyta postaci graczy ani nie odzyska zgubionego kodu.
- Kasowanie wszystkich danych: w bazie `karta-postaci` otwórz **Console** i wykonaj `DELETE FROM pliki`.
