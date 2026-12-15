# Status projektu

## 2026-12-15 — Instalatory 0.12.0 do testu u przełożonych

- Zbudowane na GitHubie (znacznik `v0.12.0`, Actions → Instalatory, przebieg nr 3): `Hosther-Mail-Windows` (.exe, ok. 120 MB) i `Hosther-Mail-macOS` (.dmg, ok. 220 MB) w sekcji Artifacts — do pobrania do 14 stycznia 2027.
- Bez podpisu kodu: Windows — „Więcej informacji → Uruchom mimo to” (przy włączonej Inteligentnej kontroli aplikacji instalacja jest blokowana); macOS — Ustawienia systemowe → Prywatność i ochrona → „Otwórz mimo to”. Na prawdziwym Macu jeszcze nietestowany.
- Następnie (decyzja właściciela): podpis kodu i automatyczne aktualizacje po teście u przełożonych, potem klientki testowe.

## 2026-12-15 — M19: duże pliki jako link — **zamknięty** (wersja 0.12.0; backend wdrożony, punkty 1–3 listy sprawdzone przez właściciela)

- **Okno pisania:** plik, który nie mieści się w 25 MB wiadomości (do 500 MB), wywołuje pytanie „… jest za duży na załącznik. Wyślemy go jako link ważny 7 dni…” → „Wyślij jako link” / „Nie dołączaj”. Wgrywanie startuje od razu (kawałki po 8 MB, wznawianie po zerwanym połączeniu, pasek „Wgrywanie N%”); błąd → „Spróbuj ponownie”. „Wyślij” czeka na koniec wgrywania („Czekam na wgranie pliku…”). W treści, nad podpisem, ramka „Plik do pobrania” z linkiem `https://api.hosther.pl/plik/…` i datą ważności.
- **Ważność:** 7 dni od wysłania (zaplanowana — od godziny wysłania; z linkiem najwyżej 6 dni naprzód). Szkic pamięta linki (nagłówek `X-Hosther-File-Links`). Bez internetu w chwili wysłania program zgłasza wysyłkę później (plik `pending-file-links.json`).
- **Wysłane:** w wiadomości z linkiem pasek „W tej wiadomości jest link do pliku … — działa do …” i „Usuń plik z serwera” (z pytaniem).
- **Backend hosther-api:** `/v1/files/start|chunk|status|sent|list|remove`, strona odbiorcy `/plik/<id>` (Pobierz / „Ten plik wygasł”), pliki w `data/files`, sekcja „Duże pliki” na stronie statystyk z „Usuń”. Limity: 500 MB plik, 2 GB skrzynka, 20 GB serwer.
- **Polityka prywatności:** punkt 10 uzupełniony o duże pliki (nadużycia: biuro@hosther.pl) — opublikowana 2026-12-15 jako `https://hosther.pl/wp-content/uploads/2026/12/Polityka-Prywatnosci-2026-12-15-v2.pdf` (Media WordPressa; link w stopce podmieniony przez Elementor → Zastąp adres URL, 61 wierszy). Baner Complianz — właściciel podmienia sam.
- Poprawki po teście właściciela: adres zgłaszania nadużyć biuro@hosther.pl; linki do hosther.pl i subdomen nie wywołują ostrzeżenia „prowadzi do innej strony”.
- Liczniki w statystykach: „Duży plik jako link”, „Usunięcie pliku z serwera”.
- Testy: jednostkowe programu 364 (+ 8), backendu 68 (+ 8), e2e, scenariusz interfejsu M19 (produkcyjny, ciemny, deweloperski) oraz M10, M11, M18, szablony.

### Lista kontrolna (M19)
1. **Backend (właściciel):** wgraj nowy `dist/app.cjs` z hosther-api (Menedżer plików → `hosther-api` → zastąp `app.cjs`), Node.js → uruchom ponownie. `https://api.hosther.pl/v1/health` → `{"ok":true}`.
2. Program (`npm run dev`, `test-aplikacji@hosther.pl` — wysyłka to operacja zapisu): „Napisz” → „Dołącz plik” → plik 30–100 MB → pytanie → „Wyślij jako link” → pasek postępu do końca → wyślij do siebie.
3. W odebranej wiadomości ramka „Plik do pobrania” → link otwiera stronę Hosther z nazwą, wielkością, nadawcą i terminem → „Pobierz” → plik się otwiera.
4. Strona statystyk → sekcja „Duże pliki”: plik jako „wysłany”, 1 pobranie.
5. Wysłane → ta wiadomość → „Usuń plik z serwera” → link pokazuje „Ten plik wygasł albo został usunięty”.
6. Jeśli wgrywanie kończy się „Nie udało się wgrać pliku”, a nginx loguje 413 — dyrektywa `client_max_body_size 16m;` (hosther-api/docs/INSTALACJA.md, „Duże pliki jako link”).

## 2026-12-15 — Szablony z tematem i plikami — **zamknięty** (wersja 0.11.0; sprawdzone przez właściciela)

- **Ustawienia → Szablony:** pod nazwą pole „Temat (nieobowiązkowy)”, pod treścią przycisk „Dołącz plik do szablonu” i lista plików z „×”. Program zapisuje własną kopię pliku (podpowiedź: po zmianie pliku usuń go i dołącz jeszcze raz). Do 10 plików, razem ok. 18 MB.
- **Okno pisania → „Wstaw szablon…”:** treść w miejscu kursora (jak dotąd), temat tylko do pustego pola, pliki od razu jako załączniki (można je usunąć „×”). Brakujący plik — komunikat z tym, co zrobić.
- Testy: jednostkowe 356 (+ 7), e2e, scenariusz interfejsu szablonów (produkcyjny, ciemny motyw, deweloperski) oraz M10, M11, M18.
- Zmiana tylko w programie; backend bez zmian.

### Lista kontrolna
1. `npm run dev` → Ustawienia → Szablony → „+ Nowy szablon”: nazwa „Cennik”, temat „Cennik”, treść, „Dołącz plik do szablonu” → wybierz dowolny PDF → „Zapisz”.
2. Przenieś lub usuń ten PDF z miejsca, skąd go wybrałeś (program ma kopię).
3. „Napisz” → „Wstaw szablon…” → „Cennik”: treść, temat i plik w wiadomości. Wyślij do siebie (operacja zapisu) — przychodzi z załącznikiem, który się otwiera.
4. Odpowiedź na dowolny mail → „Wstaw szablon…” → „Cennik”: temat „Re: …” zostaje, plik się dołącza.

## 2026-12-14 — M10: „Nie pamiętam hasła” — **zamknięty** (wersja 0.10.0; backend wdrożony, sprawdzone na żywo przez właściciela)

- **Moja skrzynka → Adres zapasowy:** adres + hasło do poczty → „Wyślij kod na ten adres” → kod z tamtej skrzynki → „Potwierdź”. Potem „Zmień adres” / „Usuń adres” (z hasłem). Skrzynka dostaje powiadomienie o dodaniu adresu.
- **Ekran logowania → „Nie pamiętam hasła”:** adres skrzynki → „Wyślij kod” → kod + nowe hasło dwa razy → „Zmień hasło i zaloguj się” (program od razu loguje i przypomina o telefonie). Hasło zmienia się dopiero po wpisaniu kodu; skrzynka i adres zapasowy dostają powiadomienie. Bez adresu zapasowego — „Napisz do supportu Hosther”.
- **Backend hosther-api** (commit 66d60c4): `/v1/recovery/start|confirm|remove`, `/v1/reset/start|finish`, wysyłka z `admin@hosther.pl` (zmienna `MAIL_PASSWORD`), dane w `hosther-api/data/recovery.json`. Instrukcja: hosther-api/docs/INSTALACJA.md.
- Liczniki w statystykach: „Ustawienie adresu zapasowego”, „Zmiana zapomnianego hasła kodem”.
- Testy: jednostkowe programu 349 (+ 9), backendu 60 (+ 13), e2e, scenariusz interfejsu M10 (produkcyjny i deweloperski) oraz M11, M14, M16–M18.
- Polityka prywatności: punkt 10 uzupełniony o adres zapasowy (docs/polityka-prywatnosci) — opublikowana 2026-12-15 jako `https://hosther.pl/wp-content/uploads/2026/12/Polityka-Prywatnosci-2026-12-15.pdf` (Media WordPressa; link w stopce podmieniony przez Elementor → Zastąp adres URL, 61 wierszy). Link w banerze Complianz nadal stary (pozostawiony decyzją właściciela).

### Lista kontrolna (M10)
1. **Backend (właściciel):** wgraj nowy `dist/app.cjs` z hosther-api (Menedżer plików → `hosther-api` → zastąp `app.cjs`), w Node.js → Niestandardowe zmienne środowiskowe dodaj `MAIL_PASSWORD` = hasło skrzynki admin@hosther.pl, uruchom ponownie. `https://api.hosther.pl/v1/health` → `{"ok":true}`.
2. Program (`npm run dev`, skrzynka `test-aplikacji@hosther.pl` — operacja zapisu): Ustawienia → Moja skrzynka → Adres zapasowy → wpisz swój prywatny adres i hasło → kod przychodzi z admin@hosther.pl → „Potwierdź” → „Kod do zmiany hasła wyślemy na: …”. Na test-aplikacji przychodzi powiadomienie „Dodano adres zapasowy”.
3. Wyloguj się → „Nie pamiętam hasła” → „Wyślij kod” → „Wysłaliśmy kod na x\*\*\*@…” → kod + nowe hasło → program loguje się nowym hasłem. Na test-aplikacji i na adres zapasowy przychodzi „Hasło do skrzynki … zostało zmienione”.
4. Zły kod: komunikat „Ten kod jest nieprawidłowy…”; hasło się nie zmienia.

## 2026-12-14 — Polityka prywatności z punktem o Hosther Mail, etykieta na stronie statystyk

