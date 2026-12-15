# Decyzje architektoniczne

Format: data — decyzja — powód.

## 2026-12-15 — M19: duże pliki przez link („automatyczny WeTransfer”)
- **Pomysł właściciela:** plik, który nie mieści się jako załącznik (ok. 20 MB+), trafia na serwer Hosther (api.hosther.pl), dostaje własny link i sam się kasuje po tygodniu.
- **Założenia (zaakceptowane przez właściciela 1–8):** (1) pliki poza folderem publicznym (`hosther-api/data/files`), wydaje je backend — tylko on pilnuje terminu; (2) wgrywać mogą tylko klienci Hosther (logowanie do skrzynki jak przy zmianie hasła) — inaczej darmowy hosting dla każdego; (3) link z długim losowym kodem, bez listy plików; (4) strona pobierania z nazwą, rozmiarem, nadawcą (adres skrzynki), terminem i przyciskiem „Pobierz”; po terminie „Ten plik wygasł”; (5) **7 dni od wysłania maila** (nie od wgrania); pliki ze szkiców, które nie wyszły, kasują się 7 dni po wgraniu; (6) dla klientki automatycznie: pytanie „Ten plik jest za duży na załącznik. Wyślemy go jako link ważny 7 dni — dobrze?”, wgrywanie od razu z paskiem postępu, ramka z linkiem w treści, „Wyślij” czeka na koniec wgrywania; (7) wgrywanie w kawałkach z wznawianiem; (8) na stronie statystyk liczba plików, zajęte miejsce i „Usuń” na zgłoszenie nadużycia.
- **Liczby (decyzje właściciela):** do **500 MB** na plik, do **2 GB** aktywnych plików na skrzynkę, do **20 GB** na cały serwer (po przekroczeniu program mówi, żeby spróbować później).
- **Adres linku:** `https://api.hosther.pl/plik/…` (bez osobnej subdomeny).
- **Bez antywirusa** — korzystają tylko klienci Hosther.
- **Nadawca może usunąć plik wcześniej** („Usuń plik z serwera” przy wysłanej wiadomości).
- **RODO:** akapit w polityce prywatności (pliki to dane klientów przechowywane 7 dni).
- **Kopie zapasowe:** Plesk nie robi kopii zapasowych tej domeny — nic do wyłączania.
- **Szczegóły wykonania (moje):** link wstawiany w treść tylko przy wysyłce/zaplanowaniu (w szkicu tylko nagłówek `X-Hosther-File-Links` z identyfikatorami — szkic po ponownym otwarciu odzyskuje kafelki z serwera); ramka linków nad podpisem. Wiadomość z linkiem można zaplanować najwyżej 6 dni naprzód, bo niewysłany plik serwer kasuje 7 dni po wgraniu. Zgłoszenie „wysłano” bez internetu czeka w `pending-file-links.json` i jest ponawiane co 15 min i po zalogowaniu. Pasek „Usuń plik z serwera” tylko w wiadomościach nadanych z tej skrzynki, rozpoznawanych po adresie `<PUBLIC_URL>/plik/<32 znaki>` w treści.

## 2026-12-15 — Szablony z tematem i plikami
- **Decyzja (właściciel: „zróbmy pkt 1”):** szablon ma opcjonalny temat i do 10 plików (razem tyle, ile zmieści jedna wiadomość, ok. 18 MB).
- **Program trzyma własną kopię pliku** (`<dane programu>/template-files/<id>/<nazwa>`), a nie ścieżkę do oryginału — szablon działa, gdy klientka przeniesie lub usunie plik z pulpitu. Koszt: po zmianie cennika trzeba dołączyć plik do szablonu jeszcze raz (podpowiedź przy plikach). Z okna programu do procesu głównego przechodzą tylko identyfikatory plików; nazwa i rozmiar zawsze odczytywane z dysku. Nieużywane kopie kasowane przy zapisie ustawień, dopiero po dobie.
- **Temat wstawia się tylko do pustego pola** — nie nadpisuje tematu odpowiedzi („Re: …”) ani tego, co klientka już wpisała.
- Brak pliku (np. ktoś skasował dane programu) → komunikat „Nie ma już pliku z tego szablonu — dołącz go jeszcze raz w Ustawieniach → Szablony.”; tekst szablonu i tak się wstawia.

## 2026-12-14 — M10: „Nie pamiętam hasła” (projekt zatwierdzony)
- **Decyzje właściciela:** (1) **adres zapasowy ustawiany wcześniej** — po zalogowaniu w „Moja skrzynka”, potwierdzany kodem wysłanym na ten adres; na ekranie logowania program tylko pokazuje go zamaskowany („wyślemy kod na j\*\*\*@gmail.com”), nigdy nie pyta o adres w chwili resetu (inaczej każdy znający adres skrzynki przejąłby ją). Bez adresu zapasowego — przycisk „Napisz do Hosther” i ręczna zmiana w Plesku; (2) **hasło zmienia się dopiero po wpisaniu kodu** — samo kliknięcie „Nie pamiętam hasła” niczego nie zmienia (nikt nie odetnie cudzej skrzynki); (3) **6-cyfrowy kod (15 min) zamiast hasła w mailu** — po wpisaniu kodu w programie od razu własne nowe hasło, bez hasła tymczasowego; (4) **zabezpieczenia:** limit prób, ta sama odpowiedź bez względu na to, czy adres istnieje / ma adres zapasowy, powiadomienie o zmianie hasła na skrzynkę i adres zapasowy, przypomnienie o wpisaniu nowego hasła w telefonie.
- **Wysyłka maili:** z `admin@hosther.pl` (decyzja właściciela). Dane do wysyłki tylko w zmiennych środowiskowych backendu na serwerze (wpisuje właściciel), nigdy w repozytorium ani w programie.
- **Adres zapasowy spoza firmy (np. prywatny Gmail) — dozwolony** (decyzja właściciela 2026-12-14); nie może to być adres samej skrzynki.
- **Wykonanie (2026-12-14):** (a) zamaskowany adres („z\*\*\*@gmail.com”) pokazuje tylko komputer, na którym klientka ustawiła albo ostatnio odczytała adres zapasowy (plik `recovery-hints.json` w danych programu); backend odpowiada zawsze tak samo, więc na innym komputerze program mówi „Jeśli ta skrzynka ma adres zapasowy, wysłaliśmy na niego kod” — inaczej ekran logowania zdradzałby, które skrzynki mają adres; (b) ustawienie i usunięcie adresu zapasowego wymaga ponownego wpisania hasła (jak przekierowanie — kto ma ten adres, może przejąć skrzynkę); (c) po zapisaniu adresu zapasowego skrzynka dostaje powiadomienie; (d) po zmianie hasła kodem program od razu loguje nowym hasłem i przypomina o telefonie; (e) limity: kod 15 min, 5 prób na kod, 3 kody na skrzynkę na godzinę (potwierdzenie adresu: 5), 10 próśb o kod na godzinę z jednego adresu IP; słabe nowe hasło nie zużywa kodu; (f) kody w `hosther-api/data/recovery.json` tylko jako skróty z solą; plik czytany przy każdej zmianie, więc restart aplikacji (Passenger) nie kasuje kodów ani limitów.

