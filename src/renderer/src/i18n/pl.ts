import type { ErrorCode } from '@shared/errors'

/** Polish plural: 1 obrazek, 2–4 obrazki, 5+ obrazków (12–14 → obrazków). */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one
  const d = n % 10
  const dd = n % 100
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many
}

/** Messages that tell the user to contact support get the support button right next to them. */
export function suggestsSupport(text: string): boolean {
  return /supportu/i.test(text)
}

/** Every user-facing error: plain Polish, one concrete action. */
export const errorMessages: Record<ErrorCode, string> = {
  INVALID_EMAIL:
    'To nie wygląda na adres e-mail — sprawdź, czy jest wpisany w całości, np. jan@firma.pl.',
  DOMAIN_NOT_HOSTHER:
    'Ten adres nie jest obsługiwany przez Hosther — sprawdź, czy jest wpisany bez literówek.',
  AUTH_FAILED: 'Hasło jest nieprawidłowe — wpisz je ponownie albo kliknij „Nie pamiętam hasła”.',
  SESSION_EXPIRED: 'Hasło do skrzynki zostało zmienione — zaloguj się ponownie nowym hasłem.',
  OFFLINE: 'Brak połączenia z internetem — sprawdź Wi-Fi lub kabel i spróbuj ponownie.',
  SERVER_UNREACHABLE:
    'Nie możemy połączyć się z serwerem poczty — spróbuj za chwilę, a jeśli to nie minie, napisz do supportu.',
  TLS_ERROR:
    'Nie udało się bezpiecznie połączyć z serwerem — napisz do supportu Hosther, pomożemy.',
  TIMEOUT: 'Serwer długo nie odpowiada — spróbuj ponownie za chwilę.',
  TOO_MANY_ATTEMPTS: 'Zbyt wiele prób logowania — odczekaj kilka minut i spróbuj ponownie.',
  NOT_LOGGED_IN: 'Zaloguj się, aby zobaczyć pocztę.',
  FOLDER_NOT_FOUND: 'Ten folder już nie istnieje — wybierz inny folder z listy.',
  MESSAGE_NOT_FOUND:
    'Tej wiadomości już nie ma na serwerze — mogła zostać usunięta lub przeniesiona. Odśwież listę.',
  MESSAGE_TOO_LARGE:
    'Ta wiadomość jest zbyt duża, żeby ją tu wyświetlić — otwórz ją w poczcie przez przeglądarkę.',
  SAVE_FAILED: 'Nie udało się zapisać pliku — wybierz inny folder, np. Pulpit, i spróbuj ponownie.',
  NO_RECIPIENTS: 'Dodaj co najmniej jednego odbiorcę w polu „Do”.',
  SCHEDULE_INVALID: 'Wybierz termin co najmniej minutę od teraz, najdalej za rok.',
  INVALID_RECIPIENT: 'Jeden z adresów jest niepoprawny — popraw adresy zaznaczone na czerwono.',
  RECIPIENT_REJECTED:
    'Serwer odrzucił jednego z odbiorców — sprawdź, czy adresy są wpisane poprawnie, i wyślij ponownie.',
  SEND_TOO_LARGE:
    'Wiadomość jest za duża — usuń część załączników albo wyślij je w kilku osobnych wiadomościach.',
  SEND_TEMPORARY:
    'Serwer chwilowo nie przyjął wiadomości — spróbuj ponownie za kilka minut. Treść jest zapisana.',
  SMTP_AUTH_FAILED:
    'Serwer nie pozwolił wysłać wiadomości z tego konta — napisz do supportu Hosther, pomożemy.',
  ATTACHMENT_TOO_LARGE:
    'Ten plik jest za duży, żeby wysłać go mailem (wszystkie załączniki razem do ok. 18 MB) — udostępnij go np. przez link do chmury.',
  LINK_FILE_TOO_LARGE:
    'Ten plik ma ponad 500 MB — tak dużego pliku nie wyślemy. Spakuj go albo podziel na mniejsze części.',
  LINK_MAILBOX_FULL:
    'Masz już na serwerze Hosther duże pliki o łącznej wielkości 2 GB — poczekaj, aż starsze wygasną (7 dni po wysłaniu), albo usuń je w wysłanych wiadomościach („Usuń plik z serwera”).',
  LINK_SERVER_FULL:
    'Miejsce na duże pliki w Hosther chwilowo się skończyło — spróbuj jutro albo napisz do supportu Hosther.',
  LINK_UPLOAD_FAILED:
    'Nie udało się wgrać pliku — sprawdź internet i kliknij „Spróbuj ponownie” przy pliku.',
  LINK_SCHEDULE_TOO_LATE:
    'Wiadomość z dużym plikiem możesz zaplanować najwyżej 6 dni naprzód — niewysłany plik czeka na serwerze tylko 7 dni. Wybierz wcześniejszy termin.',
  TEMPLATE_FILE_MISSING:
    'Nie ma już pliku z tego szablonu — dołącz go jeszcze raz w Ustawieniach → Szablony.',
  ATTACHMENT_READ_FAILED:
    'Nie udało się odczytać pliku — sprawdź, czy nie jest otwarty w innym programie, i spróbuj ponownie.',
  COMPOSE_EXPIRED: 'Ta wiadomość została już zamknięta — otwórz ją ponownie z folderu Robocze.',
  INVALID_FOLDER_NAME:
    'Tej nazwy nie można użyć — wpisz inną (bez znaków / \\ * % " i nie taką jak foldery systemowe).',
  FOLDER_EXISTS: 'Folder o takiej nazwie już istnieje — wybierz inną nazwę.',
  FOLDER_HAS_SUBFOLDERS: 'Ten folder ma podfoldery — najpierw usuń lub przenieś podfoldery.',
  FOLDER_NOT_EDITABLE: 'Tego folderu nie można zmieniać — to folder systemowy.',
  NO_TRASH_FOLDER: 'Na serwerze brakuje folderu Kosz — napisz do supportu Hosther, pomożemy.',
  MOVE_NOT_SUPPORTED:
    'Serwer nie pozwala bezpiecznie przenosić wiadomości — napisz do supportu Hosther, pomożemy.',
  CONTACT_INVALID:
    'Sprawdź dane kontaktu — potrzebny jest co najmniej jeden poprawny adres e-mail, a telefon może zawierać tylko cyfry, spacje, +, -, ( ).',
  CONTACT_NOT_FOUND: 'Tego kontaktu już nie ma — mógł zostać usunięty. Odśwież listę.',
  GROUP_EXISTS: 'Grupa o takiej nazwie już istnieje — wybierz inną nazwę.',
  IMAGE_TOO_LARGE:
    'Ten obrazek jest za duży do podpisu (najwyżej 300 KB) — zmniejsz go albo wybierz mniejszy plik.',
  IMAGE_INVALID: 'To nie wygląda na obrazek — wybierz plik PNG, JPG, GIF albo WebP.',
  CURRENT_PASSWORD_WRONG:
    'Obecne hasło jest nieprawidłowe — wpisz to, którym logujesz się teraz do poczty.',
  PASSWORD_TOO_WEAK:
    'Nowe hasło jest za słabe — użyj co najmniej 8 znaków z wielką i małą literą, cyfrą i znakiem specjalnym (np. ! ? #) albo co najmniej 14 znaków.',
  PASSWORD_SAME: 'Nowe hasło jest takie samo jak obecne — wpisz inne.',
  PASSWORD_MISMATCH: 'Hasła się różnią — wpisz nowe hasło dwa razy tak samo.',
  PANEL_UNAVAILABLE:
    'Nie możemy teraz połączyć się z panelem Hosther — spróbuj za kilka minut, a jeśli to nie minie, napisz do supportu.',
  DATE_IN_PAST: 'Ta data już minęła — wybierz dzisiejszą albo późniejszą.',
  FORWARD_TO_SELF: 'Nie można przekierować poczty na ten sam adres — wpisz inny.',
  AUTOREPLY_EMPTY: 'Wpisz treść automatycznej odpowiedzi.',
  DATE_RANGE_INVALID: 'Koniec urlopu jest wcześniej niż początek — popraw daty.',
  QUOTA_UNKNOWN:
    'Serwer nie podaje rozmiaru skrzynki, więc nie da się wyliczyć potrzebnego miejsca — napisz do supportu Hosther.',
  ACCOUNT_LIMIT:
    'W programie może być najwyżej 5 skrzynek — wyloguj się z jednej, żeby dodać nową.',
  ACCOUNT_EXISTS: 'Ta skrzynka jest już w programie — wybierz ją z listy pod adresem na górze.',
  RESET_CODE_WRONG:
    'Ten kod jest nieprawidłowy albo już nieważny — sprawdź 6 cyfr z wiadomości albo wyślij nowy kod.',
  RECOVERY_SAME_AS_MAILBOX:
    'Adres zapasowy musi być inny niż ta skrzynka — wpisz np. swój prywatny adres.',
  RESET_OFF:
    'Zmiana hasła kodem jest chwilowo niedostępna — napisz do supportu Hosther, zmienimy hasło za Ciebie.',
  UNKNOWN: 'Coś poszło nie tak — spróbuj ponownie, a jeśli to się powtórzy, napisz do supportu.'
}