- Backend (hosther-api 8614b25) wgrany i zrestartowany: licznik `migration` ma etykietę „Prośba o przeniesienie starej poczty”.
- Nowa polityka prywatności (punkt 10: statystyki i ankieta Hosther Mail; „Zmiany polityki” → 11) w bibliotece mediów WordPressa: `https://hosther.pl/wp-content/uploads/2026/12/Polityka-Prywatnosci.pdf`. Link w stopce (szablon Elementora 118) prowadzi do nowego pliku. Źródło i kopia poprzedniej wersji: [docs/polityka-prywatnosci](polityka-prywatnosci/).
- Załatwione (2026-12-15, właściciel ustawia sam w Complianz): link „Oświadczenie o prywatności” w banerze ciasteczek (Complianz) wskazywał stary plik `2025/04/Polityka-Prywatnosci.pdf`, mimo zapisania nowego adresu w kreatorze Complianz (Ogólne → Dokumenty) i wyczyszczenia pamięci podręcznej. Stary plik nadal jest na serwerze.

## 2026-12-14 — M17: przeniesienie starej poczty — **zamknięty** (wersja 0.9.0)

- Właściciel sprawdził na żywo i zamknął M17 (2026-12-14).

- Menu pod adresem → „Przenieś pocztę z innej skrzynki”: otwiera gotowy mail do biuro@hosther.pl z polami do uzupełnienia (stara skrzynka: adres, firma — np. home.pl, LH.pl, cyber_Folks — hasło; nowa: adres wpisany, hasło; uwagi). Samo przeniesienie — Hosther w Plesku.
- Licznik „Prośba o przeniesienie starej poczty” w statystykach (etykieta na stronie statystyk po następnym wgraniu backendu, commit hosther-api 8614b25; do tego czasu widać klucz `migration`).
- Testy: jednostkowe 341, e2e, scenariusze M11, M16, M17.

### Lista kontrolna (M17)
1. `npm run dev` → kliknij adres na górze → „Przenieś pocztę z innej skrzynki”: otwiera się mail do biuro@hosther.pl, temat „Przeniesienie poczty do skrzynki …”, adres nowej skrzynki wpisany, pozostałe pola puste.
2. Nic nie wysyła się samo; „Odrzuć” zamyka bez wysyłki (szkic znika z Roboczych).

## 2026-12-14 — M18: statystyki i ankieta — **zamknięty** (wersja 0.8.0)

- Backend wgrany na serwer 2026-12-14 (app.cjs + zmienna `STATS_PASSWORD`), strona `https://api.hosther.pl/statystyki` działa; właściciel sprawdził i zamknął M18. Do zrobienia po stronie właściciela: akapit RODO na stronę hosther.pl.

- **Program:** po zalogowaniu jedno okno „Pomożesz nam ulepszać Hosther Mail?” (Tak, wysyłaj / Nie, dziękuję; Escape = zapytaj przy następnym uruchomieniu). Zmiana w Ustawieniach → Ogólne (zapisywana przyciskiem „Zapisz”). Za zgodą program liczy użycie funkcji (wysłane, odpowiedzi, przekazania, z załącznikiem, „Wyślij później”, szablony, wyszukiwanie, urlop, przekierowanie, zmiana hasła, sprzątanie, dokupienie miejsca, odłożone faktury, przypomnienia, „Pokaż obrazki”, kreator stopki, dodanie/przełączenie skrzynki, support) i kody błędów, w tygodniach. Zakończony tydzień wychodzi minutę po starcie albo co 6 godzin (i po wybudzeniu komputera); bez internetu czeka (najwyżej 8 tygodni). Plik `<userData>/usage-stats.json`. Wycofanie zgody kasuje niewysłane dane i zmienia identyfikator.
- **Ankieta:** pierwszy raz po 30 dniach od pierwszego uruchomienia wersji 0.8.0, dopiero gdy pytanie o statystyki ma odpowiedź; pasek „Masz minutę?…” pojawia się minutę po otwarciu skrzynki (nigdy od razu). „Nie teraz” = za 30 dni, × albo wysłanie = za pół roku. Ocena 0–10, komentarz, pole „Możecie się ze mną skontaktować” (dołącza adres pokazanej skrzynki). Bez internetu odpowiedź czeka i idzie przy następnej wysyłce.
- **Backend hosther-api** (commit c3d32dd, osobne repo): `POST /v1/stats`, `POST /v1/survey`, strona `https://api.hosther.pl/statystyki` (hasło w zmiennej `STATS_PASSWORD`; bez niej strona wyłączona). Dane w `hosther-api/data` (poza folderem publicznym), bez adresów IP; statystyki kasowane po 13 miesiącach. Instrukcja: hosther-api/docs/INSTALACJA.md.
- **RODO:** akapit do polityki prywatności w [docs/prywatnosc-statystyki.md](prywatnosc-statystyki.md) — do sprawdzenia i wklejenia na stronę.
- Testy: jednostkowe programu 339 (12 nowych), backendu 47 (13 nowych), e2e, scenariusze interfejsu M11–M18 w trybie produkcyjnym, M18 też w deweloperskim i ciemnym motywie. Program w testach automatycznych nie łączy się z backendem.

### Lista kontrolna (M18)
1. **Backend (właściciel):** w hosther-api `npm run build`, wgraj `dist/app.cjs` w miejsce starego, dodaj zmienną `STATS_PASSWORD` (min. 12 znaków), uruchom ponownie. `https://api.hosther.pl/v1/health` → `{"ok":true}`; `https://api.hosther.pl/statystyki` pyta o hasło i po nim pokazuje pustą stronę („Brak statystyk…”, „Nikt jeszcze nie odpowiedział”).
2. Program (`npm run dev`, skrzynka deweloperska): po zalogowaniu okno o statystykach → „Tak, wysyłaj”. Po ponownym uruchomieniu okno już się nie pojawia.
3. Ustawienia → Ogólne: pole statystyk zaznaczone; odznacz → „Anuluj” → otwórz ponownie: dalej zaznaczone.
4. Ankieta bez czekania 30 dni: zamknij program, w pliku `%APPDATA%\Hosther Mail\usage-stats.json` (Notatnik) zmień datę przy `surveyAt` na wczorajszą, zapisz, uruchom. Po minucie pasek „Masz minutę?” → „Odpowiedz” → ocena, komentarz, zaznacz kontakt → „Wyślij” (zapis na backendzie — operacja zapisu). Na stronie statystyk odpowiedź z adresem skrzynki.
5. Po najbliższym poniedziałku: uruchom program, odczekaj minutę → na stronie statystyk 1 komputer w poprzednim tygodniu, z wersją 0.8.0 i licznikami.

## 2026-12-14 — Diagnostyka: lista wszystkich skrzynek

- Raport „Napisz do supportu” przy kilku skrzynkach wypisuje wszystkie skrzynki w programie (bez maskowania — to adresy klientki), zaznacza pokazaną (sprawdzenie połączenia dotyczy tylko jej) i liczbę nieprzeczytanych, gdy jest znana. Przy jednej skrzynce raport bez zmian.
- Testy jednostkowe: 327 (2 nowe). Do sprawdzenia przy okazji na żywo: z 2 skrzynkami kliknąć „Napisz do supportu” i zajrzeć do załączonego pliku.

## 2026-12-13 — M16: kilka skrzynek — **zamknięty** (wersja 0.7.0)

### Test na żywo (2026-12-13): lista kontrolna przeszła (potwierdzenie właściciela).

### Zrobione
- **Dodaj skrzynkę:** menu pod adresem na górze → „Dodaj skrzynkę” → adres i hasło (jak przy logowaniu). Najwyżej 5 skrzynek; ta sama skrzynka drugi raz — jasny komunikat.
- **Przełączanie:** w tym samym menu lista „Skrzynki” z ✓ przy pokazanej i liczbą nieprzeczytanych przy każdej; przy adresie na górze liczba nieprzeczytanych w pozostałych skrzynkach (odświeżana co minutę). Przełączenie zapisuje pisany mail w Roboczych i pokazuje drugą skrzynkę od zera. Program pamięta wszystkie skrzynki i po ponownym uruchomieniu pokazuje ostatnią.
- **„Od:”** w nowej wiadomości (gdy skrzynek jest kilka): wybór adresu; wysyłka z tamtej skrzynki, kopia w jej Wysłanych, jej podpis. Odpowiedź i przekazanie — zawsze z pokazanej skrzynki, bez wyboru.
- **Wyloguj z tej skrzynki:** usuwa ją z programu i pokazuje następną; ostatnia — ekran logowania.
- **Zaplanowane** wychodzą ze wszystkich skrzynek, także niepokazanych.
- **Hasło przestało działać** w jednej skrzynce: pasek z „Zaloguj ponownie”, pozostałe działają dalej.
- Testy: jednostkowe 325 (11 nowych: kilka skrzynek, zapis loginów, odczyt starego formatu), e2e, scenariusze interfejsu M11–M16 w trybie produkcyjnym, M16 też w deweloperskim i ciemnym motywie. Połączenie kilku skrzynek z prawdziwym serwerem — wymaga testu na żywo.

### Lista kontrolna testu na żywo (M16) — skrzynka deweloperska + `test-aplikacji@hosther.pl` (wysyłka to operacja zapisu)
1. Po aktualizacji program nadal jest zalogowany (stary zapis loginu czytany bez wylogowania).
2. Menu pod adresem → „Dodaj skrzynkę” → `test-aplikacji@hosther.pl` i hasło: program pokazuje tę skrzynkę, w menu lista dwóch skrzynek z ✓.
3. Mail z zewnątrz do skrzynki niepokazanej: najpóźniej po ok. minucie liczba przy adresie na górze i przy tej skrzynce w menu.
4. Zacząć pisać mail, przełączyć skrzynkę: szkic jest w Roboczych pierwszej skrzynki, druga pokazuje swoje foldery.
5. Nowa wiadomość: pole „Od” z oboma adresami; wybrać drugą skrzynkę, wysłać do siebie — przychodzi od wybranego adresu, kopia w Wysłanych tamtej skrzynki, podpis tamtej skrzynki.
6. Odpowiedź na mail: bez pola „Od”, wychodzi z pokazanej skrzynki.
7. Zamknąć i otworzyć program: obie skrzynki są, pokazana ostatnia.
8. „Wyloguj z tej skrzynki”: program pokazuje drugą skrzynkę; menu bez listy skrzynek.

