// -----------------------------------------------------------------------------
// One Gladys device for the Bbox TV decoder.
//
// Identity: the configuration slot ("1"), not the address: a decoder that
// gets a new IP address from the Bbox keeps its device and history.
//
// Features (category/type couples of the core table, see
// test/gladys-rules.test.js):
//   - power: television/binary, 1 when the decoder answers on the network;
//     writing 1 sends a Wake-on-LAN packet (MAC address in the configuration),
//     writing 0 is refused: the API has no standby;
//   - channel: television/channel, read only: the number of the live channel
//     (0 when none: menu, replay, an application);
//   - channel name, application: text/text, what is on screen;
//   - volume: television/volume, 0 to 100, writable;
//   - volume up/down, mute: television push buttons (Gladys 5.1+ draws them
//     as buttons). Mute sets the volume to 0 and gives the previous one back.
//
// No channel up/down, no remote keys: the Bbox API has none (README).
// Published with should_poll: false: the integration reads the decoder on its
// own timer (src/hub.js), every 5 to 60 seconds.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { hostOf } from './config.js';
import { SCREEN_TEXT, STATE_TEXT, pick } from './texts.js';

export const DEVICE_TYPE = 'decoder';
export const SLOT = '1';
export const URL_PARAM = 'DECODER_URL';
export const MAX_CHANNEL_NUMBER = 9999;

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  POWER: 'power',
  CHANNEL: 'channel',
  CHANNEL_NAME: 'channel_name',
  APPLICATION: 'application',
  VOLUME: 'volume',
  VOLUME_UP: 'volume_up',
  VOLUME_DOWN: 'volume_down',
  MUTE: 'volume_mute',
});

// Feature names, in the language chosen in the configuration (Gladys does not
// tell a device integration the user's language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.POWER]: 'Power',
    [FEATURE_KEYS.CHANNEL]: 'Channel number',
    [FEATURE_KEYS.CHANNEL_NAME]: 'Channel',
    [FEATURE_KEYS.APPLICATION]: 'Application',
    [FEATURE_KEYS.VOLUME]: 'Volume',
    [FEATURE_KEYS.VOLUME_UP]: 'Volume up',
    [FEATURE_KEYS.VOLUME_DOWN]: 'Volume down',
    [FEATURE_KEYS.MUTE]: 'Mute',
  },
  fr: {
    [FEATURE_KEYS.POWER]: 'Marche',
    [FEATURE_KEYS.CHANNEL]: 'Numéro de chaîne',
    [FEATURE_KEYS.CHANNEL_NAME]: 'Chaîne',
    [FEATURE_KEYS.APPLICATION]: 'Application',
    [FEATURE_KEYS.VOLUME]: 'Volume',
    [FEATURE_KEYS.VOLUME_UP]: 'Monter le volume',
    [FEATURE_KEYS.VOLUME_DOWN]: 'Baisser le volume',
    [FEATURE_KEYS.MUTE]: 'Muet',
  },
  de: {
    [FEATURE_KEYS.POWER]: 'Ein/Aus',
    [FEATURE_KEYS.CHANNEL]: 'Sendernummer',
    [FEATURE_KEYS.CHANNEL_NAME]: 'Sender',
    [FEATURE_KEYS.APPLICATION]: 'App',
    [FEATURE_KEYS.VOLUME]: 'Lautstärke',
    [FEATURE_KEYS.VOLUME_UP]: 'Lauter',
    [FEATURE_KEYS.VOLUME_DOWN]: 'Leiser',
    [FEATURE_KEYS.MUTE]: 'Stumm',
  },
  es: {
    [FEATURE_KEYS.POWER]: 'Encendido',
    [FEATURE_KEYS.CHANNEL]: 'Número de canal',
    [FEATURE_KEYS.CHANNEL_NAME]: 'Canal',
    [FEATURE_KEYS.APPLICATION]: 'Aplicación',
    [FEATURE_KEYS.VOLUME]: 'Volumen',
    [FEATURE_KEYS.VOLUME_UP]: 'Subir volumen',
    [FEATURE_KEYS.VOLUME_DOWN]: 'Bajar volumen',
    [FEATURE_KEYS.MUTE]: 'Silencio',
  },
};

const { TELEVISION } = DEVICE_FEATURE_TYPES;

const push = (key, type) => ({
  key,
  definition: {
    category: DEVICE_FEATURE_CATEGORIES.TELEVISION,
    type,
    read_only: false,
    has_feedback: false,
    keep_history: false,
    min: 0,
    max: 1,
  },
});

const text = (key, render) => ({
  key,
  definition: {
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
    read_only: true,
    has_feedback: false,
    keep_history: true,
    min: 0,
    max: 0,
  },
  text: render,
});