## 2026-12-14 — M17: przeniesienie starej poczty
- **Decyzja właściciela:** przeniesienie robi Hosther w panelu Pleska (import poczty), na podstawie maila od klientki do biuro@hosther.pl. Program nie łączy się z obcymi serwerami — zasada „tylko Hosther” bez wyjątku.
- **W programie:** pozycja „Przenieś pocztę z innej skrzynki” w menu pod adresem otwiera gotowy mail do biuro@hosther.pl (jak „Dokup miejsce”): pola do uzupełnienia — stara skrzynka (adres, firma, hasło), nowa skrzynka (adres wpisany przez program, hasło), „Uwagi” (puste, bez podpowiedzi — decyzja właściciela). Podpowiedź przy firmie: tylko firmy hostingowe (home.pl, LH.pl, cyber_Folks); bez dodatkowych wskazówek w mailu (decyzje właściciela). Klientka sama decyduje, czy wysłać.

## 2026-12-14 — M18: statystyki i ankieta
- **Decyzje właściciela:** (1) **zgoda na statystyki pytana raz** — jedno okno po pierwszym zalogowaniu (Tak / Nie), zmiana później w Ustawieniach; bez zgody nic nie wychodzi; (2) **zakres: podstawy + funkcje + błędy** — wersja programu i systemu, liczba skrzynek, liczniki użycia funkcji, kody błędów; nigdy treści maili, adresów, tematów, nazw folderów ani haseł; (3) **ankieta z adresem tylko za zgodą** — ocena 0–10 + komentarz, pole „Możecie się ze mną skontaktować w tej sprawie”; zaznaczone = dołączany adres pokazanej skrzynki; (4) **podgląd: prosta strona w api.hosther.pl** chroniona hasłem.
- **Uzupełnienia (domyślne, do korekty przez właściciela):**
  - Statystyki **raz w tygodniu, zbiorczo za poprzedni tydzień** (korekta właściciela 2026-12-14: raz na dobę to za często); wysyłane przy pierwszym uruchomieniu po upływie tygodnia. Identyfikator instalacji: losowy, zapisany w programie, niezwiązany z adresem — liczy aktywne komputery, nie osoby. Backend nie zapisuje adresów IP (tylko limit zapytań w pamięci). Wysyłka nieudana = pomijana, bez ponawiania i bez komunikatów dla klientki.
  - Liczniki funkcji: same liczby od ostatniej wysyłki (np. wysłane wiadomości, „Wyślij później”, szablony, urlop, sprzątanie skrzynki, przełączenia skrzynek, „Napisz do supportu”). Błędy: kody z listy błędów programu z liczbą wystąpień.
  - Ankieta niezależna od zgody na statystyki (sama w sobie jest dobrowolna): pierwszy raz po 30 dniach używania, potem najwyżej raz na pół roku; „Nie teraz” odkłada o 30 dni; wysłana albo zamknięta krzyżykiem — za pół roku. Pytanie neutralne płciowo.
  - Przechowywanie: surowe dane 13 miesięcy, potem kasowane. Odpowiedzi z ankiety z adresem — do czasu usunięcia na prośbę klientki.
  - RODO: krótka informacja w oknie zgody i w ankiecie (co, po co, jak długo, jak wycofać) + akapit do polityki prywatności Hosther — do wklejenia przez właściciela na stronę.
  - Strona podglądu: aktywne instalacje w tygodniu (i trend tydzień po tygodniu), wersje programu i systemów, najczęstsze błędy, użycie funkcji, wyniki ankiet (średnia, rozkład, komentarze). Hasło w zmiennej środowiskowej na serwerze, nigdy w repozytorium.
- **Wykonanie (2026-12-14):** zgoda w Ustawieniach zapisuje się przyciskiem „Zapisz” jak reszta ustawień; Escape w oknie zgody = bez decyzji (pytanie przy następnym uruchomieniu). Ankieta jako pasek nad skrzynką minutę po jej otwarciu (formularz otwiera się dopiero po „Odpowiedz”), żeby nie przeszkadzać zaraz po starcie. Kody błędów liczone z tego samego miejsca co „ostatnie błędy” w raporcie dla supportu. Dane na serwerze jako pliki JSON (po jednym na tydzień + plik ankiet) zamiast bazy — mało danych, prosta kopia zapasowa i ręczne usunięcie odpowiedzi. Strona statystyk chroniona hasłem HTTP (Basic) przez HTTPS, blokada po 10 błędnych hasłach.
- **Powód:** zgoda przed wysyłką — wysyłanie danych z komputera klientki, które nie są niezbędne do działania programu, wymaga zgody (prawo telekomunikacyjne/RODO); pytanie raz, bo „idiotoodporność” — bez kolejnych okien.