## 2026-12-11 — M15: miejsce w skrzynce — **zamknięty**

### Test na żywo (2026-12-13): lista kontrolna przeszła (potwierdzenie właściciela).

### Zrobione
- **Pasek zapełnienia** pod folderami: od 80% „Skrzynka się zapełnia — warto zrobić miejsce.”, od 90% „Skrzynka jest prawie pełna — gdy się zapełni, nowe wiadomości przestaną do Ciebie docierać.” i dwa przyciski: „Posprzątaj największe maile”, „Dokup miejsce”. W Ustawieniach → Moja skrzynka przyciski są zawsze (zamknięcie z niezapisanymi zmianami pyta jak dotąd).
- **„Posprzątaj największe maile”:** okno z 50 największymi wiadomościami (rozmiar, temat, nadawca, data, folder), „Zaznacz wszystkie”, licznik zaznaczonych. „Przenieś zaznaczone do Kosza”, potem pytanie „Wiadomości są w Koszu, ale nadal zajmują miejsce. Opróżnić Kosz, żeby odzyskać …?” („Nie teraz” / „Opróżnij Kosz”). Pod listą rozmiar Kosza i Spamu z „Opróżnij” (zawsze z pytaniem).
- **„Dokup miejsce”:** otwiera okno pisania z gotową wiadomością do biuro@hosther.pl („Więcej miejsca w skrzynce …”: adres, zajęte/limit, tempo przyrostu jeśli znane, proponowane GB i razem, prośba o koszt przed zmianą). Nic nie jest wysyłane bez kliknięcia „Wyślij”.
- Testy: jednostkowe 314 (15 nowych: wyliczanie GB, historia zapełnienia, treść maila, lista największych), e2e, scenariusze interfejsu M11–M15 w trybie produkcyjnym i deweloperskim, jasny i ciemny motyw. Wyszukiwanie dużych wiadomości na prawdziwym serwerze — wymaga testu na żywo.

### Lista kontrolna testu na żywo (M15) — na `test-aplikacji@hosther.pl` (przenoszenie i opróżnianie to operacje zapisu)
1. Ustawienia → Moja skrzynka: pod zapełnieniem „Posprzątaj największe maile” i „Dokup miejsce” (pod folderami pojawią się dopiero od 80%).
2. „Posprzątaj największe maile”: po kilku sekundach lista dużych wiadomości (jeśli są — warto wcześniej wysłać sobie mail z załącznikiem kilku MB); widać rozmiar Kosza i Spamu.
3. Zaznaczyć jedną → „Przenieś zaznaczone do Kosza” → pytanie o Kosz → „Nie teraz”: wiadomość jest w Koszu, nic nie usunięto na zawsze.
4. „Opróżnij Kosz” → pytanie z ostrzeżeniem → potwierdzić: Kosz pusty, zapełnienie spada (po odświeżeniu).
5. „Dokup miejsce”: okno pisania do biuro@hosther.pl z gotową treścią i proponowaną liczbą GB; „Odrzuć” — nic nie wysłano.

## 2026-12-11 — M14: komunikaty od Hosther i automatyczny sygnał „serwer nie odpowiada” — **zamknięty**

### Test na żywo (2026-12-11): komunikat z pliku na GitHubie pojawia się w programie (potwierdzenie właściciela).

### Zrobione
- **Komunikaty od Hosther:** pasek nad listą maili — czerwony „Awaria”, żółty „Planowane prace”, zwykły „Nowość” / „Oferta Hosther” — z „×” (zamyka na dobre; zmieniona treść pokazuje się znowu) i opcjonalnym „Więcej” (strona na hosther.pl). Awarie widać też na ekranie logowania. Nowa oferta najwyżej raz na 30 dni. Komunikat z `do:` znika sam o tej godzinie.
- Źródło: plik `komunikat.txt` w osobnym, publicznym repozytorium `JRHosther/hosther-komunikaty` (instrukcja w jego README). Program czyta go co 5 minut i po wybudzeniu komputera. Repozytorium założone 2026-12-11 (publiczne, kopia lokalna w `Desktop/hosther-komunikaty`); plik dostępny bez logowania pod adresem, który czyta program.
- **Automatyczny sygnał:** gdy połączenie z serwerem zniknie na ponad minutę (albo logowanie się nie uda z powodu sieci), program sprawdza, czy internet działa i czy serwer w ogóle odpowiada. Jeśli internet jest, a serwer milczy: „Serwer poczty Hosther chwilowo nie odpowiada. To nie jest problem z Twoim komputerem ani internetem — Twoje wiadomości są bezpieczne. Program połączy się sam, gdy serwer wróci.” Znika sam po powrocie połączenia.
- Testy: jednostkowe 299 (26 nowych: format pliku, daty, linki, oferty, sygnał), e2e, scenariusze interfejsu M11–M14 w trybie produkcyjnym i deweloperskim, jasny i ciemny motyw. Pobieranie pliku z GitHuba i sprawdzanie portów — tylko testami jednostkowymi logiki; wymaga testu na żywo.

### Lista kontrolna testu na żywo (M14)
1. W `komunikat.txt` dopisać `rodzaj: nowość` + `treść: Test`, zapisać. Po 5–10 minutach (albo po ponownym uruchomieniu programu) pasek „Nowość Test” nad listą maili; „×” go zamyka, po ponownym uruchomieniu nie wraca.
2. Zmienić na `rodzaj: awaria` + inną treść: czerwony pasek w programie; po wylogowaniu widać go też na ekranie logowania.
3. Dopisać `link: https://hosther.pl` → przycisk „Więcej” otwiera stronę w przeglądarce. Skasować komunikaty i zapisać → paski znikają (po 5–10 minutach).
4. Automatyczny sygnał (bez dotykania serwera): wyłączyć Wi-Fi na 2 minuty → tylko zwykły żółty pasek „Brak połączenia… łączę ponownie” (bez „serwer nie odpowiada”, bo nie ma internetu); po włączeniu znika. Prawdziwej awarii serwera nie symulujemy.

## 2026-12-11 — M13: przypomnienie o braku odpowiedzi, urlop jednym przyciskiem, kreator stopki — **zamknięty**

### Test na żywo (2026-12-11): wszystkie punkty działają (potwierdzenie właściciela).
### Zrobione
- **„Przypomnij mi, jeśli nikt nie odpowie”:** w oknie pisania (nad przyciskami) pole do zaznaczenia, domyślnie odznaczone, z wyborem „w ciągu 1 dnia / 3 dni / 7 dni” (domyślnie 3). Działa też z „Wyślij później” i w szkicach. Program pilnuje wiadomości, gdy jest włączony (po zalogowaniu, przy nowej poczcie i co 15 minut): odpowiedź w Odebranych (powiązana z wątkiem albo od odbiorcy z tym samym tematem) kończy pilnowanie; automatyczne odpowiedzi „jestem na urlopie” się nie liczą. Po terminie pytanie: „Nikt nie odpowiedział na wiadomość „…” do …, wysłaną 8 grudnia. Napisać ponownie?” — **Napisz ponownie** (odpowiedź na wysłaną wiadomość, w tym samym wątku), **Nie przypominaj**, **Później** (zapyta przy następnym uruchomieniu). W wysłanej wiadomości pasek „Jeśli nikt nie odpowie, program przypomni Ci o tej wiadomości 14 grudnia.” z „Nie przypominaj”. Przypomnienie, na które nikt nie zareagował, znika po 30 dniach.
- **Urlop jednym przyciskiem:** menu konta → **„Jadę na urlop…”**: daty od (dziś) – do, gotowy tekst do podglądu (można go zmienić), przycisk „Włącz automatyczną odpowiedź”. Gdy odpowiedź działa, pod górnym paskiem pasek „Automatyczna odpowiedź jest włączona do 21 grudnia (włącznie).” z **Wyłącz** i **Zmień** (pełne ustawienia w „Moja skrzynka”, jak dotąd).
- **Kreator stopki:** Ustawienia → Pisanie → **„Utwórz stopkę z kreatora”**: imię i nazwisko (wpisane z ustawień), stanowisko, nazwa firmy, telefon, strona internetowa, adres e-mail, adres, logo — każde pole opcjonalne; podgląd na żywo; „Wstaw stopkę” zastępuje podpis (zapis po „Zapisz”). Stopka jest zwykłym tekstem z logo (bez tabelek), więc wygląda tak samo w każdym programie pocztowym i można ją potem poprawić w edytorze.
- Kalendarz usunięty z planu (decyzja właściciela 2026-12-11).
- Testy: jednostkowe 273, e2e, scenariusze interfejsu M11 + M12 + M13 w trybie produkcyjnym i deweloperskim, jasny i ciemny motyw. Część serwerowa (wykrywanie odpowiedzi, odszukanie wysłanej wiadomości, zapis autoodpowiedzi z okienka urlopu) sprawdzona tylko testami jednostkowymi — wymaga testu na żywo.

### Lista kontrolna testu na żywo (M13) — na `test-aplikacji@hosther.pl`
1. Napisz do siebie na inny adres (np. prywatny), zaznacz „Przypomnij mi… w ciągu 1 dnia”, wyślij. W Wysłanych pasek „…program przypomni Ci…”.
2. Odpowiedz z prywatnej skrzynki → po chwili pasek w wysłanej wiadomości znika (nie będzie przypomnienia).
3. Drugą taką wiadomość zostaw bez odpowiedzi. Żeby nie czekać dnia: zamknij program, w pliku `reminders.json` (folder danych programu) zmień `dueAt` na wczorajszą datę, uruchom program → pytanie „Nikt nie odpowiedział…”; „Napisz ponownie” otwiera odpowiedź do tej samej osoby.
4. Menu konta → „Jadę na urlop…” → do pojutrza → „Włącz” → pasek „włączona do …”; w panelu Pleska autoresponder włączony. Mail z prywatnego adresu dostaje odpowiedź. „Wyłącz” na pasku → w panelu wyłączony.
5. Ustawienia → Pisanie → „Utwórz stopkę z kreatora” → wypełnij kilka pól i dodaj logo → „Wstaw stopkę” → „Zapisz”. Wyślij wiadomość do siebie (Gmail): stopka z logo widoczna od razu, link do strony działa.