// Order = display order in Gladys.
export const FEATURES = [
  {
    key: FEATURE_KEYS.POWER,
    definition: {
      category: DEVICE_FEATURE_CATEGORIES.TELEVISION,
      type: TELEVISION.BINARY,
      read_only: false,
      has_feedback: true,
      keep_history: true,
      min: 0,
      max: 1,
    },
    value: (snapshot) => (snapshot.state === null ? null : snapshot.state === 'on' ? 1 : 0),
  },
  {
    key: FEATURE_KEYS.CHANNEL,
    definition: {
      category: DEVICE_FEATURE_CATEGORIES.TELEVISION,
      type: TELEVISION.CHANNEL,
      read_only: true,
      has_feedback: true,
      keep_history: true,
      min: 0,
      max: MAX_CHANNEL_NUMBER,
    },
    value: (snapshot) =>
      snapshot.state === null
        ? null
        : snapshot.state === 'on'
          ? Math.min(snapshot.channel?.number ?? 0, MAX_CHANNEL_NUMBER)
          : 0,
  },
  text(FEATURE_KEYS.CHANNEL_NAME, (snapshot, language) => describeScreen(snapshot, language)),
  text(FEATURE_KEYS.APPLICATION, (snapshot, language) => describeApp(snapshot, language)),
  {
    key: FEATURE_KEYS.VOLUME,
    definition: {
      category: DEVICE_FEATURE_CATEGORIES.TELEVISION,
      type: TELEVISION.VOLUME,
      read_only: false,
      has_feedback: true,
      keep_history: false,
      min: 0,
      max: 100,
    },
    // Off: the last volume read stays, nothing new to say.
    value: (snapshot) => (snapshot.state === 'on' ? snapshot.volume : null),
  },
  push(FEATURE_KEYS.VOLUME_UP, TELEVISION.VOLUME_UP),
  push(FEATURE_KEYS.VOLUME_DOWN, TELEVISION.VOLUME_DOWN),
  push(FEATURE_KEYS.MUTE, TELEVISION.VOLUME_MUTE),
];

/**
 * What the decoder shows, in words: the live channel, else the application in
 * the foreground, else the state. Null before the first reading.
 */
export function describeScreen(snapshot, language) {
  if (snapshot.state === null) {
    return null;
  }
  if (snapshot.state !== 'on') {
    return pick(STATE_TEXT[snapshot.state], language);
  }
  if (snapshot.channel) {
    return snapshot.channel.name;
  }
  return describeApp(snapshot, language) ?? pick(SCREEN_TEXT.none, language);
}

/** The application in the foreground, the state when off. */
export function describeApp(snapshot, language) {
  if (snapshot.state === null) {
    return null;
  }
  if (snapshot.state !== 'on') {
    return pick(STATE_TEXT[snapshot.state], language);
  }
  return snapshot.app?.name ?? null;
}

/** External ids of the decoder's device and features. */
export const deviceIds = (gladys) => gladys.externalIds(DEVICE_TYPE, SLOT);

/** The feature definition of a feature external id, or null. */
export function featureOf(gladys, featureExternalId) {
  const ids = deviceIds(gladys);
  return FEATURES.find(({ key }) => ids.feature(key) === featureExternalId) ?? null;
}

/** The name given in Gladys once the device is added, else "Bbox TV <address>". */
export function decoderName(gladys, url) {
  const id = deviceIds(gladys).device;
  const created = (gladys.devices ?? []).find((device) => device.external_id === id);
  return created?.name || (url ? `Bbox TV ${hostOf(url)}` : 'Bbox TV');
}

/**
 * The discovery payload of the decoder.
 * @param {object} gladys SDK client
 * @param {string} url `http://host:port`
 * @param {string} language feature names language
 */
export function buildDevice(gladys, url, language = 'fr') {
  const ids = deviceIds(gladys);
  const names = NAMES[language] ?? NAMES.en;
  return {
    name: `Bbox TV ${hostOf(url)}`,
    external_id: ids.device,
    should_poll: false,
    params: [{ name: URL_PARAM, value: url }],
    features: FEATURES.map(({ key, definition }) => ({
      ...definition,
      name: names[key],
      external_id: ids.feature(key),
    })),
  };
}

/**
 * The states of a snapshot, in the publishStates format (nothing for the
 * push buttons, nor before the first reading).
 */
export function featureStates(gladys, snapshot, language) {
  const ids = deviceIds(gladys);
  const states = [];
  for (const feature of FEATURES) {
    const externalId = ids.feature(feature.key);
    if (feature.value) {
      const value = feature.value(snapshot);
      if (value !== null && value !== undefined) {
        states.push({ device_feature_external_id: externalId, state: value });
      }
    } else if (feature.text) {
      const value = feature.text(snapshot, language);
      if (value) {
        states.push({ device_feature_external_id: externalId, text: value.slice(0, 100) });
      }
    }
  }
  return states;
}
