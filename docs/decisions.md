# Decyzje architektoniczne

Format: data — decyzja — powód.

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

## 2026-11-26 — Platforma pilotażu: Windows (założenie)
- **Decyzja:** budujemy i testujemy na Windows; kod nie zamyka drogi do macOS.
- **Powód:** środowisko deweloperskie to Windows; pytanie o macOS pozostaje otwarte (patrz `status.md`).