## 2026-12-13 — M16: kilka skrzynek
- **Decyzje właściciela:** (1) **przełączanie skrzynek** — widać jedną skrzynkę naraz, wybór skrzynki na górze (zamiast wspólnej listy Odebranych); (2) **nadawca automatycznie** — odpowiedź i przekazanie zawsze z adresu, na który przyszedł mail, nowy mail z aktualnie wybranej skrzynki, z polem „Od:” do zmiany; podpis dopasowuje się do adresu; (3) **najwyżej 5 skrzynek**.
- **Uzupełnienia (domyślne, do korekty przez właściciela):** przy każdej skrzynce w przełączniku licznik nieprzeczytanych w Odebranych, a przy adresie na górze suma nieprzeczytanych w pozostałych skrzynkach (program nie ma powiadomień systemowych, więc to jest sygnał, że w innej skrzynce coś przyszło; sprawdzane co minutę jednym poleceniem STATUS na stałym połączeniu każdej skrzynki). Ustawienia skrzynki (podpis, autoresponder, przekierowania, hasło, zapełnienie, kontakty) — osobno dla każdej, jak dotąd. „Dodaj skrzynkę” i przełączanie w menu pod adresem na górze (tam, gdzie klientka już szuka spraw konta — zamiast w Ustawieniach); „Wyloguj z tej skrzynki” usuwa ją tylko z programu, pokazuje następną, nic nie usuwa z serwera.
- **Zapis loginów:** jeden zaszyfrowany plik `credentials.bin` (safeStorage) z listą skrzynek i ostatnio pokazaną; plik ze starszych wersji (jedno konto) jest czytany bez wylogowania.
- **Połączenia:** każda skrzynka ma własne połączenie do operacji; pokazana dodatkowo połączenie IDLE na Odebrane (jak dotąd). Przy 5 skrzynkach to 6 połączeń — poniżej domyślnego limitu Dovecota na użytkownika i adres IP.
- **Przełączenie = świeży ekran:** pisany mail najpierw zapisuje się w Roboczych (jak przy zamykaniu okna), pamięć podręczna wiadomości jest czyszczona, a wynik operacji poprzedniej skrzynki, który dotrze po przełączeniu, nie trafia do pamięci podręcznej (te same numery wiadomości w innej skrzynce).
- **Co działa dla skrzynek niepokazanych:** zaplanowane wiadomości wychodzą o czasie ze wszystkich skrzynek; spóźnione (komputer był wyłączony) program pokazuje z pytaniem dopiero po przełączeniu na tę skrzynkę. Sortowanie faktur i przypomnienia „nikt nie odpowiedział” działają dla pokazanej skrzynki (uruchamiają się przy przełączeniu).
- **„Od:”** tylko przy nowej wiadomości, gdy skrzynek jest więcej niż jedna. Zmiana nadawcy przenosi całą wiadomość do tamtej skrzynki: wysyłka jej loginem (bez podszywania się), kopia w jej Wysłanych, szkic w jej Roboczych (stara wersja szkicu usuwana z poprzedniej), podpis tamtej skrzynki.
- **Hasło przestało działać:** ta skrzynka jest wylogowywana (jak dotąd przy jednym koncie); gdy zostają inne — program pokazuje następną z paskiem „Hasło do skrzynki … przestało działać” i przyciskiem „Zaloguj ponownie” (okno z wpisanym adresem). Ostatnia skrzynka — ekran logowania jak dotąd.
- **Powód przełączania:** prostszy model dla klientek — jedna skrzynka wygląda dokładnie jak dziś.

## 2026-12-11 — M15: miejsce w skrzynce
- **Decyzje właściciela:** „Dokup miejsce” otwiera gotowy e-mail do biuro@hosther.pl, który klientka czyta, może poprawić i sama decyduje, czy wysłać; program sam wylicza, ile GB zaproponować (dowolna liczba, Hosther odpisuje z ceną); po przeniesieniu do Kosza pytanie o opróżnienie Kosza; przyciski pod folderami od 80% zapełnienia, w „Moja skrzynka” zawsze.
- **Ile GB:** tyle, żeby po dokupieniu skrzynka była zajęta najwyżej w 70%, a gdy znane jest tempo przyrostu — żeby starczyło na rok. Zaokrąglenie w górę do 1, 2, 3, 5, 10, 15, 20, 30, 50, 75, 100 GB (powyżej: do pełnych 50), najmniej 1 GB. Tempo z dziennych odczytów zapełnienia (`<userData>/quota-history.json`, same liczby, 200 dni) — znane po 2 tygodniach; spadki (sprzątanie) nie zmniejszają propozycji poniżej reguły 70%. W mailu prośba o informację o koszcie przed zmianą.
- **Sprzątanie:** 50 największych wiadomości (ponad 0,5 MB) ze wszystkich folderów poza Koszem, Spamem i „Zaplanowanymi” (usunięcie anulowałoby wysyłkę); foldery otwierane tylko do odczytu (SEARCH LARGER + rozmiar i koperta). Zaznaczone idą do Kosza (da się przywrócić). Kosz i Spam pokazane z rozmiarem i osobnym „Opróżnij” — zawsze z pytaniem i ostrzeżeniem, że na zawsze; tylko to faktycznie zwalnia miejsce.

## 2026-12-11 — M14: komunikaty od Hosther i automatyczny sygnał „serwer nie odpowiada”
- **Komunikaty w osobnym, publicznym repozytorium `JRHosther/hosther-komunikaty`** (plik `komunikat.txt`), czytane z `raw.githubusercontent.com` co 5 minut, po wybudzeniu komputera i przy kłopotach z połączeniem. Decyzja właściciela: tylko plik na GitHubie, bez strony w backendzie. Powód: działa także, gdy serwer Hosther leży; główne repozytorium z kodem może być prywatne. To jedyny adres spoza Hosther, z którym łączy się program — tylko odczyt, bez danych użytkownika (GitHub widzi adres IP, jak każda strona).
- **Format dla człowieka, nie dla programu:** `rodzaj:`/`treść:`/`do:`/`link:`, notatki po `#`, komunikaty oddzielone `---`; wielkość liter i polskie znaki bez znaczenia; nieznane klucze pomijane; zepsuty plik nie pokazuje nic (nigdy bałaganu). Treść najwyżej 400 znaków, najwyżej 3 komunikaty naraz (awaria, prace, nowość, oferta). Brak pliku (404) = brak komunikatów.
- **Link tylko `https://` na hosther.pl i subdomenach**, otwierany przez proces główny po identyfikatorze komunikatu (okno nie dostaje adresu). Powód: przejęte konto GitHub nie może podsunąć klientkom obcej strony.
- **Każdy komunikat da się zamknąć;** zamknięcie pamiętane po skrócie treści (`<userData>/notices.json`, pół roku), więc zmieniona treść (np. nowa godzina) pokazuje się ponownie. **Oferta:** nowa najwyżej raz na 30 dni od pierwszego pokazania poprzedniej — limit w programie, nie w pliku. Na ekranie logowania tylko awarie.
- **Automatyczny sygnał po stronie programu** (bez osobnego monitoringu): po 60 s braku połączenia (albo od razu po nieudanym logowaniu z powodu sieci) program sprawdza samo nawiązanie połączenia TCP (bez logowania) z portami 993 i 465 (nazwa serwera i nazwa, przez którą łączy się konto) oraz 443, a dostępność internetu — po odpowiedzi GitHuba. „Serwer nie odpowiada” tylko gdy internet działa, żaden port poczty nie odpowiada i albo cały serwer milczy, albo odrzuca pocztę (usługa leży). Porty poczty bez odpowiedzi przy działającej stronie = raczej sieć blokująca porty (jak w pilotażu), więc bez tego komunikatu. Sprawdzanie co minutę, dopóki połączenie nie wróci. Komunikat zastępuje tekst żółtego paska „łączę ponownie”, a na ekranie logowania stoi nad formularzem.