## 2026-12-10 — M12: faktury do osobnego folderu i „Wyślij później” — **zamknięty**

### Test na żywo (2026-12-10): odkładanie faktur i „Wyślij później” działają (potwierdzenie właściciela).
### Zrobione
- **Faktury:** nowa poczta w Odebranych, która wygląda na fakturę (załącznik PDF/XML i słowo „faktura”, „FV”, „rachunek”, „invoice” w temacie lub nazwie pliku; albo mail z systemu do faktur — Fakturownia, iFirma, wFirma, inFakt… — ze słowem w temacie), trafia do folderu **Faktury** (program sam go zakłada) i dostaje komunikat „Przeniesiono 1 fakturę…”. Nie są ruszane: odpowiedzi („Re:”, „Odp:”), prośby o fakturę, poczta własna i podejrzana (z ostrzeżeniem M11).
- W otwartej fakturze pasek „Program odłożył tę wiadomość do folderu Faktury” z przyciskiem **„To nie faktura”** — wiadomość wraca do Odebranych, a poczta od tego nadawcy nie jest już odkładana. Wiadomość przeniesiona z powrotem ręcznie też nie jest odkładana drugi raz (znacznik na serwerze).
- **Jednorazowe pytanie** przy pierwszym uruchomieniu: „W Odebranych jest 37 faktur. Przenieść je do folderu Faktury?” („Przenieś” / „Nie, zostaw”); sprawdzanych jest najwyżej 3000 najnowszych wiadomości.
- **Przełącznik** w Ustawieniach → Ogólne: „Odkładaj faktury do folderu Faktury” (domyślnie włączony).
- Działa tylko, gdy program jest włączony (przy nowej poczcie i przy starcie).
- **Wyślij później:** obok „Wyślij” przycisk „Wyślij później ▾”: „Jutro rano, 8:00”, „W poniedziałek rano, 8:00”, „Wybierz dzień i godzinę” (od minuty do roku naprzód). Przed zaplanowaniem te same sprawdzenia co przy wysyłce (literówki, temat, załącznik). Wiadomość czeka w folderze **Zaplanowane** na serwerze; po otwarciu pasek „Zaplanowana wysyłka: …” z przyciskami „Wyślij teraz” i „Anuluj wysyłkę” (wiadomość wraca do Roboczych do poprawienia).
- Program sprawdza folder co 30 s i po wybudzeniu komputera. Jeśli termin minął więcej niż 10 minut temu (komputer był wyłączony), pyta: „… miała zostać wysłana …, ale program był wtedy wyłączony. Wysłać ją teraz?” („Wyślij teraz” / „Otwórz”). Wysłana trafia do Wysłanych; nieudana wraca do Zaplanowanych z komunikatem.
- Zamykanie okna przy czekających wiadomościach: „Masz 2 zaplanowane wiadomości…” („Nie zamykaj” / „Zamknij mimo to”).
- Przy okazji naprawiony błąd: kliknięcie „Napisz” w trakcie wysyłania poprzedniej wiadomości mogło zapisać dodatkowy szkic i zamknąć nowe okno pisania.
- Testy: jednostkowe 258, e2e, scenariusze interfejsu M11 + M12 (12 kroków) w trybie produkcyjnym i deweloperskim, jasny i ciemny motyw. Część serwerowa (przenoszenie, folder Zaplanowane, wysyłka o czasie) sprawdzona tylko testami jednostkowymi — wymaga testu na żywo.

### Lista kontrolna testu na żywo (M12) — operacje zapisu na serwerze, na `test-aplikacji@hosther.pl`
1. Pierwsze uruchomienie: jeśli w Odebranych są faktury — pytanie o przeniesienie; „Przenieś” → pojawia się folder Faktury z fakturami (także w webmailu).
2. Wysłać na skrzynkę testową maila z PDF-em i tematem „Faktura 1/2026” → po chwili jest w Fakturach, komunikat na dole.
3. Wysłać maila „Oferta” z PDF-em → zostaje w Odebranych.
4. Otworzyć fakturę → „To nie faktura” → wraca do Odebranych; drugi mail od tego nadawcy z „Faktura” zostaje w Odebranych.
5. Napisać wiadomość do siebie → „Wyślij później” → „Wybierz dzień i godzinę” za 3 minuty → jest w Zaplanowanych → po czasie przychodzi i trafia do Wysłanych.
6. Zaplanować wiadomość, zamknąć okno → ostrzeżenie; „Zamknij mimo to”; uruchomić program po terminie (+10 min) → pytanie „Wysłać ją teraz?”.
7. „Anuluj wysyłkę” → wiadomość w Roboczych, da się otworzyć i wysłać.
8. Ustawienia → wyłączyć „Odkładaj faktury” → nowa faktura zostaje w Odebranych.


## 2026-12-10 — M11: ochrona przed wpadkami — czeka na test na żywo
### Zrobione
- **Ostrzeżenie przed fałszywym mailem:** czerwony pasek „Uwaga, ten mail może być fałszywy” albo żółty „Zachowaj ostrożność” nad wiadomością, z powodami (najwyżej 3) i radą, oraz przycisk „Przenieś do spamu”. Znak ⚠ na liście (tylko na podstawie nadawcy). Sygnały: nazwa banku/kuriera/urzędu/serwisu (~55 marek, `brands.ts`) wysłana z obcej domeny, domena łudząco podobna do prawdziwej, znaki udające litery (punycode), link podpisany innym adresem niż prowadzi, link na sam adres IP, skracacze linków, „odpowiedz do” w innej domenie, nieudana weryfikacja nadawcy (DKIM/SPF/DMARC przez bibliotekę mailauth, limit 4 s). Program nigdy nie pisze, że mail jest bezpieczny. Przy groźnym mailu nie ma „Zawsze pokazuj obrazki od…” ani „Dodaj do kontaktów”.
- **Literówki w adresie odbiorcy:** adres podobny do znanego (kontakty, adresy, na które się pisało, nadawcy odebranej poczty — zapamiętywani lokalnie, zaszyfrowani) albo do popularnej domeny (gmial.com, wp.ppl, gmail.con) jest pomarańczowy z ⚠; przy wysyłce okienko „Czy chodziło o …?” z przyciskami „Popraw” (poprawia i wraca do wiadomości), „Wyślij mimo to”, „Wróć”. Całkiem nowy adres dostaje tylko znacznik „nowy”.
- **Więcej zwrotów o załączniku:** „dołączam”, „przesyłam/wysyłam/przekazuję fakturę, skan, zdjęcia, umowę, ofertę…”, „w pliku”, „w PDF”, „skan”, „enclosed”. Zaproszenia typu „Dołącz do nas” nie są liczone.
- **Menu konta:** kliknięcie adresu na górnym pasku → Zmień hasło, Automatyczna odpowiedź (urlop), Moja skrzynka, Wyloguj (osobny przycisk „Wyloguj” zniknął z paska). Okno otwiera się od razu we właściwym miejscu.
- Testy: jednostkowe 224, e2e, scenariusz interfejsu (16 kroków) w trybie produkcyjnym i deweloperskim, jasny i ciemny motyw.

### Lista kontrolna testu na żywo (M11)
1. Lista i otwarta wiadomość z prawdziwej skrzynki: zwykłe maile (faktury, newslettery, poczta od współpracowników) **bez** ostrzeżenia — najważniejsze, żeby nie było fałszywych alarmów.
2. Mail ze spamu/phishingu (jeśli jakiś jest w skrzynce): czy pojawia się ostrzeżenie i czy powody są zrozumiałe.
3. Nowa wiadomość, Do: adres znanej osoby z literówką (np. jedna litera zamieniona) — pomarańczowy adres, przy „Wyślij” pytanie „Czy chodziło o …?”; „Popraw” poprawia. **Nie wysyłać** — po teście „Odrzuć”.
4. Nowa wiadomość, Do: `ktos@gmial.com` — podpowiedź `gmail.com`; całkiem nowy adres — znacznik „nowy”.
5. Treść „Przesyłam fakturę” bez załącznika → przy „Wyślij” pytanie o załącznik.
6. Menu pod adresem konta: każda z czterech pozycji robi to, co mówi.


## 2026-12-03 — Pilotaż u pierwszej klientki: poprawka połączenia
- Instalacja: Windows 11 z Inteligentną kontrolą aplikacji zablokował niepodpisany instalator (brak „Uruchom mimo to”); klientka wyłączyła tę funkcję (decyzja po stronie klienta, nieodwracalna bez reinstalacji Windows). **Podpis kodu (Azure Artifact Signing) — pilne przed kolejnymi klientami.**
- Logowanie: sieć firmowa nie przepuszczała `serwer.hosther.pl:993` (timeout), Outlook działał z `hotelmaraton.pl:993`. Poprawka: łączenie przez domenę klienta, gdy prowadzi do serwera Hosther (patrz decisions.md), + test nazw i portów w raporcie diagnostycznym. Backend podaje adresy IP serwera.
- Do zrobienia: podmiana `app.cjs` na serwerze, nowy instalator dla klientki, test u klientki.

## 2026-11-30 — Wygląd Hosther + instalator (wersja beta do prezentacji) — czeka na ocenę właściciela

