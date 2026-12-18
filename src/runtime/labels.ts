import type { HelpLang, ShopHelpLabels } from './types'

export const LABELS: Record<HelpLang, ShopHelpLabels> = {
  de: {
    help: 'Hilfe',
    open: 'Hilfe öffnen',
    close: 'Schließen',
    back: 'Zurück',
    search: 'Hilfe durchsuchen',
    searchPlaceholder: 'Wobei können wir helfen?',
    searching: 'Suche läuft',
    noResults: 'Keine Treffer für „{q}“',
    searchFailed: 'Die Suche ist gerade nicht erreichbar.',
    forThisPage: 'Passend zu dieser Seite',
    tours: 'Touren',
    articles: 'Artikel',
    startTour: 'Tour starten',
    showMe: 'Zeigen',
    loading: 'Wird geladen',
    articleMissing: 'Dieser Artikel ist gerade nicht verfügbar.',
    seconds: '{n} Sek.',
    minutes: '{n} Min.',
    stateStarted: 'Begonnen',
    stateCompleted: 'Erledigt',
    stateAbandoned: 'Abgebrochen',
    contact: 'Kontakt',
    yourContact: 'Ihr Ansprechpartner',
    phone: 'Anrufen',
    email: 'E-Mail schreiben',
    request: 'Anfrage senden',
    requestMessage: 'Ihre Nachricht',
    requestEmail: 'Ihre E-Mail-Adresse',
    requestSend: 'Senden',
    requestSending: 'Wird gesendet',
    requestSent: 'Danke, Ihre Anfrage ist bei uns.',
    requestFailed: 'Die Anfrage konnte nicht gesendet werden. Bitte versuchen Sie es noch einmal.',
    tourUnavailable: 'Diese Tour ist gerade nicht verfügbar.',
    stepOf: 'Schritt {step} von {total}',
    next: 'Weiter',
    previous: 'Zurück',
    done: 'Fertig',
    skip: 'Tour beenden',
    useMarked: 'Probieren Sie es aus: Nutzen Sie jetzt die markierte Stelle.',
    tourWaiting: 'Die Tour läuft. Es geht weiter, sobald der nächste Schritt da ist.',
    preview: 'Vorschau',
    progressOf: '{done} von {total} erledigt',
    itemDone: 'Erledigt',
    itemOpen: 'Offen',
    markDone: 'Als erledigt markieren',
    goThere: 'Öffnen',
    hide: 'Ausblenden',
    welcomeTitle: 'Willkommen',
    welcomeText: 'Schön, dass Sie da sind. Über das Fragezeichen unten rechts finden Sie jederzeit Hilfe.',
    welcomeClose: 'Verstanden',
  },
  en: {
    help: 'Help',
    open: 'Open help',
    close: 'Close',
    back: 'Back',
    search: 'Search help',
    searchPlaceholder: 'How can we help?',
    searching: 'Searching',
    noResults: 'No results for "{q}"',
    searchFailed: 'Search is not available right now.',
    forThisPage: 'For this page',
    tours: 'Tours',
    articles: 'Articles',
    startTour: 'Start tour',
    showMe: 'Show me',
    loading: 'Loading',
    articleMissing: 'This article is not available right now.',
    seconds: '{n} sec',
    minutes: '{n} min',
    stateStarted: 'Started',
    stateCompleted: 'Done',
    stateAbandoned: 'Cancelled',
    contact: 'Contact',
    yourContact: 'Your contact',
    phone: 'Call',
    email: 'Write an email',
    request: 'Send a request',
    requestMessage: 'Your message',
    requestEmail: 'Your email address',
    requestSend: 'Send',
    requestSending: 'Sending',
    requestSent: 'Thank you, we have received your request.',
    requestFailed: 'The request could not be sent. Please try again.',
    tourUnavailable: 'This tour is not available right now.',
    stepOf: 'Step {step} of {total}',
    next: 'Next',
    previous: 'Back',
    done: 'Done',
    skip: 'End tour',
    useMarked: 'Try it: use the marked place now.',
    tourWaiting: 'The tour is running. It goes on as soon as the next step is there.',
    preview: 'Preview',
    progressOf: '{done} of {total} done',
    itemDone: 'Done',
    itemOpen: 'Open',
    markDone: 'Mark as done',
    goThere: 'Open',
    hide: 'Hide',
    welcomeTitle: 'Welcome',
    welcomeText: 'Good to have you here. The question mark at the bottom right opens help at any time.',
    welcomeClose: 'Got it',
  },
}

/** `de-AT` and `de_AT` are `de`; every other language reads English. */
export function helpLang(locale: string | null | undefined): HelpLang {
  return /^de(?:[-_]|$)/i.test(locale ?? '') ? 'de' : 'en'
}

/** The built-in texts with every override that holds a text laid over them, later ones first. */
export function resolveLabels(lang: HelpLang, ...overrides: (Partial<ShopHelpLabels> | undefined)[]): ShopHelpLabels {
  const labels = { ...LABELS[lang] }
  for (const texts of overrides) {
    for (const [key, text] of Object.entries(texts ?? {})) {
      if (typeof text === 'string' && text.trim()) labels[key as keyof ShopHelpLabels] = text
    }
  }
  return labels
}

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => key in values ? String(values[key]) : match)
}

/** 45 reads as seconds, 60 and more as minutes, rounded up. */
export function formatDuration(seconds: number | null | undefined, labels: ShopHelpLabels): string {
  if (!seconds || seconds < 0) return ''
  return seconds < 60 ? fill(labels.seconds, { n: seconds }) : fill(labels.minutes, { n: Math.ceil(seconds / 60) })
}