## 2026-12-11 — M13: przypomnienie, urlop, kreator stopki; bez kalendarza
- **Kalendarz porzucony** (decyzja właściciela). Wpisy o CalDAV poniżej są nieaktualne.
- **Decyzje właściciela:** przypomnienie jako pole do zaznaczenia (domyślnie wyłączone), do wyboru 1/3/7 dni (domyślnie 3); urlop w menu konta + pasek „włączona do …” z „Wyłącz”; w kreatorze stopki wszystkie pola (imię i nazwisko, stanowisko, firma, telefon, strona, e-mail, adres, logo) opcjonalne.
- **Przypomnienie w programie, nie na serwerze** (jak „Wyślij później”): lista pilnowanych wiadomości w `<userData>/reminders.json` (Message-ID, temat, odbiorcy, termin). Odpowiedź wykrywana w Odebranych po nagłówkach In-Reply-To/References albo — dla programów, które ich nie wysyłają — po nadawcy z listy odbiorców i tym samym temacie (bez „Re:”). Automatyczne odpowiedzi (`Auto-Submitted`) się nie liczą. Odpowiedź przeniesiona z Odebranych do innego folderu przy wyłączonym programie nie zostanie zauważona — wtedy przypomnienie pojawi się mimo odpowiedzi (do zaakceptowania: to tylko pytanie).
- **Wybór liczby dni zapisany w nagłówku `X-Hosther-Remind-Days`** szkicu i wiadomości w „Zaplanowanych” — przy wysyłce znaczniki Hosther są usuwane.
- **„Później” nie zapisuje niczego** — pytanie wraca przy następnym uruchomieniu (prościej niż osobny termin drzemki).
- **Kreator stopki tworzy zwykłe akapity z pogrubieniem, linkiem i obrazkiem, bez tabelek:** prosty edytor podpisu je przechowuje (można poprawić ręcznie), a programy pocztowe pokazują je bez rozjeżdżania. Odpowiedzi z kreatora pamiętane tylko do zamknięcia Ustawień.

## 2026-12-10 — M12: faktury i „Wyślij później”
- **Decyzje właściciela:** faktury są przenoszone (nie tylko oznaczane) do folderu „Faktury”; przycisk „To nie faktura” zapamiętuje nadawcę; jednorazowe pytanie o starsze faktury; przełącznik w Ustawieniach, domyślnie włączony; po przegapionym terminie wysyłki program pyta zamiast wysyłać; ostrzeżenie przy zamykaniu okna z czekającymi wiadomościami. Dawny M12 (status serwera) to teraz M13.
- **Faktury rozpoznawane bez pobierania treści** (temat, nadawca, lista załączników z BODYSTRUCTURE): szybkie i bez czytania poczty. Reguły celowo ostre — przeoczona faktura zostaje w Odebranych, a fałszywe trafienie chowałoby wiadomość. Podejrzanych maili (M11) nie przenosimy: „faktura do zapłaty” od oszusta nie może wyglądać na odłożoną.
- **Program pamięta, które wiadomości już widział** (najwyższy UID Odebranych, plik `invoice-state.json`), a przeniesione oznacza słowem kluczowym `$HostherSorted` na serwerze — wiadomość przeniesiona ręcznie z powrotem nie wraca do Faktur. Nadawcy „To nie faktura” zapisani jako skróty SHA-256, nie adresy.
- **Sortowanie w programie, nie na serwerze:** reguły Sieve w Plesku działałyby także przy wyłączonym komputerze, ale to osobna konfiguracja serwera per skrzynka; na pilotaż wystarczy program. Do rozważenia później.
- **„Wyślij później” w programie, nie na serwerze:** wysyłka z backendu wymagałaby przechowywania cudzych wiadomości i wysyłania w imieniu klientek (RODO, bezpieczeństwo). Wiadomość czeka jako gotowy mail w folderze „Zaplanowane” na serwerze (z Bcc i znacznikami Hosther, dlatego „Anuluj wysyłkę” zamienia ją z powrotem w szkic). Przy wysyłce znaczniki i Bcc są usuwane, a data ustawiana na faktyczną.
- **Najpierw usunięcie z „Zaplanowanych”, potem wysyłka:** dwa komputery z tym samym kontem nie wyślą wiadomości dwa razy; gdy wysyłka się nie uda, wiadomość wraca do folderu.
- **10 minut tolerancji:** program sprawdza co 30 s, więc spóźnienie do 10 minut (np. chwilowy brak sieci) to zwykła wysyłka; większe oznacza wyłączony komputer i wtedy decyduje użytkowniczka.

