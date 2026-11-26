import type { ErrorCode } from '@shared/errors'

/** Every user-facing error: plain Polish, one concrete action. */
export const errorMessages: Record<ErrorCode, string> = {
  INVALID_EMAIL:
    'To nie wygląda na adres e-mail — sprawdź, czy jest wpisany w całości, np. jan@firma.pl.',
  DOMAIN_NOT_HOSTHER:
    'Ten adres nie jest obsługiwany przez Hosther — sprawdź, czy jest wpisany bez literówek.',
  AUTH_FAILED: 'Hasło jest nieprawidłowe — wpisz je ponownie albo zresetuj w panelu Hosther.',
  SESSION_EXPIRED: 'Hasło do skrzynki zostało zmienione — zaloguj się ponownie nowym hasłem.',
  OFFLINE: 'Brak połączenia z internetem — sprawdź Wi-Fi lub kabel i spróbuj ponownie.',
  SERVER_UNREACHABLE:
    'Nie możemy połączyć się z serwerem poczty — spróbuj za chwilę, a jeśli to nie minie, napisz do supportu.',
  TLS_ERROR:
    'Nie udało się bezpiecznie połączyć z serwerem — napisz do supportu Hosther, pomożemy.',
  TIMEOUT: 'Serwer długo nie odpowiada — spróbuj ponownie za chwilę.',
  TOO_MANY_ATTEMPTS: 'Zbyt wiele prób logowania — odczekaj kilka minut i spróbuj ponownie.',
  NOT_LOGGED_IN: 'Zaloguj się, aby zobaczyć pocztę.',
  UNKNOWN: 'Coś poszło nie tak — spróbuj ponownie, a jeśli to się powtórzy, napisz do supportu.'
}

export const t = {
  appName: 'Hosther Mail',
  loginTitle: 'Zaloguj się do poczty',
  loginSubtitle: 'Wpisz adres e-mail i hasło do swojej skrzynki w Hosther.',
  emailLabel: 'Adres e-mail',
  passwordLabel: 'Hasło',
  loginButton: 'Zaloguj się',
  loggingIn: 'Łączę ze skrzynką…',
  support: 'Napisz do supportu Hosther',
  inbox: 'Skrzynka odbiorcza',
  refresh: 'Odśwież',
  refreshing: 'Odświeżam…',
  logout: 'Wyloguj',
  loading: 'Wczytuję wiadomości…',
  emptyInbox: 'Skrzynka odbiorcza jest pusta.',
  noSubject: '(bez tematu)',
  unknownSender: '(nieznany nadawca)',
  unread: 'nieprzeczytana',
  starting: 'Uruchamianie…'
}