### Zrobione
- **Wygląd jak hosther.pl:** malinowy `#a3305a` (przyciski, akcenty), śliwkowy tekst `#2b1d2c`, pudrowo-kremowe tła (`#f7e4ea` → `#f3e8e0`), font **Plus Jakarta Sans** (wbudowany, licencja OFL, działa bez internetu), mocne zaokrąglenia (przyciski-pigułki, karty 20–24 px), delikatne cienie w odcieniu malinowym. Charakter: nowocześnie, lekko, kobieco.
- **Jasny i ciemny motyw:** Ustawienia → Ogólne → **Wygląd: Jak w systemie / Jasny / Ciemny**. Ustawienie programu (nie konta) — działa też na ekranie logowania, okno od razu maluje się we właściwych kolorach. Treść maili zawsze na białym tle (maile są projektowane pod jasne tło); w ciemnym motywie w zaokrąglonej ramce.
- **Logo:** sygnet z `docs/brand` (kwadrat z „H”) w kolorze marki + napis „Hosther Mail” — na górnym pasku i na ekranie logowania. **Ikona programu** (`build/icon.png`): malinowy zaokrąglony kwadrat z białym „H”.
- **Instalator Windows:** `npm run dist:win` → `release\Hosther-Mail-Setup-0.1.0.exe` (~125 MB). Jedno kliknięcie, bez uprawnień administratora, skrót na pulpicie i w menu Start, po polsku; odinstalowanie w „Aplikacje”. Dane (logowanie, kontakty) nie są kasowane przy odinstalowaniu.
- Przy okazji: Vite nie wkleja już małych plików (fontów) jako `data:` — ścisłe CSP by je blokowało.
- Testy: 171 jednostkowych + wszystkie scenariusze interfejsu w trybie produkcyjnym i deweloperskim (bez błędów konsoli), e2e, uruchomienie zainstalowanej wersji na osobnym profilu.

### Uwagi do prezentacji
- Instalator **nie jest podpisany** — Windows pokaże „System Windows ochronił komputer”: **Więcej informacji → Uruchom mimo to**. Do pilotażu z klientami potrzebny certyfikat do podpisywania kodu.
- Zainstalowany program i `npm run dev` używają tego samego profilu (to samo logowanie). **Nie uruchamiaj obu naraz** — drugi tylko przełączy na okno pierwszego.

### Lista kontrolna oceny (wygląd + instalator)
1. Zamknij `npm run dev`, uruchom `release\Hosther-Mail-Setup-0.1.0.exe` (ostrzeżenie SmartScreen jak wyżej) — program się instaluje i otwiera, ikona na pulpicie.
2. Ekran logowania / skrzynka w stylu Hosther, logowanie zapamiętane.
3. Ustawienia → Ogólne → Wygląd: Ciemny, potem Jasny, potem Jak w systemie — cały program się przełącza; po ponownym uruchomieniu zostaje.
4. Przejrzyj: lista, czytanie maila, pisanie, kontakty, ustawienia (w obu motywach) — zanotuj, co zmienić.

### Budowanie w chmurze (2026-11-30)
- Repozytorium prywatne: https://github.com/JRHosther/hosther-mail. Instalatory Windows i macOS buduje GitHub: **Actions → Instalatory → Run workflow** (albo znacznik `v*`), pliki w sekcji **Artifacts** uruchomienia (30 dni).
- macOS: pierwsze otwarcie przez **Ustawienia systemowe → Prywatność i ochrona → „Otwórz mimo to”** (brak konta Apple Developer). Program nie był jeszcze testowany na prawdziwym Macu.

### Otwarte
- Podpis kodu (certyfikat) i automatyczne aktualizacje (electron-updater + miejsce na nowe wersje, np. na api.hosther.pl) — przed pilotażem.

## 2026-11-30 — M9b: automatyczna odpowiedź i przekierowanie — **zamknięty**

### Zrobione
- **Ustawienia → Moja skrzynka** w czterech częściach: zapełnienie skrzynki, automatyczna odpowiedź, przekierowanie, zmiana hasła. Każda część zapisuje się własnym przyciskiem; na tej zakładce dolny pasek ma tylko „Zamknij”, a zamknięcie z niezapisanymi zmianami pyta; przełączanie zakładek nie gubi wpisanych zmian.
- **Automatyczna odpowiedź:** włącz/wyłącz, treść (zwykły tekst, do 4000 znaków), „Ostatni dzień wysyłania odpowiedzi” (opcjonalnie) — program wysyła Pleskowi dzień później, bo Plesk przestaje odpowiadać wieczorem dnia przed swoją datą. **„Wstaw tekst o urlopie”**: daty od–do → gotowa treść „…z powodu urlopu nie będzie mnie w pracy od … do …” + ustawiony ostatni dzień + włączenie. Plesk nie ma daty początku — przy dacie „od” w przyszłości program mówi, że odpowiedź działa od zapisania.
- **Przekierowanie:** lista do 5 adresów (dodawanie Enterem lub „Dodaj”, usuwanie), kopia zawsze zostaje w skrzynce; odrzucane: własny adres, niepoprawny, duplikat; informacja o spamie przy adresach w innych domenach; **zapis wymaga ponownego wpisania hasła** (porównywane w programie, błędne nie idzie na serwer).
- **Backend:** `POST /v1/mailbox/settings`, `/v1/mailbox/autoresponder`, `/v1/mailbox/forwarding`; każde wywołanie sprawdza hasło skrzynki; każda zmiana jest odczytywana z powrotem i musi się zgadzać z żądaną; pozostałe ustawienia porównywane przed i po; po zmianie sprawdzane, że hasło nadal działa. Dokumentacja Pleska podaje dwie pisownie pola daty — przy błędzie schematu (który niczego nie zmienia) backend raz próbuje drugiej i ją zapamiętuje; jeśli Plesk dopisuje adresy przekierowania zamiast zastąpić listę, backend usuwa nadmiarowe.
- **Poprawka przy okazji (od M3):** Tab/Enter z pola „Temat” przenosił fokus do edytora dopiero w następnej klatce — szybko wpisane znaki mogły trafić do tematu. Scenariusz w trybie deweloperskim to wychwycił; teraz fokus przechodzi od razu.
- Testy: backend 30 (atrapa Pleska z obiema pisowniami daty i dopisywaniem przekierowań), program 171 + scenariusze interfejsu (nowy: 10 kroków „Moja skrzynka”; wszystkie wcześniejsze) w trybie produkcyjnym i deweloperskim — bez błędów konsoli; e2e bez sieci.

### Test na żywo (2026-11-30): wszystkie 8 punktów działa — backend podmieniony; automatyczna odpowiedź (z datą końca) i przekierowanie zapisują się w Plesku, hasło i poczta bez zmian.

### Na serwerze
Menedżer plików api.hosther.pl: podmień `hosther-api/app.cjs` na `C:\Users\ryste\Desktop\hosther-api\dist\app.cjs` → Node.js → **Uruchom ponownie aplikację**. Zmienne środowiskowe bez zmian.

### Lista kontrolna testu na żywo (M9b) — na `test-aplikacji@hosther.pl`
1. Zaloguj się na `test-aplikacji@hosther.pl` → Ustawienia → Moja skrzynka: widać zapełnienie, automatyczna odpowiedź wyłączona, przekierowanie wyłączone (albo to, co ustawione w panelu).
2. „Wstaw tekst o urlopie”: od dziś do pojutrza → „Wstaw tekst” → „Zapisz automatyczną odpowiedź” → komunikat „włączona do … (włącznie)”. W panelu Pleska autoresponder włączony z tą treścią (data końca w panelu = dzień później — tak działa Plesk).
3. Wyślij maila z innego adresu (np. prywatnego) na skrzynkę testową → przychodzi automatyczna odpowiedź z tą treścią.
4. Wyłącz i zapisz → w panelu autoresponder wyłączony.
5. Przekierowanie: dodaj swój prywatny adres → wpisz hasło → „Zapisz przekierowanie”. W panelu przekierowanie włączone; mail wysłany na skrzynkę testową trafia i tam, i na prywatny adres.
6. Usuń adres → hasło → zapisz → w panelu przekierowanie wyłączone.
7. Po wszystkim: program dalej odbiera pocztę, webmail przyjmuje hasło (zmiany nie ruszyły hasła).
8. Zmień coś bez zapisu i kliknij „Zamknij” → pytanie o niezapisane zmiany.

## 2026-11-28 — M9a: backend Hosther, rozpoznawanie domen, zmiana hasła — **zamknięty**

### Zrobione
- **Backend `hosther-api`** (osobne repozytorium: `C:\Users\ryste\Desktop\hosther-api`), Node + TypeScript, jeden plik `dist/app.cjs` do wgrania w Plesku (Node.js Toolkit, osobna subskrypcja `api.hosther.pl`):
  - `GET /v1/resolve?domain=` — lista domen z Pleska (domeny główne subskrypcji + dodatkowe), odświeżana co 10 min;
  - `POST /v1/mailbox/password` — obecne hasło sprawdzane logowaniem IMAP, zmiana przez XML API Pleska tylko dla tej skrzynki; porównanie ustawień skrzynki przed i po (przekierowania, aliasy, autoresponder);
  - własne limity prób (fail2ban ufa logowaniom z serwera), dziennik bez haseł, tylko JSON, bez CORS;
  - 17 testów na atrapach Pleska i IMAP; instrukcja: `hosther-api/docs/INSTALACJA.md`.
- **Program:**
  - rozpoznawanie serwera przez `https://api.hosther.pl` (domeny z polskimi znakami jako punycode); wbudowana lista dozwolonych serwerów (`serwer.hosther.pl`) — odpowiedź spoza listy jest ignorowana; gdy usługa nie odpowiada, program łączy się z jedynym serwerem Hosther;
  - start z zapisanym kontem bez czekania na sieć;
  - mapa `MAIN_VITE_SERVER_MAP` usunięta (linię w swoim `.env` możesz skasować);
  - **Ustawienia → Moja skrzynka → Zmień hasło**: obecne / nowe / powtórz, zasady hasła „Silne” z Pleska sprawdzane od razu, obecne hasło porównywane lokalnie (błędne nie trafia na serwer); po zmianie program zapisuje nowe hasło i łączy się na nowo;
  - komunikaty: za słabe, takie samo, różne, złe obecne, za dużo prób, usługa niedostępna (z przyciskiem supportu);
  - diagnostyka supportu pokazuje, czy usługa rozpoznawania odpowiada.
