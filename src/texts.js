// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the screen shown on the device, the "Test the
// decoder" report, command errors. Four languages, the four of the Gladys
// interface; German says "du", Spanish "usted". test/i18n.test.js checks every
// table.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './bbox/client.js';

/** The text of a multi-language object, English when the language is missing. */
export const pick = (text, language) => text?.[language] ?? text?.en ?? '';

/** "Living room: does not answer", with the typography of each language. */
export const labelled = (name, text, language) =>
  language === 'fr' ? `${name} : ${text}` : `${name}: ${text}`;

/**
 * A failed command or action: Gladys shows in red what a handler throws, in
 * green what it returns. The message is the multi-language object.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** Apply `render` to every language of a table of texts. */
export const eachLanguage = (render) =>
  Object.fromEntries(['en', 'fr', 'de', 'es'].map((language) => [language, render(language)]));

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  notFound: {
    en: 'No Bbox decoder found on the network: enter its IP address in the configuration, or search again in Discovery.',
    fr: 'Aucun décodeur Bbox trouvé sur le réseau : saisissez son adresse IP dans la configuration, ou relancez la recherche dans Découverte.',
    de: 'Kein Bbox-Decoder im Netzwerk gefunden: Gib seine IP-Adresse in der Konfiguration ein oder suche erneut unter Erkennung.',
    es: 'No se ha encontrado ningún decodificador Bbox en la red: introduzca su dirección IP en la configuración o busque de nuevo en Descubrimiento.',
  },
  invalidAddress: {
    en: 'Address not understood, e.g. 192.168.1.20',
    fr: 'Adresse incomprise, ex. 192.168.1.20',
    de: 'Adresse nicht verstanden, z. B. 192.168.1.20',
    es: 'Dirección no válida, p. ej. 192.168.1.20',
  },
  invalidMac: {
    en: 'MAC address not understood, e.g. AA:BB:CC:DD:EE:FF',
    fr: 'Adresse MAC incomprise, ex. AA:BB:CC:DD:EE:FF',
    de: 'MAC-Adresse nicht verstanden, z. B. AA:BB:CC:DD:EE:FF',
    es: 'Dirección MAC no válida, p. ej. AA:BB:CC:DD:EE:FF',
  },
};

// One short explanation per error kind (src/bbox/client.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'does not answer (off, or wrong address)',
    fr: 'ne répond pas (éteint, ou mauvaise adresse)',
    de: 'antwortet nicht (aus oder falsche Adresse)',
    es: 'no responde (apagado o dirección incorrecta)',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'answers, but not with the Bbox API',
    fr: "répond, mais pas avec l'API Bbox",
    de: 'antwortet, aber nicht mit der Bbox-API',
    es: 'responde, pero no con la API de Bbox',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'refuses access: App ID and App Secret needed',
    fr: "refuse l'accès : App ID et App Secret nécessaires",
    de: 'verweigert den Zugriff: App ID und App Secret nötig',
    es: 'rechaza el acceso: se necesitan App ID y App Secret',
  },
  [ERROR_KINDS.TOKEN]: {
    en: 'no token from Bouygues Telecom (check App ID and App Secret)',
    fr: "pas de jeton de Bouygues Telecom (vérifiez l'App ID et l'App Secret)",
    de: 'kein Token von Bouygues Telecom (prüfe App ID und App Secret)',
    es: 'sin token de Bouygues Telecom (compruebe el App ID y el App Secret)',
  },
};

// The decoder state (device text, widget, report).
export const STATE_TEXT = {
  on: { en: 'On', fr: 'Allumé', de: 'An', es: 'Encendido' },
  off: { en: 'Off', fr: 'Éteint', de: 'Aus', es: 'Apagado' },
  unknown: { en: 'Waiting…', fr: 'En attente…', de: 'Warte…', es: 'Esperando…' },
};

// What the decoder shows when there is no live channel and no app is known.
export const SCREEN_TEXT = {
  none: { en: 'No live channel', fr: 'Pas de direct', de: 'Kein Live-Sender', es: 'Sin directo' },
};

