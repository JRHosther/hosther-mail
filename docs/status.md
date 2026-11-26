# Status projektu

## 2026-11-26 — M2: czytanie poczty, foldery, nowe maile na bieżąco — **zamknięty** (z jednym punktem do potwierdzenia)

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
- [ ] Punkt 8 („Wczytaj starsze”) nie przetestowany na żywo — skrzynka testowa ma mniej niż 50 maili. Do sprawdzenia na `admin@hosther.pl` bez otwierania wiadomości (samo przewijanie listy niczego nie zmienia na serwerze).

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
- Czy pilotaż obejmuje macOS? (na razie założenie: tylko Windows)
- Adres supportu (`MAIN_VITE_SUPPORT_EMAIL`) i format diagnostyki.
- Bundle renderera ~570 kB (niezminifikowany) — do sprawdzenia przy konfiguracji instalatora.
- Wybór serwera CalDAV przed etapem kalendarza.
- Powiadomienia systemowe o nowej poczcie — poza M2.

## Następny kamień milowy (propozycja)
M3: pisanie — nowa wiadomość, odpowiedź, przekazanie, załączniki, podpis (SMTP przez nodemailer), plus wyszukiwanie.