- Testy programu: 164 jednostkowe + scenariusze interfejsu (zmiana hasła i wszystkie wcześniejsze) w trybie produkcyjnym i deweloperskim — bez błędów konsoli; e2e bez połączeń sieciowych.
- **Uwaga (2026-11-28):** zanim test e2e został poprawiony, dwa jego uruchomienia wykonały po jednej nieudanej próbie logowania na `serwer.hosther.pl` (adres `jan@nie-hosther.example`) — w limicie 1–2 prób, ale nieplanowane. Test już nie łączy się z siecią.
- Do czasu instalacji backendu program działa jak dotąd (zapas: `serwer.hosther.pl`), tylko zmiana hasła pokaże „Nie możemy teraz zmienić hasła…”. Przy wpisaniu adresu w obcej domenie program spróbuje logowania na serwerze Hosther (komunikat o złym haśle zamiast „nieobsługiwany”) — po instalacji backendu znów będzie „nie jest obsługiwany przez Hosther”.

### Instalacja (2026-11-30): wykonana — `api.hosther.pl` jako osobna subskrypcja, Node.js 22. Poprawka po drodze: panel Pleska ma certyfikat na `panel.hosther.pl`, więc backend dostał zmienną `PLESK_TLS_HOSTNAME`.

### Test na żywo (2026-11-30): wszystko działa — m.in. zmiana hasła nie skasowała przekierowania/aliasu (potwierdzone w panelu).

### Instalacja (według `hosther-api/docs/INSTALACJA.md`)
Subskrypcja `api.hosther.pl` + Let's Encrypt → wgranie `app.cjs` → Node.js → klucz `secret_key` dla 127.0.0.1 → zmienne środowiskowe → sprawdzenie 3 adresów w przeglądarce → fail2ban (tylko sprawdzenie).

### Lista kontrolna testu na żywo (M9a)
1. Po instalacji: `https://api.hosther.pl/v1/health`, `…/v1/resolve?domain=hosther.pl`, `…/v1/resolve?domain=gmail.com` dają odpowiedzi z instrukcji.
2. Program: wyloguj się i zaloguj na `test-aplikacji@hosther.pl` — logowanie działa.
3. Ekran logowania: `jan@gmail.com` + dowolne hasło → „Ten adres nie jest obsługiwany przez Hosther”.
4. Przed zmianą hasła w panelu Pleska ustaw dla `test-aplikacji@hosther.pl` jakieś przekierowanie lub alias (żeby sprawdzić, że zmiana hasła ich nie kasuje).
5. Ustawienia → Moja skrzynka: zmień hasło → „Hasło zmienione”; poczta w programie działa dalej; webmail przyjmuje nowe hasło; w panelu przekierowanie/alias z punktu 4 nadal jest.
6. Zamknij i uruchom program ponownie — loguje się sam (nowe hasło zapisane).
7. Złe obecne hasło → „Obecne hasło jest nieprawidłowe” (bez próby na serwerze).
8. Zmień hasło z powrotem na poprzednie; usuń przekierowanie/alias z punktu 4.

## 2026-11-27 — M8: support z diagnostyką — **zamknięty**

### Zrobione
- „Napisz do supportu Hosther” (górny pasek, ekran logowania, a także przy każdym komunikacie błędu i powiadomieniu, które odsyła do supportu) przygotowuje diagnostykę: najpierw okienko „Sprawdzamy połączenie…”, najwyżej ok. 10 s.
- **Zalogowany i skrzynka działa:** otwiera się okno pisania do biuro@hosther.pl, temat „Pomoc: Hosther Mail”, z załącznikiem `diagnostyka-hosther-mail.txt` i notką z „Zobacz, co wysyłamy”. Kursor stoi w treści.
- **Niezalogowany albo skrzynka nie działa** (logowanie IMAP lub SMTP się nie udaje): okienko z „Napisz e-mail” (domyślny program pocztowy, krótkie podsumowanie wpisane w treść), „Zapisz diagnostykę na dysku” (do Pobranych) i „Zobacz, co wysyłamy”. Na ekranie logowania brany jest wpisany adres: raport sprawdza, czy domena jest obsługiwana i czy serwer odpowiada z ważnym certyfikatem (bez hasła).
- Raport: wersja programu i systemu, internet, konto i serwer, sprawdzenie połączenia na żywo (nowe logowanie IMAP i SMTP, niezależne od działającej sesji — nieudane nie wylogowuje), funkcje serwera (IDLE, MOVE, UIDPLUS, QUOTA), zapełnienie, ustawienia w skrócie (bez treści podpisu), 10 ostatnich kodów błędów, 300 ostatnich linii dziennika.
- Prywatność: bez haseł (usuwane dwukrotnie), bez treści maili; adresy innych osób zamaskowane (`j***@f***.pl`), zostaje adres konta i supportu; ścieżki z nazwą użytkownika Windows zamienione na `~`.
- Adres supportu wpisany w program na stałe; ustawienie `MAIN_VITE_SUPPORT_EMAIL` usunięte z `.env.example` (w swoim `.env` możesz je skasować, nie przeszkadza).
- Testy: 158 jednostkowych (nowe: maskowanie adresów, brak hasła, ukrywanie ścieżek także w zapisie JSON — test wyłapał ten błąd, skład raportu i podsumowania) + scenariusze interfejsu (support: zalogowany / skrzynka nie działa / ekran logowania; regresja pisania, wyszukiwania, porządkowania, kontaktów, personalizacji) w trybie produkcyjnym i deweloperskim — bez błędów konsoli. Prawdziwe sprawdzanie połączenia nie było uruchamiane przez asystenta (wymaga Twojego logowania) — sprawdzi je test na żywo.

### Test na żywo (2026-11-27): wszystkie 4 punkty działają

### Lista kontrolna testu na żywo (M8)
1. Zalogowany: „Napisz do supportu Hosther” na górnym pasku — po kilku sekundach okno pisania do biuro@hosther.pl z załącznikiem; „Zobacz, co wysyłamy” pokazuje raport: oba sprawdzenia „działa”, zapełnienie, brak hasła.
2. Wyślij tę wiadomość (**trafi naprawdę na biuro@hosther.pl** — jeśli wolisz, zmień adresata na swój) i otwórz załącznik u odbiorcy: polskie znaki czytelne, adresy innych osób zamaskowane.
3. Wyloguj się, wpisz adres (bez logowania) i kliknij „Napisz do supportu Hosther” na dole — okienko „Bez zalogowania…”; „Napisz e-mail” otwiera Twój program pocztowy z podsumowaniem; „Zapisz diagnostykę na dysku” zapisuje plik; w raporcie „Serwer serwer.hosther.pl: działa”.
4. Ekran logowania z adresem w nieobsługiwanej domenie (np. jan@gmail.com) → support: w raporcie „Domena obsługiwana przez Hosther: NIE”.

## 2026-11-27 — M7: personalizacja — **zamknięty**

### Zrobione
- Ustawienia w czterech zakładkach: Ogólne, Pisanie, Szablony, Zaufani nadawcy.
- Wielkość tekstu w programie (normalna / duża / bardzo duża) — skaluje całe okno, stosowana przy starcie.
- Kolory przeniesione na tokeny (zmienne CSS na początku arkusza) — fundament pod wygląd Hosther; ciemny motyw przeniesiony do etapu wyglądu Hosther (decyzja właściciela).
- Domyślna czcionka (Arial, Verdana, Tahoma, Georgia, Times New Roman, Courier New) i rozmiar (12–18 px) — w edytorze i w wysłanej wiadomości (tekst i podpis; cytat zachowuje wygląd oryginału).
- Stopka: tryb prosty z „Wstaw obrazek” (logo z dysku, do ~300 KB, sprawdzany typ pliku) albo kod HTML z bezpiecznym podglądem; obrazki z internetu w stopce HTML pobierane raz i wbudowywane (https, ≤300 KB).
- Podpis pokazywany pod treścią jako podgląd, z „Dołącz podpis”; doklejany przy wysyłce; poprawnie zapisywany i odzyskiwany w szkicach.
- Zaufani nadawcy: „Zawsze pokazuj od …” na pasku zablokowanych obrazków; lista z usuwaniem w Ustawieniach; zaszyfrowana razem z kontaktami.
- Szablony odpowiedzi: tworzenie w Ustawieniach, „Wstaw szablon…” w oknie pisania.
- Testy: 148 jednostkowych (m.in. wbudowywanie i odrzucanie obrazków w stopce, oczyszczanie stopki z tabelkami, rozdzielanie podpisu w szkicach, walidacja ustawień, zaufani nadawcy) + scenariusze interfejsu (personalizacja, pisanie, kontakty, porządkowanie, wyszukiwanie) w trybie produkcyjnym i deweloperskim — bez błędów konsoli.

### Test na żywo (2026-11-27): wszystkie 7 punktów działa

### Lista kontrolna testu na żywo (M7)
1. Ustawienia → Ogólne: „Duża” wielkość tekstu — całe okno się powiększa i zostaje po ponownym uruchomieniu.
2. Ustawienia → Pisanie: wybierz czcionkę i rozmiar; napisz wiadomość do siebie (Gmail) — tekst ma tę czcionkę u odbiorcy.
3. Podpis prosty z logo („Wstaw obrazek”) — logo widać u odbiorcy od razu, bez „Pokaż obrazki”.
4. Podpis HTML: wklej gotową stopkę (np. z tabelką i logo z adresu https) — podgląd w Ustawieniach, poprawny wygląd u odbiorcy (Gmail, jeśli możesz także Outlook).
5. W oknie pisania odznacz „Dołącz podpis” — wiadomość idzie bez podpisu; szkic zamknięty i otwarty z Roboczych pamięta ten wybór.
6. Szablon: utwórz w Ustawieniach, wstaw w oknie pisania.
7. Newsletter z obrazkami: „Zawsze pokazuj od …” — kolejny mail od tego nadawcy pokazuje obrazki od razu; usuń nadawcę z listy w Ustawieniach.


