# Status projektu

## 2026-11-26 — M1: logowanie i lista skrzynki odbiorczej

### Zrobione
- Szkielet aplikacji: electron-vite, React 19, TypeScript, Electron 45.
- Zabezpieczenia renderera: `contextIsolation`, `sandbox`, brak `nodeIntegration`, ścisłe CSP w buildzie produkcyjnym, blokada nawigacji, nowych okien, webview i uprawnień, IPC przyjmowane tylko z własnego okna, walidacja zod.
- Rozpoznawanie serwera: `StaticServerResolver` (mapa `MAIN_VITE_SERVER_MAP` z `.env`), tylko poprawne nazwy hostów, zawsze TLS 993 z weryfikacją certyfikatu.
- Logowanie IMAP (imapflow) z mapowaniem błędów na kody i polskie komunikaty.
- Sejf haseł: asynchroniczne `safeStorage`; po restarcie automatyczne logowanie; zmienione hasło → powrót do logowania z komunikatem; „Wyloguj” czyści sejf.
- Lista 50 najnowszych wiadomości z INBOX (tylko do odczytu — EXAMINE, flagi się nie zmieniają), nieprzeczytane pogrubione, polskie daty, „Odśwież”.
- Logi diagnostyczne (electron-log) z usuwaniem haseł.
- Testy: 17 jednostkowych (resolver, mapowanie błędów, daty) + smoke e2e (start, ekran logowania, brak Node w rendererze, odrzucenie domeny spoza Hosther).

### Do zrobienia, żeby zamknąć M1
- [x] Uzupełnić `.env` (`MAIN_VITE_SERVER_MAP`) hostem produkcyjnego serwera Plesk (`serwer.hosther.pl`).
- [x] Ręczny test na żywo: logowanie i lista INBOX działają (2026-11-26, skrzynka `admin@hosther.pl`).
- [x] Ręczny test na żywo: restart (auto-login) i wylogowanie działają (2026-11-26).

**M1 zamknięty 2026-11-26.** Scenariusz błędnego hasła na żywo nie był testowany (pokryty testami jednostkowymi).
- [ ] Przed etapami z zapisem (wysyłanie, flagi, usuwanie) założyć osobną skrzynkę deweloperską zamiast `admin@`.
- [x] Ustawić tożsamość git (imię, e-mail) i zrobić pierwszy commit kodu.

### Otwarte sprawy
- Czy pilotaż obejmuje macOS? (na razie założenie: tylko Windows)
- Adres supportu (`MAIN_VITE_SUPPORT_EMAIL`) i format diagnostyki.
- Bundle renderera ~570 kB (niezminifikowany) — do sprawdzenia przy konfiguracji instalatora.
- ESLint/Prettier jeszcze nie skonfigurowane.
- Wybór serwera CalDAV przed etapem kalendarza.

### Następny kamień milowy (propozycja)
Czytanie wiadomości (sanitizacja DOMPurify, sandboxowany iframe, blokada zdalnych obrazków), IMAP IDLE, lista folderów.
