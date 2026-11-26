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

## 2026-11-26 — Platforma pilotażu: Windows (założenie)
- **Decyzja:** budujemy i testujemy na Windows; kod nie zamyka drogi do macOS.
- **Powód:** środowisko deweloperskie to Windows; pytanie o macOS pozostaje otwarte (patrz `status.md`).