## 2026-11-27 — M6: kontakty — **zamknięty**

### Zrobione
- Podpowiadanie w polach Do / DW / UDW: kontakty (wszystkie ich adresy), grupy (wstawiają wszystkich członków jako osobne adresy), zebrane adresy wg częstości i świeżości; bez polskich znaków i wielkości liter; strzałki, Enter, Tab, Esc, klik. Pełny wpisany adres zostaje taki, jak wpisany.
- Zebrane adresy: każdy odbiorca udanej wysyłki trafia do „Zebrane adresy” z licznikiem; adresy z kontaktów nie są dublowane; „Dodaj do kontaktów” / „Usuń”.
- Ekran „Kontakty” (przycisk na górnym pasku): Wszystkie / Zebrane / grupy (nowa, zmiana nazwy, usuwanie), wyszukiwanie, formularz (imię i nazwisko, do 3 adresów, telefon, firma, notatka, grupy), usuwanie z pytaniem, „Napisz” do kontaktu.
- „+ Dodaj do kontaktów” przy nadawcy otwartej wiadomości (bez duplikatów).
- Przechowywanie: lokalnie, osobno dla konta, zaszyfrowane `safeStorage`; nieczytelny plik jest odkładany na bok, nigdy nadpisywany.
- Testy: jednostkowe kontaktów (ranking, polskie znaki, grupy, zbieranie, szyfrowany zapis, nieczytelny plik) + scenariusz interfejsu 14 kroków w trybie produkcyjnym i deweloperskim + regresja porządkowania i wyszukiwania — bez błędów konsoli.

### Test na żywo (2026-11-27): wszystkie 5 punktów działa

### Lista kontrolna testu na żywo (M6)
1. Dodaj 2–3 kontakty i grupę; wpisz w „Do” fragment imienia (np. bez polskich znaków) — kontakt się podpowiada.
2. Wpisz nazwę grupy — wstawia wszystkie adresy z grupy.
3. Wyślij wiadomość na nowy adres — pojawia się w „Zebrane adresy” i podpowiada się przy kolejnym pisaniu.
4. W otwartej wiadomości „+ Dodaj do kontaktów” przy nadawcy.
5. Zamknij i uruchom aplikację ponownie — kontakty, grupy i zebrane adresy są na miejscu.

## 2026-11-27 — M5: porządkowanie poczty — **zamknięty**

### Zrobione
- Przy otwartej wiadomości: Usuń (do Kosza; w Koszu/Spamie „Usuń na zawsze” z pytaniem), Przenieś do… (lista folderów), Oznacz jako nieprzeczytane, Ważne (★ na liście), To spam / To nie spam.
- Przeciąganie wiadomości z listy na folder; klawisz Delete na wiadomości.
- „Opróżnij Kosz” / „Opróżnij Spam” z pytaniem i liczbą wiadomości.
- Foldery: „+ Nowy folder”, menu ⋯ przy folderach użytkownika (Nowy podfolder, Zmień nazwę, Usuń folder — wiadomości trafiają do Kosza). Foldery systemowe nie mają menu. Nowe foldery są subskrybowane (widoczne w webmailu).
- Zajętość skrzynki pod folderami (IMAP QUOTA), ostrzeżenie od 90%.
- Zabezpieczenia: przenoszenie tylko z MOVE albo UIDPLUS; trwałe usuwanie pojedynczych wiadomości tylko z UIDPLUS i tylko w Koszu/Spamie; opróżnianie tylko Kosza/Spamu.
- Testy: 127 jednostkowych (m.in. Usuń→Kosz vs trwale, odmowy bez UIDPLUS/MOVE, foldery systemowe nietykalne, usuwanie folderu przez Kosz, nazwy folderów, zajętość) + scenariusz interfejsu w trybie produkcyjnym i deweloperskim (13 kroków) + regresja wyszukiwania — bez błędów konsoli.

### Test na żywo (2026-11-27): wszystkie 6 punktów działa

### Lista kontrolna testu na żywo (M5) — na skrzynce testowej
1. Oznacz mail jako Ważny i jako nieprzeczytany — zmiana widoczna na liście i w webmailu.
2. Przenieś mail do innego folderu przez „Przenieś do…” i przez przeciągnięcie na folder.
3. Usuń mail (trafia do Kosza), potem w Koszu „Usuń na zawsze” i „Opróżnij Kosz”.
4. „To spam” przenosi do Spamu, „To nie spam” wraca do Odebranych.
5. Utwórz folder i podfolder, zmień nazwę, usuń folder z wiadomością (wiadomość w Koszu). Nowe foldery widoczne też w webmailu Pleska.
6. Pod folderami widać zajętość skrzynki (np. „Zajęte 120 MB z 1 GB”) — porównaj z Pleskiem.

## 2026-11-27 — M4: wyszukiwanie — **zamknięty**

### Zrobione
- Pole „Szukaj w: <folder>” nad listą; szukanie po 0,8 s przerwy w pisaniu (od 2 znaków) albo od razu po Enter; nagłówek „Wyniki dla …” z przyciskiem „Wyczyść”; Esc czyści; zmiana folderu czyści wyszukiwanie.
- Serwer szuka w nadawcy, odbiorcach, temacie i treści (IMAP SEARCH, tylko do odczytu); wyniki po 50 z „Wczytaj starsze”; wyniki nie mieszają się ze zwykłą listą; nowa poczta odświeża wyniki.
- Testy: 109 jednostkowych (m.in. oczyszczanie frazy, kryteria wyszukiwania, scalanie wyników) + scenariusz interfejsu w trybie produkcyjnym i deweloperskim (jedno zapytanie przy pisaniu, polskie znaki, brak wyników, Enter, Esc, zmiana folderu) — bez błędów konsoli.

### Test na żywo (2026-11-27): wszystkie 5 punktów działa

### Lista kontrolna testu na żywo (M4)
1. Wpisz fragment tematu znanego maila — po chwili widać go w wynikach.
2. Szukanie po adresie nadawcy i po słowie z treści maila.
3. Polskie znaki (np. „faktura” vs „fakturę”, „gęślą”).
4. Fraza, której nie ma — komunikat „Nic nie znaleziono…”.
5. Wyczyść / Esc / zmiana folderu przywracają zwykłą listę; kliknięcie wyniku otwiera maila.

## 2026-11-27 — M3: pisanie i wysyłanie — **zamknięty**

### Zrobione
- Okno pisania w miejscu podglądu: Do / DW / UDW jako „kafelki” z walidacją, Temat, edytor TipTap (pogrubienie, kursywa, podkreślenie, listy, link — tylko http/https/mailto).
- Nowa wiadomość, Odpowiedz, Odpowiedz wszystkim, Przekaż (z oryginalnymi załącznikami). Cytat przygotowuje proces główny (oczyszczony), w oknie widać go jako podgląd w sandboxowanym iframe.
- Wysyłanie SMTP (nodemailer, port 465, TLS, ten sam login), kopia w Wysłanych, `\Answered` / `$Forwarded` na oryginale, wątki (In-Reply-To / References).
- „Cofnij wysyłanie” przez 5 s; pytanie o brak tematu i o zapomniany załącznik; limit rozmiaru ~25 MB (załączniki do ok. 18 MB).
- Szkice: autozapis po 1,5 s pisania, synchronizacja z Roboczymi najwyżej co 30 s i przy zamknięciu; usuwanie poprzedniej wersji tylko przy UIDPLUS, zgodnym UIDVALIDITY i naszym nagłówku. Lokalna kopia zaszyfrowana `safeStorage` (też załączniki) + pasek „Masz niedokończoną wiadomość” po awarii lub pracy offline. Kliknięcie maila w Roboczych otwiera go do edycji.
- Ustawienia: imię i nazwisko nadawcy oraz podpis (oczyszczany, bez obrazków).
- Menu pod prawym przyciskiem (Wytnij / Kopiuj / Wklej, podpowiedzi pisowni) i sprawdzanie pisowni.
- Testy: 100 jednostkowych (m.in. budowa MIME z polskimi znakami, Bcc tylko w kopii, odbiorcy odpowiedzi, cytaty, błędy SMTP, zapomniany załącznik, bezpieczne usuwanie szkiców) + smoke e2e + scenariusz interfejsu z udawanym API (pisanie, walidacja, autozapis, Cofnij, wysyłka, odpowiedź, ustawienia) — bez błędów konsoli przy produkcyjnym CSP.

### Do zrobienia, żeby zamknąć M3
- [x] Naprawiony błąd: w trybie deweloperskim „Wyślij” nic nie robił (zniszczona kopia edytora po podwójnym renderze StrictMode) — commit 32dd23e; scenariusz interfejsu sprawdzany teraz w obu trybach.
- [x] Test na żywo na skrzynce deweloperskiej: wszystkie 9 punktów działają (2026-11-27).
- [ ] (przeniesione do otwartych spraw) Sprawdzić w Plesku limit rozmiaru wiadomości (Narzędzia i ustawienia → Ustawienia serwera poczty) i porównać z 25 MB w aplikacji.

### Lista kontrolna testu na żywo (M3)
1. Ustawienia: wpisz imię i nazwisko oraz podpis.
2. Nowa wiadomość do siebie na inną skrzynkę (np. Gmail): dociera, polskie znaki w temacie i treści OK, nadawca z imieniem, podpis jest, formatowanie (pogrubienie, lista, link) widoczne. Nie trafia do spamu.
3. Kopia pojawia się w Wysłanych w aplikacji.
4. „Cofnij” w ciągu 5 s: wiadomość nie dociera.
5. Odpowiedź na mail z Gmaila: w Gmailu układa się w wątek, cytat widoczny, oryginał ma w aplikacji znak „odpowiedziano” (w webmailu Pleska).
6. Przekazanie maila z załącznikiem: załącznik dociera.
7. Załącznik z dysku (przycisk i przeciągnięcie pliku): dociera i się otwiera.
8. Szkic: zacznij pisać, zamknij aplikację, otwórz — wiadomość jest w Roboczych (albo pasek „niedokończona wiadomość”); kliknięcie otwiera ją do edycji; po wysłaniu znika z Roboczych.
9. Prawy przycisk myszy w treści: Wklej działa, błędnie napisane słowo ma podpowiedzi.