## 2026-12-10 — M11: ochrona przed wpadkami
- **Decyzje właściciela:** ostrzeżenie dwustopniowe (czerwone/żółte) z przyciskiem „Przenieś do spamu”; znak ⚠ także na liście; zbieranie adresów nadawców (lokalnie, zaszyfrowane) do wykrywania literówek; literówka → okienko przy wysyłce, nowy adres → tylko znacznik „nowy”; menu pod adresem konta.
- **Weryfikacja nadawcy w programie (mailauth, MIT), nie z nagłówków serwera:** nagłówki `Authentication-Results` zależą od konfiguracji serwera i mogą być podrobione w treści maila; program sam sprawdza DKIM/SPF/DMARC (zapytania DNS) przy pobieraniu wiadomości, adres IP nadawcy bierze z pierwszego publicznego adresu w nagłówkach `Received`. Limit 4 s; błąd albo brak sieci = „nie wiadomo”, nigdy ostrzeżenie.
- **Ostrożnie z fałszywymi alarmami (ważniejsze niż złapanie wszystkiego):** marka tylko w nazwie nadawcy, nie w części adresu przed @ (`booking@hotel…` to zwykła skrzynka); poczta z własnej domeny nigdy nie jest „podszywaniem”; krótkie nazwy (ING, Play, Plus, Apple) tylko jako całe słowa i bez szukania podobnych domen; niezgodny link i skracacz liczą się tylko, gdy nadawca nie przeszedł weryfikacji (newslettery śledzą kliknięcia); DMARC „fail” tylko przy polityce reject/quarantine.
- **Nadawcy podejrzanych maili nie są zapamiętywani** jako znani — inaczej podróbka stałaby się „znanym adresem” przy literówkach. Lista nadawców: do 3000 adresów, zapis tylko gdy pojawi się nowy.
- **Literówki:** podobieństwo do znanych adresów i ok. 25 popularnych domen (Damerau-Levenshtein, 1–2 litery zależnie od długości); różne końcówki to różne domeny (interia.eu ≠ interia.pl), krótkie nazwy (wp, o2, op) porównywane tylko przez poprawki końcówek (`.ppl`, `.con`). „Popraw” wraca do wiadomości zamiast wysyłać — użytkowniczka widzi zmianę przed wysyłką.

## 2026-11-26 — Stos startowy
- **Electron + TypeScript + React, budowanie przez electron-vite.** Gotowy podział main / preload / renderer na Vite, szybki rozwój z hot reloadem.
- **IMAP: imapflow, SMTP: nodemailer, parsowanie: mailparser.** Jeden autor, aktywny rozwój, dobra współpraca bibliotek; imapflow obsługuje IDLE.
- **Hasła wyłącznie przez `safeStorage` Electrona (bez keytar).** keytar jest zarchiwizowany i jest modułem natywnym; `safeStorage` jest wbudowany (DPAPI na Windows, Keychain na macOS). Zaszyfrowany plik w `userData`.
- **SQLite — decyzja odłożona do etapu cache'u offline**, preferowany wbudowany `node:sqlite`. better-sqlite3 wymaga przebudowy pod każdą wersję Electrona; w M1 baza nie jest potrzebna.
- **Cała logika poczty w procesie głównym.** Renderer nie widzi hasła ani surowych błędów; dostaje tylko kody błędów (`shared/errors.ts`), które UI tłumaczy na polski.
- **zod do walidacji każdego wywołania IPC.** Granica renderer ↔ main jest granicą bezpieczeństwa.
- **electron-log z redakcją** haseł i treści maili — podstawa diagnostyki dla supportu.
- **Vitest (jednostkowe) + Playwright (smoke e2e Electrona).**
- **npm** jako menedżer pakietów (pnpm z Electronem bywa problematyczny).
- **Serwer CalDAV (SOGo / Baïkal / Radicale) — do decyzji przed etapem kalendarza.** Kryterium: logowanie tym samym kontem co IMAP, prostota obok Pleska.

## 2026-11-26 — Rozwój na produkcyjnym serwerze Plesk
- **Decyzja:** nie stawiamy osobnego serwera testowego. Rozwój i testy na produkcyjnym serwerze Plesk, wyłącznie na dedykowanej skrzynce deweloperskiej.
- **Powód:** decyzja właściciela — mniej infrastruktury do utrzymania; w M1 aplikacja tylko czyta.
- **Zabezpieczenia:** skrzynka INBOX otwierana tylko do odczytu (EXAMINE), więc pobranie listy nie zmienia flag; operacje inne niż odczyt wymagają osobnej zgody; testy błędnego hasła na żywo najwyżej 1–2 razy (fail2ban może zablokować IP biura).

## 2026-11-26 — Rozpoznawanie serwera w M1: mapa statyczna
- **Decyzja:** `ServerResolver` jako interfejs; w M1 implementacja statyczna z mapą `domena → host` wbudowaną przy budowaniu (`MAIN_VITE_SERVER_MAP` w `.env`).
- **Powód:** endpoint HTTPS po stronie Hosther jeszcze nie istnieje; nazwy hostów serwerów nie są tajne. Interfejs pozwoli podmienić implementację bez zmian w reszcie kodu.
- **Bezpieczeństwo:** aplikacja łączy się tylko z hostem z mapy, zawsze TLS (port 993) z weryfikacją certyfikatu.

## 2026-11-26 — Linter: oxlint zamiast ESLint
- **Decyzja:** oxlint (z wtyczkami react i vitest) + Prettier.
- **Powód:** typescript-eslint nie obsługuje jeszcze TypeScriptu 7, którego używamy. oxlint nie zależy od kompilatora TS i jest bardzo szybki. Gdy typescript-eslint dogoni TS 7, można wrócić do ESLint, jeśli będą potrzebne reguły z typami.

## 2026-11-26 — M2: wyświetlanie treści maili
- **Decyzja:** trzy warstwy. (1) DOMPurify z jsdom w procesie głównym, (2) każda wiadomość serwowana przez własny protokół `hosther-msg://` z osobnym nagłówkiem CSP, (3) iframe z atrybutem `sandbox` bez skryptów, okien i nawigacji.
- **Powód:** iframe `srcdoc` dziedziczy CSP okna aplikacji, więc nie dałoby się włączyć zdalnych obrazków dla jednej wiadomości bez luzowania CSP całej aplikacji. Własny protokół daje osobne CSP na wiadomość.
- **Linki:** w HTML podmieniane na adresy wewnętrzne; kliknięcie → okno potwierdzenia w procesie głównym (z ostrzeżeniem, gdy tekst linku wskazuje inną domenę), otwierane tylko `http`, `https`, `mailto` w domyślnej przeglądarce.