export const ACTION_TEXT = {
  noDecoder: {
    en: 'No Bbox decoder yet: enter its address in the configuration, or run a search.',
    fr: 'Aucun décodeur Bbox pour le moment : saisissez son adresse dans la configuration, ou lancez une recherche.',
    de: 'Noch kein Bbox-Decoder: Gib seine Adresse in der Konfiguration ein oder starte eine Suche.',
    es: 'Aún no hay decodificador Bbox: introduzca su dirección en la configuración o lance una búsqueda.',
  },
  unknownDecoder: {
    en: 'This device is not the Bbox decoder of the configuration.',
    fr: "Cet appareil n'est pas le décodeur Bbox de la configuration.",
    de: 'Dieses Gerät ist nicht der Bbox-Decoder der Konfiguration.',
    es: 'Este dispositivo no es el decodificador Bbox de la configuración.',
  },
  offline: {
    en: 'The Bbox decoder does not answer: turn it on first.',
    fr: "Le décodeur Bbox ne répond pas : allumez-le d'abord.",
    de: 'Der Bbox-Decoder antwortet nicht: Schalte ihn zuerst ein.',
    es: 'El decodificador Bbox no responde: enciéndalo primero.',
  },
  noMac: {
    en: 'To turn the decoder on, enter its MAC address in the configuration (Wake-on-LAN).',
    fr: 'Pour allumer le décodeur, saisissez son adresse MAC dans la configuration (Wake-on-LAN).',
    de: 'Um den Decoder einzuschalten, gib seine MAC-Adresse in der Konfiguration ein (Wake-on-LAN).',
    es: 'Para encender el decodificador, introduzca su dirección MAC en la configuración (Wake-on-LAN).',
  },
  noStandby: {
    en: 'The Bbox API cannot put the decoder in standby: use its remote.',
    fr: "L'API Bbox ne permet pas de mettre le décodeur en veille : utilisez sa télécommande.",
    de: 'Die Bbox-API kann den Decoder nicht in den Standby schalten: Nutze seine Fernbedienung.',
    es: 'La API de Bbox no permite poner el decodificador en espera: use su mando.',
  },
  wakeRefused: {
    en: 'Gladys refused to send the Wake-on-LAN packet, check the integration logs.',
    fr: "Gladys a refusé d'envoyer le paquet Wake-on-LAN, consultez les logs de l'intégration.",
    de: 'Gladys hat das Senden des Wake-on-LAN-Pakets abgelehnt, sieh dir die Protokolle an.',
    es: 'Gladys ha rechazado enviar el paquete Wake-on-LAN, consulte los registros de la integración.',
  },
  badVolume: {
    en: 'Volume not understood: a whole number from 0 to 100.',
    fr: 'Volume incompris : un nombre entier de 0 à 100.',
    de: 'Lautstärke nicht verstanden: eine ganze Zahl von 0 bis 100.',
    es: 'Volumen no válido: un número entero de 0 a 100.',
  },
  noMessage: {
    en: 'The message is empty.',
    fr: 'Le message est vide.',
    de: 'Die Nachricht ist leer.',
    es: 'El mensaje está vacío.',
  },
  noApp: {
    en: 'No application of the decoder has this name: write it as on the Bbox home screen.',
    fr: "Aucune application du décodeur ne porte ce nom : écrivez-le comme sur l'accueil de la Bbox.",
    de: 'Keine App des Decoders hat diesen Namen: Schreib ihn wie auf dem Startbildschirm der Bbox.',
    es: 'Ninguna aplicación del decodificador tiene este nombre: escríbalo como en el inicio de la Bbox.',
  },
  noAppName: {
    en: 'Enter the name of an application.',
    fr: "Saisissez le nom d'une application.",
    de: 'Gib den Namen einer App ein.',
    es: 'Introduzca el nombre de una aplicación.',
  },
  notControllable: {
    en: 'This feature cannot be controlled.',
    fr: 'Cette fonctionnalité ne se commande pas.',
    de: 'Diese Funktion lässt sich nicht steuern.',
    es: 'Esta función no se puede controlar.',
  },
  failed: {
    en: 'The command failed, check the integration logs.',
    fr: "La commande a échoué, consultez les logs de l'intégration.",
    de: 'Der Befehl ist fehlgeschlagen, sieh dir die Protokolle der Integration an.',
    es: 'El comando ha fallado, consulte los registros de la integración.',
  },
  unknownAction: {
    en: 'Unknown button.',
    fr: 'Bouton inconnu.',
    de: 'Unbekannte Taste.',
    es: 'Botón desconocido.',
  },
};

// "Test the decoder": one line.
export const REPORT_TEXT = {
  en: { ok: 'answers', volume: 'volume', found: 'found on the network' },
  fr: { ok: 'répond', volume: 'volume', found: 'trouvé sur le réseau' },
  de: { ok: 'antwortet', volume: 'Lautstärke', found: 'im Netzwerk gefunden' },
  es: { ok: 'responde', volume: 'volumen', found: 'encontrado en la red' },
};
