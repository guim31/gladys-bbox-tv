// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, Gladys 5.1+).
//
//   - `remote`: what the decoder shows (channel or application, volume), and
//     the volume −, volume + and mute buttons; "Turn on" (Wake-on-LAN) while
//     the decoder is off, when a MAC address is configured (setting to hide it);
//   - `apps`: four application buttons, names chosen in the settings; the app
//     on screen carries a check mark (never the `primary` style, invisible in
//     dark mode).
//
// The decoder is the one of the configuration: there is only one.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { findApplication } from './bbox/model.js';
import { describeApp, describeScreen } from './devices.js';
import { WIDGET_KEYS } from './hub.js';
import { ACTION_TEXT, ActionFailure, ERROR_TEXT, STATE_TEXT, pick } from './texts.js';

// Action keys of the buttons: permanent once published, unique per widget.
export const REMOTE_ACTIONS = Object.freeze({
  POWER: 'power',
  VOLUME_DOWN: 'volume_down',
  VOLUME_UP: 'volume_up',
  MUTE: 'mute',
});
export const APP_ACTIONS = Object.freeze(['app_1', 'app_2', 'app_3', 'app_4']);

// Applications when the settings say nothing (those the decoder has).
export const DEFAULT_APPS = Object.freeze(['Netflix', 'YouTube', 'france.tv', 'ARTE']);

const ACTIVE_ICON = 'check-circle';

export const TEXT = {
  pick: {
    en: 'No Bbox decoder yet: enter its address in the configuration of the integration, or run a search.',
    fr: "Aucun décodeur Bbox pour le moment : saisissez son adresse dans la configuration de l'intégration, ou lancez une recherche.",
    de: 'Noch kein Bbox-Decoder: Gib seine Adresse in der Konfiguration der Integration ein oder starte eine Suche.',
    es: 'Aún no hay decodificador Bbox: introduzca su dirección en la configuración de la integración o lance una búsqueda.',
  },
  noApps: {
    en: 'The applications are read when the decoder is on.',
    fr: 'Les applications se lisent quand le décodeur est allumé.',
    de: 'Die Apps werden gelesen, wenn der Decoder an ist.',
    es: 'Las aplicaciones se leen cuando el decodificador está encendido.',
  },
  unknownApps: {
    en: 'Not on the decoder:',
    fr: 'Absentes du décodeur :',
    de: 'Nicht auf dem Decoder:',
    es: 'No están en el decodificador:',
  },
  screen: { en: 'On screen', fr: 'À l’écran', de: 'Auf dem Bildschirm', es: 'En pantalla' },
  volume: { en: 'Volume', fr: 'Volume', de: 'Lautstärke', es: 'Volumen' },
  turnOn: { en: 'Turn on', fr: 'Allumer', de: 'Einschalten', es: 'Encender' },
  volumeDown: { en: 'Volume −', fr: 'Volume −', de: 'Leiser', es: 'Volumen −' },
  volumeUp: { en: 'Volume +', fr: 'Volume +', de: 'Lauter', es: 'Volumen +' },
  mute: { en: 'Mute', fr: 'Muet', de: 'Stumm', es: 'Silencio' },
};

// Toasts after a tap (≤ 200 characters).
export const DONE_TEXT = {
  en: {
    wake: 'Wake-on-LAN sent: the decoder takes a few seconds to start.',
    already: 'Nothing to do: the decoder already answers.',
    volume: (value) => `Volume ${value}.`,
    muted: 'Sound muted.',
    app: (name) => `${name} started.`,
  },
  fr: {
    wake: 'Wake-on-LAN envoyé : le décodeur met quelques secondes à démarrer.',
    already: 'Rien à faire : le décodeur répond déjà.',
    volume: (value) => `Volume ${value}.`,
    muted: 'Son coupé.',
    app: (name) => `${name} lancé.`,
  },
  de: {
    wake: 'Wake-on-LAN gesendet: Der Decoder braucht ein paar Sekunden zum Starten.',
    already: 'Nichts zu tun: Der Decoder antwortet bereits.',
    volume: (value) => `Lautstärke ${value}.`,
    muted: 'Ton aus.',
    app: (name) => `${name} gestartet.`,
  },
  es: {
    wake: 'Wake-on-LAN enviado: el decodificador tarda unos segundos en arrancar.',
    already: 'Nada que hacer: el decodificador ya responde.',
    volume: (value) => `Volumen ${value}.`,
    muted: 'Sonido silenciado.',
    app: (name) => `${name} iniciado.`,
  },
};

const t = (text, language) => pick(text, language);
const fit = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const toast = (render) =>
  Object.fromEntries(Object.entries(DONE_TEXT).map(([lang, text]) => [lang, render(text)]));

