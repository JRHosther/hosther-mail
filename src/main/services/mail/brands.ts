// Companies whose names are most often faked in Polish phishing mail, with the domains
// their real mail comes from. `terms` match anywhere in the sender's name (as whole
// words); `exact` only when the sender's name is just that (names that are also
// ordinary words or parts of other brands: Play, Plus, Orange, ING, Apple).

export interface Brand {
  name: string
  terms?: string[]
  exact?: string[]
  domains: string[]
}

export const BRANDS: Brand[] = [
  // banks and payments
  { name: 'PKO Bank Polski', terms: ['pko', 'ipko'], domains: ['pkobp.pl', 'ipko.pl', 'pko.pl'] },
  { name: 'Bank Pekao', terms: ['pekao'], domains: ['pekao.com.pl', 'pekao24.pl'] },
  { name: 'mBank', terms: ['mbank'], domains: ['mbank.pl', 'mbank.com.pl'] },
  { name: 'Santander', terms: ['santander'], domains: ['santander.pl', 'santander.com'] },
  {
    name: 'ING',
    terms: ['ing bank', 'ing bank slaski'],
    exact: ['ing'],
    domains: ['ing.pl', 'ing.com']
  },
  {
    name: 'BNP Paribas',
    terms: ['bnp paribas', 'bnp'],
    domains: ['bnpparibas.pl', 'bnpparibas.com']
  },
  { name: 'Bank Millennium', terms: ['millennium'], domains: ['bankmillennium.pl'] },
  { name: 'Alior Bank', terms: ['alior'], domains: ['aliorbank.pl'] },
  { name: 'Credit Agricole', terms: ['credit agricole'], domains: ['credit-agricole.pl'] },
  {
    name: 'Citi Handlowy',
    terms: ['citi handlowy', 'citibank'],
    domains: ['citibank.pl', 'citihandlowy.pl', 'citi.com']
  },
  { name: 'VeloBank', terms: ['velobank'], domains: ['velobank.pl'] },
  { name: 'Nest Bank', terms: ['nest bank', 'nestbank'], domains: ['nestbank.pl'] },
  { name: 'Revolut', terms: ['revolut'], domains: ['revolut.com'] },
  { name: 'BLIK', terms: ['blik'], domains: ['blik.com'] },
  { name: 'PayU', terms: ['payu'], domains: ['payu.pl', 'payu.com'] },
  { name: 'Przelewy24', terms: ['przelewy24'], domains: ['przelewy24.pl'] },
  { name: 'PayPal', terms: ['paypal'], domains: ['paypal.com', 'paypal.pl'] },
  // couriers
  {
    name: 'InPost',
    terms: ['inpost', 'paczkomaty inpost'],
    domains: ['inpost.pl', 'inpost.eu', 'paczkomaty.pl']
  },
  { name: 'DPD', terms: ['dpd'], domains: ['dpd.com.pl', 'dpd.pl', 'dpd.com'] },
  { name: 'DHL', terms: ['dhl'], domains: ['dhl.com', 'dhl.pl', 'dhl.de', 'dhlparcel.pl'] },
  { name: 'GLS', terms: ['gls'], domains: ['gls-poland.com', 'gls-group.eu', 'gls-group.com'] },
  {
    name: 'Poczta Polska',
    terms: ['poczta polska', 'pocztex', 'envelo'],
    domains: ['poczta-polska.pl', 'pocztex.pl', 'envelo.pl']
  },
  { name: 'UPS', terms: ['ups'], domains: ['ups.com'] },
  { name: 'FedEx', terms: ['fedex'], domains: ['fedex.com'] },
  {
    name: 'ORLEN Paczka',
    terms: ['orlen paczka', 'orlen'],
    domains: ['orlenpaczka.pl', 'orlen.pl']
  },
  // shopping
  {
    name: 'Allegro',
    terms: ['allegro'],
    domains: ['allegro.pl', 'allegromail.pl', 'allegrogroup.com']
  },
  { name: 'OLX', terms: ['olx'], domains: ['olx.pl', 'olxgroup.com'] },
  { name: 'Vinted', terms: ['vinted'], domains: ['vinted.pl', 'vinted.com'] },
  { name: 'Amazon', terms: ['amazon'], domains: ['amazon.pl', 'amazon.com', 'amazon.de'] },
  // travel (often faked towards hotels)
  { name: 'Booking.com', terms: ['booking.com'], exact: ['booking'], domains: ['booking.com'] },
  { name: 'Airbnb', terms: ['airbnb'], domains: ['airbnb.com', 'airbnb.pl'] },
  { name: 'Expedia', terms: ['expedia'], domains: ['expedia.com', 'expediapartnercentral.com'] },
  { name: 'Tripadvisor', terms: ['tripadvisor'], domains: ['tripadvisor.com', 'tripadvisor.pl'] },
  // public offices
  { name: 'ZUS', terms: ['zus', 'zaklad ubezpieczen spolecznych'], domains: ['zus.pl'] },
  {
    name: 'Ministerstwo Finansów',
    terms: [
      'urzad skarbowy',
      'e-urzad skarbowy',
      'ministerstwo finansow',
      'krajowa administracja skarbowa'
    ],
    domains: ['gov.pl', 'mf.gov.pl', 'podatki.gov.pl']
  },
  { name: 'mObywatel', terms: ['mobywatel', 'epuap'], domains: ['gov.pl'] },
  {
    name: 'Policja',
    terms: ['policja', 'cbzc'],
    domains: ['policja.gov.pl', 'policja.pl', 'gov.pl']
  },
  { name: 'NFZ', terms: ['nfz', 'narodowy fundusz zdrowia'], domains: ['nfz.gov.pl'] },
  // telecom and utilities
  { name: 'Orange', exact: ['orange', 'orange polska'], domains: ['orange.pl', 'orange.com'] },
  { name: 'Play', exact: ['play', 'play polska', 'sieć play'], domains: ['play.pl'] },
  { name: 'Plus', exact: ['plus', 'plus polska', 'sieć plus'], domains: ['plus.pl'] },
  { name: 'T-Mobile', terms: ['t-mobile', 'tmobile'], domains: ['t-mobile.pl'] },
  { name: 'PGE', terms: ['pge'], domains: ['gkpge.pl', 'pge.pl', 'pge-obrot.pl'] },
  { name: 'TAURON', terms: ['tauron'], domains: ['tauron.pl'] },
  { name: 'Enea', terms: ['enea'], domains: ['enea.pl'] },
  { name: 'Energa', terms: ['energa'], domains: ['energa.pl'] },
  { name: 'PGNiG', terms: ['pgnig'], domains: ['pgnig.pl', 'pgnigos.pl'] },
  // tech
  {
    name: 'Microsoft',
    terms: ['microsoft', 'office 365', 'microsoft 365', 'outlook'],
    domains: [
      'microsoft.com',
      'office.com',
      'outlook.com',
      'live.com',
      'microsoftonline.com',
      'office365.com'
    ]
  },
  {
    name: 'Apple',
    exact: ['apple', 'apple support', 'apple id', 'icloud'],
    domains: ['apple.com', 'icloud.com']
  },
  { name: 'Google', terms: ['google'], domains: ['google.com', 'accounts.google.com'] },
  { name: 'Netflix', terms: ['netflix'], domains: ['netflix.com'] },
  {
    name: 'Facebook',
    terms: ['facebook', 'meta business', 'instagram'],
    domains: ['facebook.com', 'facebookmail.com', 'meta.com', 'instagram.com']
  },
  // Hosther itself: fake "your mailbox is full" mail is a classic
  { name: 'Hosther', terms: ['hosther'], domains: ['hosther.pl'] }
]
