// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// One decoder. Its address is optional: left empty, the integration looks for
// it on the network (mDNS, through the Gladys core).
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Reading intervals offered in the configuration, in seconds.
export const POLL_INTERVALS = ['5', '10', '30', '60'];

// The local API of the decoder listens on this port.
export const DEFAULT_PORT = 8080;

export const DEFAULT_CONFIG = {
  decoder_address: '',
  mac_address: '',
  app_id: '',
  poll_interval: '10',
  language: 'fr',
};

/**
 * Parse the address typed by the user into a base URL: an IP or a host name,
 * with an optional port (`192.0.2.30`, `192.0.2.30:8080`, `http://bbox.lan/`).
 * HTTP only (the decoder has no HTTPS), port 8080 by default, path dropped.
 * @param {unknown} raw
 * @returns {string|null} `http://host:port`, null when unusable
 */
export function parseDecoderUrl(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const text = raw.trim();
  if (!text) {
    return null;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' || !url.hostname || url.username || url.password) {
    return null;
  }
  return `http://${url.hostname}:${url.port || DEFAULT_PORT}`;
}

/** Host part shown to the user: no scheme, no default port. */
export const hostOf = (url) =>
  url.replace(/^http:\/\//, '').replace(new RegExp(`:${DEFAULT_PORT}$`), '');

/**
 * A MAC address in any usual notation (`AA:BB:…`, `aa-bb-…`, `aabb…`),
 * returned as `aa:bb:cc:dd:ee:ff`, or null.
 * @param {unknown} raw
 */
export function parseMac(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const hex = raw
    .trim()
    .replace(/[\s:.-]/g, '')
    .toLowerCase();
  if (!/^[0-9a-f]{12}$/.test(hex)) {
    return null;
  }
  return hex.match(/../g).join(':');
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const text = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');
  const pick = (key, list) => {
    const value = source[key] === undefined || source[key] === null ? '' : String(source[key]);
    return list.includes(value) ? value : DEFAULT_CONFIG[key];
  };

  const typedAddress = text('decoder_address');
  const url = typedAddress ? parseDecoderUrl(typedAddress) : null;
  const typedMac = text('mac_address');
  const mac = typedMac ? parseMac(typedMac) : null;
  const appId = text('app_id');
  const appSecret = text('app_secret');

  return {
    // null with an empty address: look for the decoder on the network.
    url,
    discover: !typedAddress,
    invalidAddress: Boolean(typedAddress) && !url,
    mac,
    invalidMac: Boolean(typedMac) && !mac,
    // Both or nothing: one without the other cannot open a session.
    credentials: appId && appSecret ? { appId, appSecret } : null,
    pollIntervalMs: Number(pick('poll_interval', POLL_INTERVALS)) * 1000,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