## 2026-11-26 — M2: pierwsze operacje zapisu i skrzynka testowa
- **Decyzja (zgoda właściciela):** otwarcie wiadomości oznacza ją jako przeczytaną (flaga `\Seen`). Zapis załączników na dysk w M2.
- **Skrzynka:** testy M2 na osobnej skrzynce deweloperskiej zamiast `admin@hosther.pl`.
- **Zasada bez zmian:** pobieranie treści nie zmienia flag (`BODY.PEEK`); flagę ustawia tylko jawna akcja otwarcia. Załączniki nigdy nie są otwierane automatycznie.

## 2026-11-27 — M3: pisanie i wysyłanie
- **Zgoda właściciela (2026-11-27):** wysyłanie ze skrzynki testowej (w testach tylko na adresy, które właściciel kontroluje), dopisywanie kopii do Wysłanych, flagi `\Answered` / `$Forwarded` na oryginałach, synchronizacja szkiców z folderem Robocze (w tym usuwanie poprzednich wersji szkicu).
- **SMTP:** nodemailer, ten sam host co IMAP, port 465 z TLS od początku połączenia, ten sam login. Wiadomość budowana raz (MailComposer, z blokadą dostępu do plików i URL-i), ta sama treść wysyłana i dopisywana do Wysłanych (z `Bcc` tylko w kopii).
- **Edytor:** TipTap (ProseMirror) z wąskim zestawem formatowania: pogrubienie, kursywa, podkreślenie, listy, link (tylko http/https/mailto). Wysyłany HTML + tekst alternatywny.
- **Cytowany oryginał poza edytorem:** cytat przygotowuje proces główny (oczyszczony), w oknie pisania widać go jako podgląd w sandboxowanym iframe, a doklejany jest przy wysyłce. Niezaufany HTML nie trafia do edytora w oknie aplikacji i zachowuje formatowanie oryginału.
- **Szkice:** zapis na serwerze w folderze Robocze (najwyżej co 30 s przy zmianach i przy zamknięciu) + lokalna kopia zaszyfrowana przez `safeStorage` na wypadek awarii lub braku sieci. Poprzednia wersja szkicu jest usuwana z serwera tylko wtedy, gdy ma nasz nagłówek `X-Hosther-Draft-Id` (albo to szkic otwarty przez użytkownika) i serwer obsługuje UIDPLUS (usuwanie pojedynczej wiadomości bez ruszania innych).
- **„Cofnij wysyłanie”:** 5 s opóźnienia po stronie okna aplikacji; zamknięcie aplikacji w tym czasie = wiadomość nie wysłana, zostaje szkic.
- **Sprawdzanie pisowni i menu pod prawym przyciskiem** (Wytnij / Kopiuj / Wklej + podpowiedzi pisowni) — bez tego wklejanie myszką nie działa, co dla nietechnicznych użytkowników jest barierą.
- **Wyszukiwanie przeniesione do M4.**

## 2026-11-27 — M4: wyszukiwanie
- **Decyzja:** wyszukiwanie po stronie serwera (IMAP SEARCH: nadawca, odbiorcy, temat, treść) tylko w bieżącym folderze, uruchamiane automatycznie po 0,8 s przerwy w pisaniu (od 2 znaków) albo od razu po Enter. Wyniki po 50, jak zwykła lista.
- **Powód:** wybór właściciela (wariant „automatycznie”). Plesk domyślnie nie ma indeksu pełnotekstowego, więc szukanie przy każdym klawiszu obciążałoby serwer; nieaktualne wyniki są odrzucane.
- **Bezpieczeństwo:** fraza oczyszczana ze znaków sterujących i ograniczona do 200 znaków; skrzynka otwierana tylko do odczytu.

## 2026-11-27 — Zakres ulepszeń poczty (wzorowany na Roundcube)
- **Decyzja (właściciel):** M5 porządkowanie poczty, M6 kontakty, M7 personalizacja; kalendarz później.
- **M6 bez importu/eksportu kontaktów** (vCard/CSV, Outlook) — decyzja właściciela z 2026-11-27: niepotrzebne w pilotażu.
- **Bierzemy:** foldery, kontakty, stopka HTML z logo, domyślna czcionka i rozmiar, motyw jasny/ciemny i wielkość tekstu, „zawsze pokazuj obrazki od nadawcy”, szablony odpowiedzi, zajętość skrzynki.
- **Pomijamy:** „Foldery specjalne” (rozpoznawane automatycznie; ręczna zmiana psuje Wysłane/Kosz), „Ustawienia serwera” (zasada zero konfiguracji serwera).
- **Później:** zmiana hasła (przez backend Hosther), filtry, PGP — poza MVP wg CLAUDE.md.
- **Powód:** zasada „mniej opcji”: każda opcja ma konkretną korzyść dla nietechnicznego klienta; zamiast przełączników — dobre ustawienia domyślne.

## 2026-11-27 — M5: operacje zapisu na wiadomościach i folderach
- **Zgoda właściciela (2026-11-27):** przenoszenie (też do Kosza i Spamu), flagi (nieprzeczytane, ważne), tworzenie / zmiana nazwy / usuwanie folderów, opróżnianie Kosza i Spamu (trwałe usunięcie) — na skrzynce deweloperskiej.
- **Bezpieczeństwo:** „Usuń” przenosi do Kosza; trwałe usunięcie tylko w Koszu/Spamie, zawsze z pytaniem i liczbą wiadomości. Przenoszenie wymaga MOVE albo UIDPLUS (bez nich serwer usunąłby przy okazji inne oznaczone wiadomości). Usunięcie folderu najpierw przenosi jego wiadomości do Kosza; folderów systemowych i folderów z podfolderami nie da się usunąć. Nowe foldery są subskrybowane, żeby były widoczne też w webmailu.

## 2026-11-27 — M6: kontakty lokalnie, zaszyfrowane
- **Decyzja (właściciel):** kontakty, grupy i zebrane adresy przechowywane lokalnie, osobno dla każdego konta, zaszyfrowane przez `safeStorage` (plik w `<userData>/contacts/`). Zbieranie adresów odbiorców po udanej wysyłce zawsze włączone, bez opcji w ustawieniach.
- **Powód:** Plesk nie przechowuje kontaktów; Roundcube trzyma je we własnej bazie bez API, a dostęp do niej z aplikacji klienckiej jest wykluczony (jak klucze Pleska). Odrzucony „ukryty folder IMAP z vCardami” — myli klientów w webmailu.
- **Na przyszłość:** model zgodny z vCard (UID dla każdego kontaktu), żeby później dołożyć synchronizację CardDAV razem z serwerem kalendarza bez przerabiania danych.