## 2026-11-26 — M2: czytanie poczty, foldery, nowe maile na bieżąco — **zamknięty**

### Zrobione
- Linter oxlint + Prettier (`npm run lint`, `npm run format`). ESLint odłożony — patrz `decisions.md`.
- Układ trzech kolumn: foldery, lista, podgląd wiadomości.
- Foldery: polskie nazwy folderów systemowych (Odebrane, Robocze, Wysłane, Spam, Kosz, Archiwum), foldery użytkownika z zagnieżdżeniem, liczba nieprzeczytanych.
- Lista wiadomości w dowolnym folderze, po 50, przycisk „Wczytaj starsze”.
- Otwieranie wiadomości: pobieranie bez zmiany flag (BODY.PEEK), limit 40 MB, parsowanie mailparser.
- Bezpieczny HTML: DOMPurify + jsdom w procesie głównym → protokół `hosther-msg://` z osobnym CSP (z dyrektywą `sandbox`) → iframe `sandbox=""`. Zdalne obrazki zablokowane, pasek „Pokaż obrazki”.
- Linki: przechwytywane w procesie głównym, okno potwierdzenia, ostrzeżenie przy niezgodnym adresie i przy punycode, otwierane tylko http/https/mailto w przeglądarce.
- Załączniki: lista z rozmiarem, „Zapisz” przez systemowe okno zapisu, bezpieczne nazwy plików; nigdy nie są otwierane automatycznie.
- Otwarcie wiadomości oznacza ją jako przeczytaną (zgoda z 2026-11-26).
- Nowa poczta na bieżąco: osobne połączenie IMAP IDLE na INBOX, ponowne łączenie z rosnącymi odstępami (2–60 s), natychmiast po wybudzeniu komputera; pasek „Brak połączenia… łączę ponownie”.
- Zmienione hasło wykryte w tle → powrót do logowania z komunikatem.
- Wydajność startu: jsdom i mailparser ładowane w tle po zalogowaniu (start ~1,4 s zamiast kilku sekund).
- Testy: 68 jednostkowych (m.in. 24 dla oczyszczania HTML na typowych atakach, linki, nazwy plików, foldery, scalanie listy) + smoke e2e. Mechanika protokołu, iframe i przechwytywania linków sprawdzona na prototypie w Electronie.

### Do zrobienia, żeby zamknąć M2
- [x] Test na żywo na skrzynce deweloperskiej, punkty 1–7: działają (2026-11-26).
- [x] Punkt 8 („Wczytaj starsze”): działa (2026-11-26, sprawdzone na `admin@hosther.pl` bez otwierania wiadomości).

### Lista kontrolna testu na żywo
1. Foldery: widać polskie nazwy i liczbę nieprzeczytanych.
2. Otwarcie nieprzeczytanego maila: treść się wyświetla, mail przestaje być pogrubiony, licznik maleje.
3. Newsletter z obrazkami: pasek o zablokowanych obrazkach, „Pokaż obrazki” je wyświetla.
4. Kliknięcie linku: okno potwierdzenia, po „Otwórz stronę” otwiera się przeglądarka.
5. Mail z załącznikiem: „Zapisz” zapisuje plik, który się poprawnie otwiera.
6. Wysłanie maila na skrzynkę z innego konta: pojawia się na liście w ciągu kilku sekund bez klikania „Odśwież”.
7. Wyłączenie Wi-Fi na chwilę: pojawia się żółty pasek; po włączeniu znika sam.
8. Folder z ponad 50 mailami: „Wczytaj starsze” dokłada kolejne.

## 2026-11-26 — M1: logowanie i lista skrzynki odbiorczej — **zamknięty**

- Szkielet Electron + React + TS, zabezpieczenia renderera, logowanie IMAP, sejf haseł (`safeStorage`), lista INBOX, polskie komunikaty błędów, logi z redakcją haseł.
- Test na żywo (`admin@hosther.pl`, `serwer.hosther.pl`): logowanie, lista, auto-logowanie, wylogowanie. Błędnego hasła nie testowano na żywo (testy jednostkowe).

## Otwarte sprawy
- **M10 (na później, decyzja właściciela 2026-11-30): „Nie pamiętam hasła”.** Odrzucone: hasło zastępcze na dowolny adres w tej samej domenie (każdy z dostępem do jednej skrzynki przejąłby pozostałe). Propozycja: adres odzyskiwania ustawiany wcześniej w „Moja skrzynka” i potwierdzany kodem; zapasowo prośba do właściciela subskrypcji w Plesku; 6-cyfrowy kod (15 min) wpisywany w programie i od razu własne nowe hasło; ta sama odpowiedź dla każdego adresu, limity, powiadomienie o zmianie hasła; właściciel domeny może usunąć adres odzyskiwania spoza firmy. Wymaga w backendzie małej bazy i wysyłki z `no-reply@hosther.pl`.
- Czy pilotaż obejmuje macOS? (na razie założenie: tylko Windows)
- Adres supportu: **biuro@hosther.pl**; format diagnostyki ustalony w M8 (plik tekstowy, patrz decisions.md).
- Bundle renderera ~570 kB (niezminifikowany) — do sprawdzenia przy konfiguracji instalatora.
- Powiadomienia systemowe o nowej poczcie — poza M2.
- ~~Limit rozmiaru wiadomości~~ — wyjaśnione 2026-11-27: w Plesku pojemność skrzynki 1 GB, limit załącznika 32 MB; aplikacja zostaje przy 25 MB na wiadomość (patrz decisions.md).
- ~~Log nie trafia do pliku~~ — wyjaśnione 2026-11-27: sesje właściciela od 08:19 zapisują się poprawnie; luka zbiegała się z uruchomieniami testowymi asystenta na tym samym folderze danych. Log ma teraz stałe miejsce `<userData>/logs/main.log`, a jego ścieżka jest wypisywana przy starcie. Przy okazji naprawiony błąd: nieudane odszyfrowanie zapisanego hasła kasowało je (teraz plik zostaje). Testy uruchamiane przez asystenta używają wyłącznie tymczasowego `--user-data-dir`.

## Następny kamień milowy (plan po feedbacku z pilotażu, decyzja właściciela 2026-12-10)
M1–M9b zamknięte, wygląd Hosther i instalatory (Windows, macOS) gotowe, pilotaż u pierwszej klientki trwa (wersja 0.1.1).

Kolejność:
1. **M11 — Ochrona przed wpadkami:**
   - ostrzeżenie „Uwaga, ten mail może być fałszywy” (nadawca podszywa się pod bank, kuriera, urząd itp. z obcej domeny; linki z innym adresem niż tekst, na adres IP, skracacze; wynik SPF/DKIM z nagłówków serwera) — nigdy „mail jest bezpieczny”;
   - literówka w adresie odbiorcy: okienko „Czy chodziło o …?”, gdy adres jest bardzo podobny do znanego (kontakty, zebrane adresy, nadawcy); przy całkiem nowym adresie tylko znacznik „nowy”, bez blokowania (decyzja: zamiast okienka przy każdym nowym adresie);
   - więcej zwrotów o załączniku (przypomnienie istnieje od M3);
   - łatwiejszy dostęp do zmiany hasła (funkcja istnieje od M9a — skrót przy adresie konta na górnym pasku).
2. **M14 — Komunikaty od Hosther + automatyczny sygnał „serwer nie odpowiada”** — **zamknięty** (patrz wyżej). Decyzje właściciela 2026-12-11: komunikaty wpisuje właściciel, wyłącznie plikiem w publicznym repozytorium na GitHubie; sygnał automatyczny — tak.
3. **M15 — Miejsce w skrzynce** — **zamknięty** (patrz wyżej). Decyzje właściciela 2026-12-11: „Dokup miejsce” = gotowy mail do Hosther, wysyła klientka; GB wylicza program; Kosz z pytaniem; przyciski od 80% + zawsze w „Moja skrzynka”.
4. Szablon z tematem i załącznikiem, np. „Cennik” z `cennik.pdf` — zrobione 2026-12-15 (wersja 0.11.0, patrz wyżej).
5. **Po pilotażu:**
   - **M16 — Kilka skrzynek** — **zamknięty** (patrz wyżej). Decyzje właściciela 2026-12-13: przełączanie skrzynek (zamiast wspólnej listy), nadawca automatycznie + pole „Od”, najwyżej 5.
   - **M17 — Przeprowadzka starej poczty** — zrobione (patrz wyżej): przeniesienie robi Hosther w Plesku na podstawie gotowego maila z programu.
6. **M18 — Statystyki i ankieta** — **zamknięty** (patrz wyżej). Plan był: anonimowe statystyki (liczba użytkowników, system, błędy — bez treści maili i adresów) oraz ankieta najwyżej raz na pół roku z „Nie teraz”, pytanie neutralne płciowo (np. „Jak chętnie poleciłabyś lub poleciłbyś nas znajomym?”). Wymaga miejsca na dane w backendzie Hosther i wzmianki w polityce prywatności (RODO).
7. Później: duże pliki przez link (wymaga decyzji: limity, czas przechowywania, RODO/regulamin, skanowanie antywirusem).
8. **Na samym końcu (decyzja właściciela):** podpis kodu + automatyczne aktualizacje. Do tego czasu każdą nową wersję instaluje się u klientek ręcznie.

Lista pomysłów właściciela (2026-12-11) rozpisana na M14–M18; „zgłoszenie z diagnozą” już działa od M8 (przycisk „Napisz do supportu Hosther”).