function message(text, language) {
  return {
    ttl_seconds: 300,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

/** The status rows: the decoder state, what is on screen, the volume. */
function statusRows(hub, record, language) {
  const { snapshot } = record;
  const state = snapshot.state ?? 'unknown';
  const stateRow = {
    label: fit(hub.name(), 40),
    icon: state === 'on' ? 'tv' : 'power',
    value:
      record.error && (!record.answered || record.error.kind !== 'unreachable')
        ? fit(t(ERROR_TEXT[record.error.kind], language), 40)
        : t(STATE_TEXT[state], language),
    color:
      state === 'on'
        ? WIDGET_COLORS.SUCCESS
        : state === 'off'
          ? WIDGET_COLORS.NEUTRAL
          : WIDGET_COLORS.WARNING,
  };
  if (state !== 'on') {
    return [stateRow];
  }
  const rows = [
    stateRow,
    {
      label: t(TEXT.screen, language),
      icon: snapshot.channel ? 'hash' : 'grid',
      value: fit(describeScreen(snapshot, language), 40),
      color: WIDGET_COLORS.INFO,
    },
  ];
  if (snapshot.volume !== null) {
    rows.push({
      label: t(TEXT.volume, language),
      icon: snapshot.volume === 0 ? 'volume-x' : 'volume-2',
      value: snapshot.volume,
      color: WIDGET_COLORS.INFO,
    });
  }
  return rows;
}

const button = (label, icon, key, params) => ({
  type: 'button',
  label: fit(label, 24),
  icon,
  style: 'secondary',
  action: params ? { key, params } : { key },
});

// --- Remote ------------------------------------------------------------------

export function remoteButtons(hub, record, settings, language) {
  const buttons = [];
  if (record.snapshot.state !== 'on' && hub.config.mac && !settings?.hide_power) {
    buttons.push(button(t(TEXT.turnOn, language), 'power', REMOTE_ACTIONS.POWER));
  }
  if (!settings?.hide_volume) {
    buttons.push(
      button(t(TEXT.volumeDown, language), 'volume-1', REMOTE_ACTIONS.VOLUME_DOWN),
      button(t(TEXT.volumeUp, language), 'volume-2', REMOTE_ACTIONS.VOLUME_UP),
    );
  }
  if (!settings?.hide_mute) {
    buttons.push(button(t(TEXT.mute, language), 'volume-x', REMOTE_ACTIONS.MUTE));
  }
  return buttons;
}

async function getRemote(hub, { settings, language = 'en' }) {
  const record = hub.record;
  if (!record) {
    return message(TEXT.pick, language);
  }
  return {
    ttl_seconds: 30,
    components: [
      { type: 'status', items: statusRows(hub, record, language) },
      ...remoteButtons(hub, record, settings, language),
    ],
  };
}

async function actRemote(hub, { actionKey, settings }) {
  const device = settings?.device || null;
  switch (actionKey) {
    case REMOTE_ACTIONS.POWER: {
      const sent = await hub.setPower(device, true);
      return { message: toast((text) => (sent ? text.wake : text.already)) };
    }
    case REMOTE_ACTIONS.VOLUME_DOWN:
    case REMOTE_ACTIONS.VOLUME_UP: {
      const volume = await hub.stepVolume(device, actionKey === REMOTE_ACTIONS.VOLUME_UP ? 1 : -1);
      return { message: toast((text) => text.volume(volume)) };
    }
    case REMOTE_ACTIONS.MUTE: {
      const muted = await hub.toggleMute(device);
      const volume = hub.record?.snapshot.volume ?? 0;
      return { message: toast((text) => (muted ? text.muted : text.volume(volume))) };
    }
    default:
      throw new ActionFailure(ACTION_TEXT.unknownAction);
  }
}

// --- Applications ------------------------------------------------------------

/** The four names of the settings, defaults where a slot is empty. */
export function appNames(settings = {}) {
  return APP_ACTIONS.map((key, index) => {
    const value = settings?.[key];
    return typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_APPS[index];
  });
}

async function getApps(hub, { settings, language = 'en' }) {
  const record = hub.record;
  if (!record) {
    return message(TEXT.pick, language);
  }
  if (record.apps.length === 0) {
    return {
      ttl_seconds: 30,
      components: [
        { type: 'status', items: statusRows(hub, record, language).slice(0, 1) },
        { type: 'text', variant: 'caption', text: t(TEXT.noApps, language) },
      ],
    };
  }
  const current = record.snapshot.state === 'on' ? record.snapshot.app?.packageName : null;
  const buttons = [];
  const unknown = [];
  appNames(settings).forEach((name, index) => {
    const app = findApplication(record.apps, name);
    if (!app) {
      unknown.push(name);
      return;
    }
    buttons.push(
      button(app.name, app.packageName === current ? ACTIVE_ICON : 'play', APP_ACTIONS[index], {
        name,
      }),
    );
  });
  // The decoder row of the remote (errors included), with the app on screen.
  const [stateRow] = statusRows(hub, record, language);
  const app = record.snapshot.state === 'on' ? describeApp(record.snapshot, language) : null;
  const components = [
    { type: 'status', items: [app ? { ...stateRow, value: fit(app, 40) } : stateRow] },
    ...buttons,
  ];
  if (unknown.length) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: fit(`${t(TEXT.unknownApps, language)} ${unknown.join(', ')}`, 200),
    });
  }
  return { ttl_seconds: 30, components };
}

async function actApps(hub, { actionKey, params = {}, settings }) {
  const index = APP_ACTIONS.indexOf(actionKey);
  if (index === -1) {
    throw new ActionFailure(ACTION_TEXT.unknownAction);
  }
  // The name travels with the button: the settings may have changed since.
  const name =
    typeof params.name === 'string' && params.name.trim() ? params.name : appNames(settings)[index];
  const app = await hub.launchApp(settings?.device || null, name);
  return { message: toast((text) => text.app(app.name)) };
}

export const WIDGETS = {
  [WIDGET_KEYS.REMOTE]: { get: getRemote, action: actRemote },
  [WIDGET_KEYS.APPS]: { get: getApps, action: actApps },
};