export const t = {
  appName: 'Hosther Mail',
  folders: 'Foldery',
  loadOlder: 'Wczytaj starsze',
  loadingOlder: 'Wczytuję…',
  emptyFolder: 'W tym folderze nie ma wiadomości.',
  selectMessage: 'Wybierz wiadomość z listy, aby ją przeczytać.',
  openingMessage: 'Otwieram wiadomość…',
  from: 'Od',
  to: 'Do',
  cc: 'DW',
  attachments: 'Załączniki',
  save: 'Zapisz',
  imagesBlocked: (n: number) =>
    `Zablokowano ${n} ${plural(n, 'obrazek', 'obrazki', 'obrazków')} z internetu, żeby chronić Twoją prywatność.`,
  showImages: 'Pokaż obrazki',
  messageBody: 'Treść wiadomości',
  reconnecting: 'Brak połączenia z serwerem poczty — łączę ponownie…',
  serverDown:
    'Serwer poczty Hosther chwilowo nie odpowiada. To nie jest problem z Twoim komputerem ani internetem — Twoje wiadomości są bezpieczne. Program połączy się sam, gdy serwer wróci.',
  noticeLabel: {
    outage: 'Awaria',
    maintenance: 'Planowane prace',
    news: 'Nowość',
    offer: 'Oferta Hosther'
  },
  noticeMore: 'Więcej',
  noticeClose: 'Zamknij komunikat',
  unreadCount: (n: number) => `${n} nieprzeczytanych`,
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
  accountMenu: 'Moje konto',
  mailboxes: 'Skrzynki',
  addMailbox: 'Dodaj skrzynkę',
  addMailboxIntro:
    'Wpisz adres i hasło kolejnej skrzynki w Hosther. Przełączasz je potem tutaj — kliknij adres na górze.',
  addMailboxButton: 'Dodaj',
  addingMailbox: 'Łączę…',
  logoutThis: 'Wyloguj z tej skrzynki',
  otherUnread: (n: number) => `${n} nieprzeczytanych w innych skrzynkach`,
  mailboxExpired: (email: string) =>
    `Hasło do skrzynki ${email} przestało działać, więc wylogowaliśmy ją z programu.`,
  loginAgain: 'Zaloguj ponownie',
  migrateMail: 'Przenieś pocztę z innej skrzynki',
  statsConsentTitle: 'Pomożesz nam ulepszać Hosther Mail?',
  statsConsentText:
    'Program może raz w tygodniu wysyłać do Hosther anonimowe statystyki. Dzięki nim wiemy, co poprawić.',
  statsConsentSent:
    'Wysyłamy: wersję programu i Windowsa, liczbę skrzynek oraz to, jak często używasz poszczególnych funkcji i jakie błędy się pojawiły — same liczby.',
  statsConsentNever: 'Nigdy nie wysyłamy treści wiadomości, adresów e-mail, tematów ani haseł.',
  statsConsentPrivacy:
    'Statystyki przechowujemy 13 miesięcy. Zdanie możesz zmienić w każdej chwili w Ustawieniach.',
  statsConsentYes: 'Tak, wysyłaj',
  statsConsentNo: 'Nie, dziękuję',
  statsSetting: 'Wysyłaj do Hosther anonimowe statystyki (raz w tygodniu)',
  statsSettingHint:
    'Same liczby: wersja programu i systemu, użycie funkcji, błędy. Nigdy treść wiadomości, adresy ani hasła.',
  surveyInvite: 'Masz minutę? Powiedz nam, jak Ci się pracuje z programem.',
  surveyOpen: 'Odpowiedz',
  surveyLater: 'Nie teraz',
  surveyNever: 'Nie pytaj teraz (zapytamy za pół roku)',
  surveyQuestion: 'Jak chętnie poleciłabyś lub poleciłbyś Hosther Mail znajomym?',
  surveyLow: '0 — wcale',
  surveyHigh: '10 — bardzo chętnie',
  surveyComment: 'Co możemy zrobić lepiej? (nieobowiązkowe)',
  surveyContact: (email: string) =>
    `Możecie się ze mną skontaktować w tej sprawie (dołączymy adres ${email})`,
  surveyPrivacy: 'Odpowiedź trafia do Hosther. Bez zaznaczenia powyżej jest anonimowa.',
  surveySend: 'Wyślij',
  surveySending: 'Wysyłam…',
  surveyThanks: 'Dziękujemy za odpowiedź!',
  vacationMenu: 'Jadę na urlop…',
  vacationDialogTitle: 'Jadę na urlop',
  vacationPreview: 'Taką odpowiedź dostanie każdy, kto napisze do Ciebie w tym czasie:',
  vacationPickDates: 'Wybierz daty urlopu — gotowy tekst pojawi się tutaj.',
  vacationTurnOn: 'Włącz automatyczną odpowiedź',
  vacationOnToast: (day: string) =>
    `Automatyczna odpowiedź jest włączona do ${day} (włącznie). Udanego urlopu!`,
  autoreplyBarUntil: (day: string) => `Automatyczna odpowiedź jest włączona do ${day} (włącznie).`,
  autoreplyBarOn: 'Automatyczna odpowiedź jest włączona.',
  autoreplyTurnOff: 'Wyłącz',
  autoreplyChange: 'Zmień',
  autoreplyTurnedOff: 'Automatyczna odpowiedź wyłączona.',
  loading: 'Wczytuję wiadomości…',
  emptyInbox: 'Skrzynka odbiorcza jest pusta.',
  noSubject: '(bez tematu)',
  unknownSender: '(nieznany nadawca)',
  unread: 'nieprzeczytana',
  starting: 'Uruchamianie…',

  // compose
  compose: 'Napisz',
  reply: 'Odpowiedz',
  replyAll: 'Odpowiedz wszystkim',
  forward: 'Przekaż',
  newMessage: 'Nowa wiadomość',
  bcc: 'UDW',
  showCcBcc: 'DW / UDW',
  subject: 'Temat',
  bodyPlaceholder: 'Napisz wiadomość…',
  recipientsHint: 'Wpisz adres i naciśnij Enter',
  removeRecipient: (a: string) => `Usuń ${a}`,
  send: 'Wyślij',
  sending: 'Wysyłam…',
  sendingIn: (s: number) => `Wysyłam za ${s} s…`,
  undo: 'Cofnij',
  close: 'Zamknij',
  closeHint: 'Wiadomość zostanie zapisana w folderze Robocze.',
  discard: 'Odrzuć',
  attachFile: 'Dołącz plik',
  dropFiles: 'Upuść pliki, aby je dołączyć',
  removeAttachment: (n: string) => `Usuń załącznik ${n}`,
  linkAsk: (name: string, size: string) =>
    `„${name}” (${size}) jest za duży na załącznik. Wyślemy go jako link ważny 7 dni — odbiorca pobierze plik ze strony Hosther. Dobrze?`,
  linkAskYes: 'Wyślij jako link',
  linkAskNo: 'Nie dołączaj',
  linkWaiting: 'czeka',
  linkUploading: (pct: number) => `Wgrywanie ${pct}%`,
  linkReady: 'link, 7 dni',
  linkFailed: 'nie wgrano',
  linkRetry: 'Spróbuj ponownie',
  linkProgress: (name: string) => `Wgrywanie pliku ${name}`,
  sendingWaitUpload: 'Czekam na wgranie pliku…',
  fileLinkBanner: (name: string, date: string) =>
    `W tej wiadomości jest link do pliku „${name}” — działa do ${date}.`,
  fileLinkRemove: 'Usuń plik z serwera',
  fileLinkRemoveQ: (name: string) =>
    `Usunąć plik „${name}” z serwera? Odbiorcy nie pobiorą go już z linku. Tego nie da się cofnąć.`,
  fileLinkRemoved: 'Plik usunięty z serwera — link już nie działa.',
  showQuote: 'Pokaż cytowaną wiadomość',
  hideQuote: 'Ukryj cytowaną wiadomość',
  quotedMessage: 'Cytowana wiadomość',
  savedAt: (time: string) => `Zapisano w Roboczych o ${time}`,
  savedLocally: 'Zapisano na tym komputerze (bez połączenia z serwerem)',
  sent: 'Wiadomość wysłana.',
  sentNoCopy: 'Wiadomość wysłana, ale nie udało się zapisać jej kopii w folderze Wysłane.',
  confirmNoSubject: 'Wysłać wiadomość bez tematu?',
  confirmForgotAttachment:
    'W treści jest mowa o załączniku, ale żaden plik nie jest dołączony. Wysłać mimo to?',
  confirmDiscard: 'Odrzucić tę wiadomość? Szkic zostanie usunięty i nie da się go przywrócić.',
  sendAnyway: 'Wyślij mimo to',
  // send later
  sendLater: 'Wyślij później',
  sendLaterTomorrow: 'Jutro rano, 8:00',
  sendLaterMonday: 'W poniedziałek rano, 8:00',
  sendLaterPick: 'Wybierz dzień i godzinę',
  schedule: 'Zaplanuj',
  scheduledToast: (when: string) =>
    `Wiadomość zostanie wysłana ${when}. Czeka w folderze Zaplanowane — program musi być wtedy włączony.`,
  scheduledInfo: (when: string) => `Zaplanowana wysyłka: ${when}.`,
  sendNow: 'Wyślij teraz',
  cancelSchedule: 'Anuluj wysyłkę',
  scheduleCancelled:
    'Wysyłka anulowana. Wiadomość jest w folderze Robocze — możesz ją poprawić i wysłać.',
  scheduledSentToast: (subject: string) =>
    `Wysłano zaplanowaną wiadomość „${subject || '(bez tematu)'}”.`,
  scheduledFailedToast: (subject: string) =>
    `Nie udało się wysłać zaplanowanej wiadomości „${subject || '(bez tematu)'}”. Czeka w folderze Zaplanowane.`,
  missedQuestion: (subject: string, to: string, when: string) =>
    `Wiadomość „${subject || '(bez tematu)'}” do ${to} miała zostać wysłana ${when}, ale program był wtedy wyłączony. Wysłać ją teraz?`,
  openScheduled: 'Otwórz',
  // invoices
  invoicesSorted: (n: number) =>
    `Przeniesiono ${n} ${plural(n, 'fakturę', 'faktury', 'faktur')} do folderu Faktury.`,
  invoicesFound: (n: number) =>
    `W Odebranych ${plural(n, 'jest', 'są', 'jest')} ${n} ${plural(n, 'faktura', 'faktury', 'faktur')}. Przenieść je do folderu Faktury? Nowe faktury program będzie odkładał tam sam.`,
  moveInvoices: 'Przenieś',
  leaveInvoices: 'Nie, zostaw',
  sortedInvoiceInfo: 'Program odłożył tę wiadomość do folderu Faktury.',
  notInvoice: 'To nie faktura',
  notInvoiceDone:
    'Wiadomość wróciła do Odebranych. Poczty od tego nadawcy program nie będzie już odkładał.',
  sortInvoicesSetting: 'Odkładaj faktury do folderu Faktury',
  sortInvoicesHint:
    'Nowe maile z fakturą w załączniku trafiają do osobnego folderu (gdy program jest włączony).',
  // mistake protection: recipient typos
  confirmTypo: (typed: string, meant: string) =>
    `Czy chodziło o ${meant}? Wpisany adres ${typed} wygląda na literówkę.`,
  fixAddress: 'Popraw',
  back: 'Wróć',
  addressFixed: 'Adres poprawiony. Sprawdź odbiorców i kliknij Wyślij.',
  typoHint: (meant: string) => `Możliwa literówka. Czy chodziło o ${meant}?`,
  newAddress: 'nowy',
  newAddressHint: 'Pierwsza wiadomość na ten adres: sprawdź, czy jest poprawny.',
  addAttachment: 'Dodaj załącznik',
  cancel: 'Anuluj',
  recovered: (subject: string) =>
    `Masz niedokończoną wiadomość${subject ? ` „${subject}”` : ''}, która nie została zapisana na serwerze.`,
  openRecovered: 'Otwórz',
  // editor toolbar
  bold: 'Pogrubienie',
  italic: 'Kursywa',
  underline: 'Podkreślenie',
  bulletList: 'Lista punktowana',
  orderedList: 'Lista numerowana',
  link: 'Link',
  linkAddress: 'Adres linku',
  insertLink: 'Wstaw link',
  removeLink: 'Usuń link',
  invalidLink: 'Wpisz adres zaczynający się od https:// lub adres e-mail.',
  // organizing
  delete: 'Usuń',
  deleteForever: 'Usuń na zawsze',
  moveTo: 'Przenieś do…',
  markUnread: 'Oznacz jako nieprzeczytane',
  markRead: 'Oznacz jako przeczytane',
  flag: 'Ważne',
  unflag: 'Nieważne',
  flaggedLabel: 'ważna',
  spam: 'To spam',
  notSpam: 'To nie spam',
  // mistake protection: suspicious mail
  warningDanger: 'Uwaga, ten mail może być fałszywy',
  warningCaution: 'Zachowaj ostrożność',
  warningAdvice:
    'Nie klikaj w linki, nie otwieraj załączników i nie podawaj haseł ani danych do przelewu. W razie wątpliwości zadzwoń do nadawcy na znany Ci numer.',
  moveToSpam: 'Przenieś do spamu',
  suspiciousLabel: 'podejrzana wiadomość',
  movedToTrash: 'Wiadomość przeniesiona do Kosza.',
  movedTo: (folder: string) => `Wiadomość przeniesiona do folderu ${folder}.`,
  deletedForever: 'Wiadomość usunięta na zawsze.',
  confirmDeleteForever: 'Usunąć tę wiadomość na zawsze? Tego nie da się cofnąć.',
  emptyFolderAction: (folder: string) => `Opróżnij ${folder}`,
  confirmEmpty: (folder: string, n: number) =>
    `Usunąć na zawsze ${n} ${plural(n, 'wiadomość', 'wiadomości', 'wiadomości')} z folderu ${folder}? Tego nie da się cofnąć.`,
  emptied: (folder: string) => `Folder ${folder} jest pusty.`,
  newFolder: 'Nowy folder',
  newSubfolder: 'Nowy podfolder',
  renameFolder: 'Zmień nazwę',
  deleteFolder: 'Usuń folder',
  folderName: 'Nazwa folderu',
  create: 'Utwórz',
  rename: 'Zmień',
  folderMenu: (name: string) => `Opcje folderu ${name}`,
  confirmDeleteFolder: (name: string, n: number) =>
    n > 0
      ? `Usunąć folder „${name}”? ${n} ${plural(n, 'wiadomość trafi', 'wiadomości trafią', 'wiadomości trafi')} do Kosza.`
      : `Usunąć pusty folder „${name}”?`,
  quota: (used: string, limit: string) => `Zajęte ${used} z ${limit}`,
  quotaUsed: (used: string) => `Zajęte ${used}`,
  quotaAlmostFull:
    'Skrzynka jest prawie pełna — gdy się zapełni, nowe wiadomości przestaną do Ciebie docierać.',
  quotaFilling: 'Skrzynka się zapełnia — warto zrobić miejsce.',
  cleanupOpen: 'Posprzątaj największe maile',
  buySpace: 'Dokup miejsce',
  cleanupTitle: 'Największe wiadomości',
  cleanupIntro:
    'Zaznacz wiadomości, których już nie potrzebujesz. Trafią do Kosza — z Kosza można je jeszcze przywrócić.',
  cleanupLoading: 'Szukam największych wiadomości…',
  cleanupNone: 'Nie ma dużych wiadomości (ponad 0,5 MB) poza Koszem i Spamem.',
  cleanupSelected: (count: number, size: string) =>
    count === 0 ? 'Nic nie zaznaczono' : `Zaznaczone: ${count} — ${size}`,
  cleanupMove: 'Przenieś zaznaczone do Kosza',
  cleanupMoved: (count: number) =>
    count === 1 ? 'Przeniesiono 1 wiadomość do Kosza.' : `Przeniesiono do Kosza: ${count}.`,
  cleanupTrash: (size: string) => `Kosz zajmuje ${size}.`,
  cleanupJunk: (size: string) => `Spam zajmuje ${size}.`,
  cleanupEmptyTrash: 'Opróżnij Kosz',
  cleanupEmptyJunk: 'Opróżnij Spam',
  cleanupEmptyTrashQuestion: (size: string) =>
    `Opróżnić Kosz, żeby odzyskać ${size}? Wiadomości z Kosza zostaną usunięte na zawsze — tego nie da się cofnąć.`,
  cleanupEmptyJunkQuestion: (size: string) =>
    `Opróżnić Spam (${size})? Wiadomości zostaną usunięte na zawsze — tego nie da się cofnąć.`,
  cleanupAfterMove: (size: string) =>
    `Wiadomości są w Koszu, ale nadal zajmują miejsce. Opróżnić Kosz, żeby odzyskać ${size}? Tego nie da się cofnąć.`,
  cleanupNotNow: 'Nie teraz',
  cleanupEmptied: 'Kosz opróżniony.',
  cleanupJunkEmptied: 'Spam opróżniony.',
  cleanupSelectAll: 'Zaznacz wszystkie',
  // settings tabs and personalization
  tabGeneral: 'Ogólne',
  tabWriting: 'Pisanie',
  tabTemplates: 'Szablony',
  tabTrusted: 'Zaufani nadawcy',
  tabMailbox: 'Moja skrzynka',
  // my mailbox: quota, automatic reply, forwarding
  quotaTitle: 'Zapełnienie skrzynki',
  quotaUnknown: 'Serwer nie podaje zapełnienia tej skrzynki.',
  mailboxLoading: 'Wczytuję ustawienia skrzynki…',
  tryAgain: 'Spróbuj ponownie',
  saving: 'Zapisuję…',
  autoreplyTitle: 'Automatyczna odpowiedź',
  autoreplyEnable: 'Odpowiadaj automatycznie na przychodzące wiadomości',
  vacationTitle: 'Wstaw tekst o urlopie',
  vacationFrom: 'Urlop od',
  vacationTo: 'do',
  vacationInsert: 'Wstaw tekst',
  autoreplyStartsNow:
    'Automatyczna odpowiedź zacznie działać od razu po zapisaniu — serwer nie pozwala ustawić dnia rozpoczęcia. Najlepiej zapisz ją w ostatnim dniu przed urlopem.',
  autoreplyText: 'Treść odpowiedzi',
  autoreplyLastDay: 'Ostatni dzień wysyłania odpowiedzi (opcjonalnie)',
  autoreplyNoEnd: 'Bez daty końca',
  autoreplySave: 'Zapisz automatyczną odpowiedź',
  autoreplyOn: 'Zapisano. Automatyczna odpowiedź jest włączona.',
  autoreplyOnUntil: (day: string) =>
    `Zapisano. Automatyczna odpowiedź jest włączona do ${day} (włącznie), potem wyłączy się sama.`,
  autoreplyOff: 'Zapisano. Automatyczna odpowiedź jest wyłączona.',
  forwardTitle: 'Przekierowanie',
  forwardHint:
    'Kopia każdej przychodzącej wiadomości trafi też na podane adresy. Wiadomości zostają w tej skrzynce.',
  forwardNone: 'Przekierowanie jest wyłączone.',
  forwardAddLabel: 'Dodaj adres',
  forwardAdd: 'Dodaj',
  forwardRemove: (address: string) => `Usuń ${address} z przekierowania`,
  forwardDuplicate: 'Ten adres już jest na liście.',
  forwardTooMany: (max: number) => `Można przekierować na najwyżej ${max} adresów.`,
  forwardExternal:
    'Na adresy w innych domenach (np. Gmail) część przekierowanych wiadomości może trafiać do spamu.',
  forwardPassword: 'Wpisz hasło do poczty, aby zapisać przekierowanie',
  forwardSave: 'Zapisz przekierowanie',
  forwardSaved: 'Zapisano przekierowanie.',
  forwardOff: 'Zapisano. Przekierowanie jest wyłączone.',
  mailboxUnsaved:
    'Masz niezapisane zmiany w automatycznej odpowiedzi lub przekierowaniu — zamknąć bez zapisywania?',
  closeWithoutSaving: 'Zamknij bez zapisywania',
  changePassword: 'Zmień hasło',
  changingPassword: 'Zmieniam hasło…',
  currentPassword: 'Obecne hasło',
  newPassword: 'Nowe hasło',
  repeatPassword: 'Powtórz nowe hasło',
  passwordRules:
    'Nowe hasło: co najmniej 8 znaków, w tym wielka i mała litera, cyfra i znak specjalny (np. ! ? #) — albo co najmniej 14 dowolnych znaków.',
  recoveryTitle: 'Adres zapasowy',
  recoveryHint:
    'Gdy zapomnisz hasła, wyślemy na ten adres kod do jego zmiany. Najlepiej podaj adres, do którego masz dostęp bez tej skrzynki, np. prywatny.',
  recoveryNone: 'Nie ustawiono adresu zapasowego.',
  recoveryCurrent: (address: string) => `Kod do zmiany hasła wyślemy na: ${address}`,
  recoveryAddressLabel: 'Adres zapasowy',
  recoveryPassword: 'Wpisz hasło do poczty, aby zapisać adres zapasowy',
  recoverySend: 'Wyślij kod na ten adres',
  recoverySending: 'Wysyłam kod…',
  recoveryCodeSent: (address: string) =>
    `Wysłaliśmy kod na ${address}. Otwórz tamtą skrzynkę i wpisz tutaj 6 cyfr z wiadomości (kod jest ważny 15 minut).`,
  recoveryCodeLabel: 'Kod z wiadomości',
  recoveryConfirm: 'Potwierdź',
  recoveryConfirming: 'Sprawdzam…',
  recoverySaved: 'Zapisano adres zapasowy.',
  recoveryChange: 'Zmień adres',
  recoveryRemove: 'Usuń adres',
  recoveryRemovePassword: 'Wpisz hasło do poczty, aby usunąć adres zapasowy',
  recoveryRemoved: 'Usunięto adres zapasowy.',
  recoveryCancel: 'Anuluj',
  forgotPassword: 'Nie pamiętam hasła',
  resetTitle: 'Zmiana zapomnianego hasła',
  resetIntro:
    'Wyślemy kod na adres zapasowy tej skrzynki. Hasło zmieni się dopiero, gdy wpiszesz kod.',
  resetSend: 'Wyślij kod',
  resetSending: 'Wysyłam…',
  resetSentTo: (hint: string) => `Wysłaliśmy kod na ${hint}. Kod jest ważny 15 minut.`,
  resetSentMaybe:
    'Jeśli ta skrzynka ma adres zapasowy, wysłaliśmy na niego kod. Kod jest ważny 15 minut.',
  resetNoMail:
    'Nie przyszedł kod albo nie masz adresu zapasowego? Napisz do supportu Hosther — zmienimy hasło za Ciebie.',
  resetResend: 'Wyślij kod jeszcze raz',
  resetSubmit: 'Zmień hasło i zaloguj się',
  resetSubmitting: 'Zmieniam hasło…',
  resetBack: 'Wróć do logowania',
  resetDone:
    'Hasło zmienione. Pamiętaj, żeby wpisać nowe hasło także w telefonie i innych programach pocztowych.',
  passwordChanged:
    'Hasło zmienione. Ten program już go używa. Na telefonie, w poczcie przez przeglądarkę i w innych programach wpisz nowe hasło.',
  textSize: 'Wielkość tekstu w programie',
  textSizes: { normal: 'Normalna', large: 'Duża', xlarge: 'Bardzo duża' } as Record<string, string>,
  theme: 'Wygląd',
  themes: { system: 'Jak w systemie', light: 'Jasny', dark: 'Ciemny' } as Record<string, string>,
  writingFont: 'Czcionka nowych wiadomości',
  writingSize: 'Rozmiar czcionki',
  fontPreview: 'Tak będzie wyglądał Twój tekst u odbiorcy.',
  signatureSimple: 'Prosty podpis',
  signatureHtml: 'Kod HTML (gotowa stopka)',
  signatureHtmlHint:
    'Wklej kod stopki, np. od grafika. Obrazki z internetu zostaną wbudowane w podpis, żeby odbiorcy widzieli je od razu.',
  signaturePreview: 'Podgląd podpisu',
  insertImage: 'Wstaw obrazek',
  includeSignature: 'Dołącz podpis',
  sigWizardOpen: 'Utwórz stopkę z kreatora',
  sigWizardTitle: 'Kreator stopki',
  sigWizardHint: 'Wypełnij, co chcesz — każde pole jest opcjonalne.',
  sigName: 'Imię i nazwisko',
  sigRole: 'Stanowisko',
  sigCompany: 'Nazwa firmy',
  sigPhone: 'Telefon',
  sigWebsite: 'Strona internetowa',
  sigEmail: 'Adres e-mail',
  sigAddress: 'Adres',
  sigLogo: 'Logo',
  sigLogoAdd: 'Dodaj logo…',
  sigLogoChange: 'Zmień logo…',
  sigLogoRemove: 'Usuń logo',
  sigWizardEmpty: 'Wpisz cokolwiek powyżej — tu zobaczysz, jak będzie wyglądać stopka.',
  sigWizardReplaces:
    'Stopka z kreatora zastąpi obecną. Zostanie zapisana dopiero po kliknięciu „Zapisz”.',
  sigWizardInsert: 'Wstaw stopkę',
  remindIfNoReply: 'Przypomnij mi, jeśli nikt nie odpowie w ciągu',
  remindAfter: 'Po ilu dniach przypomnieć',
  remindDaysOption: (d: number) => (d === 1 ? '1 dnia' : `${d} dni`),
  noReplyQuestion: (subject: string, to: string, day: string) =>
    `Nikt nie odpowiedział na wiadomość „${subject || '(bez tematu)'}” do ${to}, wysłaną ${day}. Napisać ponownie?`,
  writeAgain: 'Napisz ponownie',
  remindLater: 'Później',
  stopReminding: 'Nie przypominaj',
  reminderInfo: (day: string) =>
    `Jeśli nikt nie odpowie, program przypomni Ci o tej wiadomości ${day}.`,
  reminderStopped: 'Program nie będzie przypominać o tej wiadomości.',
  signatureLabel: 'Podpis',
  templatesHint:
    'Gotowe wiadomości, które wstawisz w oknie pisania przyciskiem „Wstaw szablon…” — także z tematem i plikami, np. „Cennik” z plikiem cennik.pdf.',
  newTemplate: 'Nowy szablon',
  templateName: 'Nazwa szablonu',
  templateText: 'Treść szablonu',
  templateSubject: 'Temat (nieobowiązkowy)',
  templateAddFile: 'Dołącz plik do szablonu',
  templateFilesLabel: 'Pliki szablonu',
  templateFilesHint:
    'Program zapisze własną kopię pliku. Gdy plik się zmieni (np. nowy cennik), usuń go z szablonu i dołącz jeszcze raz.',
  removeTemplateFile: (n: string) => `Usuń plik ${n} z szablonu`,
  deleteTemplate: 'Usuń szablon',
  noTemplates: 'Nie masz jeszcze szablonów.',
  insertTemplate: 'Wstaw szablon…',
  trustedHint:
    'Od tych nadawców obrazki pokazują się od razu. Skrypty są nadal blokowane, a linki nadal wymagają potwierdzenia.',
  noTrusted: 'Nie ma zaufanych nadawców. Dodasz ich przyciskiem przy zablokowanych obrazkach.',
  removeTrusted: 'Usuń',
  alwaysShowFrom: (email: string) => `Zawsze pokazuj od ${email}`,
  imagesFromTrusted: 'Obrazki od tego nadawcy są zawsze pokazywane.',
  // contacts
  contacts: 'Kontakty',
  mail: 'Poczta',
  allContacts: 'Wszystkie kontakty',
  collected: 'Zebrane adresy',
  collectedHint:
    'Adresy, na które wysłano wiadomości z tej skrzynki. Zapisują się same — możesz je dodać do kontaktów albo usunąć.',
  groups: 'Grupy',
  newGroup: 'Nowa grupa',
  groupName: 'Nazwa grupy',
  renameGroup: 'Zmień nazwę grupy',
  deleteGroup: 'Usuń grupę',
  confirmDeleteGroup: (name: string) =>
    `Usunąć grupę „${name}”? Kontakty zostaną, znikną tylko z tej grupy.`,
  groupMenu: (name: string) => `Opcje grupy ${name}`,
  newContact: 'Nowy kontakt',
  searchContacts: 'Szukaj w kontaktach',
  noContacts: 'Nie ma tu jeszcze kontaktów.',
  noCollected: 'Nie ma jeszcze zebranych adresów — pojawią się po wysłaniu wiadomości.',
  selectContact: 'Wybierz kontakt z listy albo dodaj nowy.',
  name: 'Imię i nazwisko',
  emailN: (n: number) => (n === 1 ? 'Adres e-mail' : `Adres e-mail ${n}`),
  addEmail: '+ Dodaj kolejny adres',
  phone: 'Telefon',
  company: 'Firma',
  note: 'Notatka',
  inGroups: 'Grupy',
  saveContact: 'Zapisz',
  deleteContact: 'Usuń kontakt',
  confirmDeleteContact: (name: string) => `Usunąć kontakt „${name}”?`,
  writeTo: 'Napisz',
  contactSaved: 'Zapisano kontakt.',
  addToContacts: 'Dodaj do kontaktów',
  addedToContacts: 'Dodano do kontaktów.',
  alreadyInContacts: 'Ten adres jest już w kontaktach.',
  usedTimes: (n: number) => `${n} ${plural(n, 'raz', 'razy', 'razy')}`,
  groupMembers: (n: number) => `${n} ${plural(n, 'osoba', 'osoby', 'osób')}`,
  suggestions: 'Podpowiedzi adresów',
  // search
  searchIn: (folder: string) => `Szukaj w: ${folder}`,
  searching: 'Szukam…',
  resultsFor: (q: string) => `Wyniki dla „${q}”`,
  clearSearch: 'Wyczyść',
  noResults: (folder: string) =>
    `Nic nie znaleziono w folderze ${folder} — sprawdź pisownię albo poszukaj w innym folderze.`,
  // settings
  settings: 'Ustawienia',
  senderName: 'Imię i nazwisko (widoczne dla odbiorców)',
  signature: 'Podpis (dodawany do nowych wiadomości)',
  saveSettings: 'Zapisz',
  settingsSaved: 'Zapisano ustawienia.',
  // support
  supportShort: 'Napisz do supportu',
  supportPreparing: 'Sprawdzamy połączenie i przygotowujemy diagnostykę…',
  supportNotLoggedIn:
    'Bez zalogowania nie możemy wysłać wiadomości z programu. Napisz do nas ze swojego zwykłego programu pocztowego — najważniejsze informacje wpiszemy za Ciebie.',
  supportMailboxDown:
    'Twoja skrzynka nie działa teraz poprawnie, więc nie wyślemy wiadomości z programu. Napisz do nas z innego programu pocztowego albo z telefonu — najważniejsze informacje wpiszemy za Ciebie.',
  supportFileHint:
    'Możesz też zapisać plik z diagnostyką i dołączyć go do wiadomości. Nie ma w nim haseł ani treści maili.',
  supportMailto: 'Napisz e-mail',
  supportSave: 'Zapisz diagnostykę na dysku',
  supportSaved: 'Zapisano plik z diagnostyką.',
  supportShowReport: 'Zobacz, co wysyłamy',
  supportComposeNote:
    'Dołączyliśmy plik z diagnostyką (bez haseł i treści maili). Opisz poniżej, co się dzieje — np. co klikasz i jaki komunikat widzisz.',
  supportReportTitle: 'Diagnostyka dla supportu Hosther'
}