## 2026-11-27 — M7: personalizacja
- **Ciemny motyw przeniesiony do etapu wyglądu Hosther** (decyzja właściciela): paleta ciemna projektowana od razu w barwach Hosther. W M7 tylko tokeny kolorów (zmienne CSS) i wielkość tekstu (powiększenie okna).
- **Podpis poza edytorem** (decyzja właściciela): stopki HTML z tabelkami nie przetrwałyby edytora, więc podpis jest podglądem pod treścią, doklejanym przy wysyłce, z opcją „Dołącz podpis”.
- **Obrazki w stopce wbudowywane** (decyzja właściciela): obrazki https ze stopki HTML pobierane jednorazowo przy zapisie ustawień (limit ~300 KB, tylko PNG/JPEG/GIF/WebP), żeby odbiorcy widzieli logo bez „Pokaż obrazki”.
- **Czcionki**: tylko bezpieczne dla odbiorców (bez Calibri — na Macu i telefonach zamienia się na inną).
- **Zaufani nadawcy**: odblokowują wyłącznie obrazki; adres nadawcy da się podrobić, więc nigdy skrypty ani pomijanie potwierdzenia linków.

## 2026-11-27 — Limit rozmiaru wysyłanej wiadomości: 25 MB
- **Dane z Pleska (właściciel):** pojemność skrzynki 1 GB, maksymalny załącznik 32 MB.
- **Decyzja:** aplikacja zostaje przy limicie 25 MB na całą wiadomość (ok. 18 MB załączników po kodowaniu base64).
- **Powód:** o dostarczeniu decyduje też serwer odbiorcy — Gmail odrzuca wiadomości powyżej 25 MB, Outlook i wiele firmowych serwerów ma podobne lub niższe limity. Wyższy limit u nas dawałby maile, które wychodzą, a potem wracają z błędem; lepszy jest jasny komunikat od razu z podpowiedzią, by duże pliki udostępnić linkiem.

## 2026-12-03 — Połączenie przez domenę klienta, gdy sieć blokuje nazwę serwera
- **Sytuacja (pierwszy klient pilotażu):** laptop firmowy w sieci firmowej — port 993 do `serwer.hosther.pl` nie odpowiada (timeout), a Outlook na tym samym komputerze działa z `hotelmaraton.pl:993` (ten sam serwer `49.13.223.223`); usługa `api.hosther.pl` (443) odpowiada. Zapora lub filtr DNS firmy przepuszcza tylko znane nazwy.
- **Decyzja właściciela (wariant B):** gdy połączenie z `serwer.hosther.pl` zawiedzie z powodu sieci (timeout, nieosiągalny, błąd TLS — nigdy przy złym haśle), program próbuje domeny klienta, jeśli ta domena wskazuje na jeden z adresów IP serwera Hosther (backend podaje je w `/v1/resolve`, z DNS, bez adresów lokalnych). Certyfikat sprawdzany dla domeny klienta (Plesk ma certyfikaty pocztowe dla domen klientów). Działająca droga zapamiętywana per konto (`<userData>/mail-routes.json`, bez sekretów) i sprawdzana przy każdym starcie.
- **Dlaczego bezpiecznie:** zasada „tylko serwery Hosther” zostaje — sprawdzany jest adres IP; szyfrowanie i weryfikacja certyfikatu bez zmian; druga próba tylko po błędzie sieci, więc bez dodatkowych nieudanych logowań (fail2ban).
- **Diagnostyka:** raport testuje połączenie (TLS, bez logowania) z `serwer.hosther.pl` i domeną klienta na portach 993 i 465 — od razu widać blokadę nazwy lub portu.
- **Nie objęte:** sesja przywrócona na nazwie serwera, gdy sieć zmieni się w trakcie (bez ponownego logowania) — nie przełącza się sama; wystarczy wylogować i zalogować.

## 2026-11-30 — Budowanie w chmurze (GitHub Actions) i wersja na macOS
- **Decyzja właściciela:** instalator na Maca budowany w chmurze na GitHubie (prywatne repozytorium `JRHosther/hosther-mail`).
- **Workflow „Instalatory”** (`.github/workflows/installers.yml`): Windows (`.exe`) i macOS (jeden uniwersalny `.dmg` dla Intel i Apple Silicon); przed budowaniem typecheck i testy; pliki jako artefakty uruchomienia (30 dni). Start ręczny (Actions → Instalatory → Run workflow) albo znacznikiem `v*` — nie przy każdym commicie, bo minuty macOS liczą się 10× w limicie darmowego konta.
- **macOS bez konta Apple Developer:** podpis ad-hoc (bez niego Apple Silicon w ogóle nie uruchomi programu); użytkownik raz otwiera przez Ustawienia systemowe → Prywatność i ochrona → „Otwórz mimo to”. Pełny podpis i notaryzacja (99 USD/rok) — przed pilotażem na Macach.
- **`--publish never`:** electron-builder przy znaczniku w CI sam próbuje publikować wydanie na GitHubie; pliki zbiera workflow, więc publikacja wyłączona.

## 2026-11-30 — Wygląd Hosther i instalator
- **Źródło stylu:** strona hosther.pl (kolory, font Plus Jakarta Sans, zaokrąglenia, cienie) + sygnet z `docs/brand`. Charakter wg właściciela: nowocześnie, lekko, kobieco, z zaokrągleniami.
- **Jasny i ciemny od razu** (decyzja właściciela). Motyw to ustawienie programu (`<userData>/app-prefs.json`), nie konta — ekran logowania też musi go znać; stosowany przez `nativeTheme` przed otwarciem okna (bez białego mignięcia). Wszystkie kolory nadal w tokenach (`:root`), ciemny motyw tylko podmienia wartości.
- **Treść maili zawsze na białym tle** w obu motywach: maile HTML są projektowane pod jasne tło; odwracanie ich kolorów psuje stopki i grafiki.
- **Font wbudowany** (pakiet `@fontsource-variable/plus-jakarta-sans`, OFL) — program działa offline, CSP bez zewnętrznych źródeł; `assetsInlineLimit: 0`, bo CSP blokuje `data:`.
- **Instalator NSIS „jednym kliknięciem”, dla użytkownika, bez admina** — najprostszy dla osób nietechnicznych. Niepodpisany na czas bety; certyfikat i auto-aktualizacje przed pilotażem.

