# Hosther Mail — kontekst projektu

## Czym jest projekt
Desktopowy program pocztowy w stylu Hosther (kalendarz usunięty z planu — decyzja właściciela 2026-12-11).
Działa WYŁĄCZNIE ze skrzynkami hostowanymi w Hosther (serwery Plesk na Hetznerze).
Główna zasada: **absolutnie idiotoodporny** — użytkownik wpisuje tylko e-mail i hasło, nic więcej nie konfiguruje.

Odbiorcy: klienci Hosther (małe firmy, osoby nietechniczne). Język interfejsu: polski.

## Zasady produktowe (ważniejsze niż funkcje)
- Zero ekranów konfiguracji serwera, portów, SSL. Aplikacja sama wie, dokąd się łączyć.
- Każdy komunikat błędu po polsku, po ludzku, z jedną konkretną akcją ("Hasło jest nieprawidłowe — zresetuj je").
- Nigdy nie pokazuj surowych błędów protokołu (np. "IMAP AUTH failed") — loguj je do diagnostyki.
- Przycisk "Napisz do supportu Hosther" dostępny wszędzie, dołącza diagnostykę (bez haseł i treści maili).
- Mniej opcji > więcej opcji. Każda nowa opcja w ustawieniach wymaga uzasadnienia.

## Ograniczenie "tylko Hosther"
- Aplikacja łączy się tylko z serwerami Hosther (lista/serwis lookup, nie z dowolnym hostem).
- Rozpoznanie serwera: backend `hosther-api` (osobne repo obok, `https://api.hosther.pl/v1/resolve`); program łączy się tylko z serwerami z wbudowanej listy (teraz `serwer.hosther.pl`).
- Połączenia zawsze po nazwie hosta serwera (ważny certyfikat), zawsze TLS. Brak opcji wyłączenia TLS. Wyjątek (decyzja właściciela 2026-12-03): gdy sieć klienta nie przepuszcza nazwy serwera Hosther, program może połączyć się przez domenę klienta (jak Outlook) — tylko jeśli ta domena prowadzi do adresu IP serwera Hosther (podanego przez backend), z certyfikatem ważnym dla tej domeny.
- Brak obsługi Gmail/Microsoft/OAuth — świadomie poza zakresem.
- Jedyny adres spoza Hosther: plik komunikatów `raw.githubusercontent.com/JRHosther/hosther-komunikaty` (tylko odczyt, bez danych użytkownika; decyzja właściciela 2026-12-11, M14).

## Stos technologiczny (zatwierdzony 2026-11-26, szczegóły w docs/decisions.md)
- Electron + TypeScript + React, budowanie: electron-vite
- IMAP: imapflow · SMTP: nodemailer · parsowanie: mailparser
- Lokalny cache/offline: SQLite (preferowany wbudowany node:sqlite; decyzja przy cache'u)
- Hasła: wyłącznie safeStorage Electrona (keytar jest porzucony) — nigdy plaintext na dysku
- Walidacja IPC: zod · logi: electron-log z redakcją · testy: Vitest + Playwright
- Budowanie i aktualizacje: electron-builder + electron-updater
- Integracje Hosther: API Pleska (zapełnienie skrzynki, autoresponder, przekierowania), billing Hosther (później)

## Bezpieczeństwo — twarde reguły
- Treść HTML maili: sanitizacja (DOMPurify) + renderowanie w sandboxowanym iframe, bez JS.
- Zdalne obrazki domyślnie zablokowane (śledzenie), przycisk "Pokaż obrazki".
- Ostrzeżenie przy linkach, gdzie tekst linku ≠ faktyczny adres.
- Renderer Electrona: contextIsolation: true, nodeIntegration: false, ścisłe CSP.
- Klucze API Pleska NIGDY w aplikacji klienckiej — operacje panelowe przez backend Hosther.

## Zakres MVP (pilotaż dla kilku zaufanych klientów)
1. Logowanie: e-mail + hasło → automatyczne wykrycie serwera
2. Skrzynka: lista, czytanie, foldery, wyszukiwanie, nowa poczta na bieżąco (IMAP IDLE)
3. Pisanie: nowa wiadomość, odpowiedź, przekazanie, załączniki, podpis
4. Panel "Moja skrzynka": zapełnienie, autoresponder, zmiana hasła (przez backend)
5. Support: przycisk + diagnostyka

Kilka skrzynek (najwyżej 5, przełączane) — od M16 (decyzja właściciela 2026-12-13).

Poza MVP: szyfrowanie PGP, reguły/filtry, aplikacja mobilna, faktury.

## Środowiska
- Rozwój na produkcyjnym serwerze Plesk, ale WYŁĄCZNIE na dedykowanej skrzynce deweloperskiej (nie klienta, nie codziennej).
- Operacje inne niż odczyt (wysyłanie, usuwanie, przenoszenie, flagi, zmiany w panelu) wymagają wyraźnej zgody dla konkretnej operacji.
- Uwaga na fail2ban: testy błędnego hasła na żywym serwerze najwyżej 1–2 razy, resztę testami jednostkowymi. Testy automatyczne (e2e, scenariusze) nie mogą łączyć się z serwerem — każdy adres z domeną trafia do rozpoznawania i na serwer.
- Operacje panelowe (zmiana hasła, autoresponder, przekierowania) testujemy na skrzynce `test-aplikacji@hosther.pl`.
- Dane dostępowe w `.env` (w .gitignore), nigdy w repozytorium.

## Sposób pracy
- Decyzje architektoniczne zapisuj w `docs/decisions.md` (data, decyzja, powód).
- Postęp i otwarte sprawy w `docs/status.md` — aktualizuj na koniec każdej sesji.
- Małe, działające kroki; po każdym kroku aplikacja ma się uruchamiać.
- Kod i komentarze po angielsku, UI i dokumentacja projektu po polsku.