## 2026-11-30 — M9b: automatyczna odpowiedź i przekierowanie
- **Decyzje właściciela:** automatyczna odpowiedź bez pola tematu, ale z gotowym tekstem urlopowym „od … do …”; przekierowanie zawsze z kopią w skrzynce; zmiana przekierowania wymaga ponownego wpisania hasła; zapełnienie skrzynki także w „Moja skrzynka”; zgoda na operacje na `test-aplikacji@hosther.pl`.
- **„Ostatni dzień” zamiast daty Pleska:** Plesk (od 18.0.39) przestaje odpowiadać wieczorem dnia przed swoją datą końca, więc program pokazuje ostatni dzień wysyłania odpowiedzi i wysyła Pleskowi dzień później.
- **Bez daty początku:** Plesk jej nie ma; harmonogram po stronie backendu wymagałby zadania cron (Passenger usypia bezczynne aplikacje) — odłożone. Program uprzedza, że odpowiedź działa od zapisania.
- **Bez opcji „bez kopii w skrzynce”:** w Plesku blisko wyłączenia skrzynki (`-mailbox false` usuwa skrzynkę), a dla klienta ryzyko utraty poczty.
- **Hasło przy przekierowaniu:** przekierowanie może po cichu wysyłać całą pocztę na obcy adres — ktoś przy odblokowanym komputerze nie zrobi tego bez hasła.
- **Niejasności dokumentacji XML API rozwiązane w kodzie:** pisownia pola daty (`end-date`/`end_date`) — błąd schematu niczego nie zmienia, więc backend raz próbuje drugiej pisowni i ją zapamiętuje; czy `set` zastępuje listę przekierowań — backend sprawdza i usuwa nadmiarowe adresy. Każda zmiana odczytywana z powrotem i porównywana z żądaną. Test na żywo (2026-11-30): zapis z datą końca i zmiana listy przekierowań działają na serwerze Hosther.

## 2026-11-28 — M9a: backend Hosther (hosther-api)
- **Decyzje właściciela:** backend na tym samym serwerze Plesk (wariant A), jeden serwer pocztowy bez planów na kolejne, wdrażanie przez ręczne wgranie pliku (wariant B), osobna subskrypcja `api.hosther.pl`, zapas na jedyny serwer Hosther gdy usługa nie odpowiada, „Zmień hasło” w Ustawieniach → Moja skrzynka, testy operacji panelowych na `test-aplikacji@hosther.pl`, polityka haseł Pleska „Silne”.
- **XML API zamiast poleceń CLI przez REST:** Plesk odradza `-passwd` w argumentach (widoczne dla innych użytkowników serwera); w XML API hasło jest w treści zapytania HTTPS.
- **Wszystko lokalnie:** Plesk `127.0.0.1:8443` i IMAP `127.0.0.1:993`, certyfikat sprawdzany dla `serwer.hosther.pl`; klucz `secret_key` przypięty do `127.0.0.1` — poza serwerem bezużyteczny.
- **Własne limity prób w backendzie:** logowania z serwera są dla fail2ban zaufane, więc to backend musi zatrzymać zgadywanie haseł.
- **Zabezpieczenie przed skutkami `update/set`:** w dokumentacji `set` zastępuje ustawienia skrzynki; backend porównuje przekierowania, aliasy i autoresponder przed i po zmianie hasła (rozbieżność: błąd w dzienniku i `settingsIntact: false`). Test na żywo (2026-11-30): zmiana samego hasła przez `set` nie skasowała przekierowania ani aliasu — porównanie zostaje jako zabezpieczenie.
- **Nazwa certyfikatu panelu osobno** (`PLESK_TLS_HOSTNAME`, 2026-11-30): panel Pleska ma certyfikat na `panel.hosther.pl`, poczta na `serwer.hosther.pl`.
- **Program:** odpowiedź usługi przyjmowana tylko, jeśli wskazuje serwer z wbudowanej listy; zapisane konto startuje bez zapytania sieciowego; obecne hasło sprawdzane lokalnie przed wysłaniem.
- **Jeden plik `app.cjs`** (esbuild z zależnościami): na serwerze nie ma `npm install`, aktualizacja = podmiana pliku.

## 2026-11-27 — M8: support z diagnostyką
- **Decyzje właściciela:** (1) zalogowany i skrzynka działa → nasze okno pisania z raportem w załączniku; bez logowania (albo gdy skrzynka nie działa) → `mailto:` z krótkim podsumowaniem i zapis raportu na dysk; (2) adresy innych osób w raporcie maskowane; (3) raport zawiera sprawdzenie połączenia na żywo; (4) adres supportu **biuro@hosther.pl** na stałe w kodzie, bez ustawienia w `.env`.
- **Format:** plik tekstowy `diagnostyka-hosther-mail.txt` (czytelny dla supportu i dla klienta, który może go obejrzeć przed wysłaniem przez „Zobacz, co wysyłamy”).
- **Sprawdzenie połączenia** to osobne, świeże logowanie IMAP i SMTP (bez wysyłania czegokolwiek), z limitem 10 s; nieudane nie kończy sesji programu. Gdy któreś nie działa, nie proponujemy wysyłki z programu (mogłaby się nie udać), tylko drogę awaryjną.
- **Prywatność:** brak haseł (usuwane w raporcie i przez filtr dziennika), brak treści i tematów maili (dziennik ich nie zawiera z założenia), maskowanie cudzych adresów (mogą pojawić się w błędach serwera przy wysyłce), ścieżki z nazwą użytkownika Windows zamienione na `~`.

## 2026-11-26 — Platforma pilotażu: Windows (założenie)
- **Decyzja:** budujemy i testujemy na Windows; kod nie zamyka drogi do macOS.
- **Powód:** środowisko deweloperskie to Windows; pytanie o macOS pozostaje otwarte (patrz `status.md`).
