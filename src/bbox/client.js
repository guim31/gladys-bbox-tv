// -----------------------------------------------------------------------------
// Client of the local API of the Bbox Miami decoder ("Bbox API", documented by
// Bouygues Telecom for the developers of the BboxLab program):
// `http://<decoder>:8080/api.bbox.lan/v0`. What the integration uses:
//   - GET  /media                  what is on screen: live channel or not;
//   - GET  /userinterface/volume   `{ "volume": "50" }`;
//   - POST /userinterface/volume   `{ "volume": 30 }` → 204;
//   - GET  /applications           the installed apps, one is "foreground";
//   - POST /applications/<package> start an app → 204;
//   - POST /userinterface/toast    show a message on the TV → 204.
//
// Security, as the official SDKs (BboxLab/bboxapi-library, MIT) do it: an
// App ID and App Secret given by Bouygues Telecom are exchanged for a token
// on its cloud (`POST https://api.bbox.fr/v1.3/security/token` → 204,
// headers `x-token`, `x-token-validity`), the token for a session on the
// decoder (`POST /security/sessionId` → 204, header `x-sessionid`), and the
// session goes in the `x-sessionid` header of every call. Without
// credentials, the calls go without a session: a decoder that requires one
// answers 401/403, reported as such.
//
// The API has no remote keys, no standby and no channel change: those exist
// only in the infrared remote (and the Android TV remote protocol).
// -----------------------------------------------------------------------------

import { httpRequest } from './http.js';

export const API_PATH = '/api.bbox.lan/v0';
export const TOKEN_URL = 'https://api.bbox.fr/v1.3/security/token';

export const ERROR_KINDS = Object.freeze({
  UNREACHABLE: 'unreachable', // no answer: off, unplugged, wrong address
  PROTOCOL: 'protocol', // an answer, but not the Bbox API
  AUTH: 'auth', // the decoder wants a session (App ID / App Secret)
  TOKEN: 'token', // the Bouygues cloud refused or did not give a token
});

// A session is renewed after this long even if the decoder still takes it.
const SESSION_MAX_AGE_MS = 50 * 60_000;
// When the cloud does not say how long its token lasts.
const DEFAULT_TOKEN_MS = 60 * 60_000;
// After a refused or failed token request, wait this long before asking the
// Bouygues cloud again (the readings run every few seconds).
const TOKEN_RETRY_MS = 5 * 60_000;

export class BboxError extends Error {
  constructor(kind, message, { cause, status } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'BboxError';
    this.kind = kind;
    this.status = status;
  }
}

const header = (headers, name) => {
  const value = headers?.[name] ?? headers?.[name.toLowerCase()];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
};

export class BboxClient {
  /**
   * @param {object} options
   * @param {string} options.url `http://host:port`
   * @param {{ appId: string, appSecret: string }|null} [options.credentials]
   * @param {Function} [options.request] HTTP seam (src/bbox/http.js)
   * @param {() => number} [options.now]
   * @param {number} [options.timeoutMs]
   */
  constructor({ url, credentials = null, request = httpRequest, now, timeoutMs = 5000 }) {
    this.base = `${url}${API_PATH}`;
    this.credentials = credentials;
    this.request = request;
    this.now = now ?? (() => Date.now());
    this.timeoutMs = timeoutMs;
    this.token = null; // { value, until }
    this.tokenFailure = null; // { error, until }
    this.session = null; // { value, until }
  }

  async send(url, { method = 'GET', headers = {}, json } = {}) {
    const options = { method, headers: { ...headers }, timeoutMs: this.timeoutMs };
    if (json !== undefined) {
      options.headers['content-type'] = 'application/json';
      options.body = JSON.stringify(json);
    }
    try {
      return await this.request(url, options);
    } catch (err) {
      throw new BboxError(ERROR_KINDS.UNREACHABLE, `no answer (${err.code ?? err.message})`, {
        cause: err,
      });
    }
  }

  // --- Security ----------------------------------------------------------------

  async getToken() {
    if (this.token && this.now() < this.token.until) {
      return this.token.value;
    }
    if (this.tokenFailure && this.now() < this.tokenFailure.until) {
      throw this.tokenFailure.error;
    }
    try {
      return await this.requestToken();
    } catch (err) {
      this.tokenFailure = { error: err, until: this.now() + TOKEN_RETRY_MS };
      throw err;
    }
  }

  async requestToken() {
    let answer;
    try {
      answer = await this.request(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(this.credentials),
        timeoutMs: this.timeoutMs,
      });
    } catch (err) {
      throw new BboxError(
        ERROR_KINDS.TOKEN,
        `Bouygues cloud unreachable (${err.code ?? err.message})`,
        {
          cause: err,
        },
      );
    }
    const value = header(answer.headers, 'x-token');
    if (answer.status >= 300 || !value) {
      throw new BboxError(ERROR_KINDS.TOKEN, `token refused (HTTP ${answer.status})`, {
        status: answer.status,
      });
    }
    // x-token-validity: the end of validity, in milliseconds since 1970.
    const validity = Number(header(answer.headers, 'x-token-validity'));
    const until =
      Number.isFinite(validity) && validity > this.now()
        ? validity - 60_000
        : this.now() + DEFAULT_TOKEN_MS;
    this.token = { value, until };
    this.tokenFailure = null;
    return value;
  }

  async openSession() {
    const token = await this.getToken();
    const answer = await this.send(`${this.base}/security/sessionId`, {
      method: 'POST',
      json: { token },
    });
    const value = header(answer.headers, 'x-sessionid');
    if (answer.status >= 300 || !value) {
      // A token the decoder does not take: get a new one next time.
      this.token = null;
      throw new BboxError(
        answer.status === 401 || answer.status === 403 ? ERROR_KINDS.AUTH : ERROR_KINDS.PROTOCOL,
        `session refused (HTTP ${answer.status})`,
        { status: answer.status },
      );
    }
    this.session = { value, until: this.now() + SESSION_MAX_AGE_MS };
    return value;
  }

  async sessionHeaders() {
    if (!this.credentials) {
      return {};
    }
    const value =
      this.session && this.now() < this.session.until
        ? this.session.value
        : await this.openSession();
    return { 'x-sessionid': value };
  }

  // --- Calls -------------------------------------------------------------------

  /**
   * One API call. Resolves with the parsed JSON body (null for a 204).
   * A session the decoder no longer takes is renewed once.
   */
  async call(path, { method = 'GET', json } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      const headers = await this.sessionHeaders();
      const answer = await this.send(`${this.base}${path}`, { method, headers, json });
      if ((answer.status === 401 || answer.status === 403) && this.credentials && attempt === 0) {
        this.session = null;
        continue;
      }
      if (answer.status === 401 || answer.status === 403) {
        throw new BboxError(ERROR_KINDS.AUTH, `access refused (HTTP ${answer.status})`, {
          status: answer.status,
        });
      }
      if (answer.status < 200 || answer.status >= 300) {
        throw new BboxError(ERROR_KINDS.PROTOCOL, `HTTP ${answer.status}`, {
          status: answer.status,
        });
      }
      if (answer.status === 204 || !answer.body?.trim()) {
        return null;
      }
      try {
        return JSON.parse(answer.body);
      } catch {
        throw new BboxError(ERROR_KINDS.PROTOCOL, 'the answer is not JSON');
      }
    }
  }

  async getObject(path) {
    const body = await this.call(path);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BboxError(ERROR_KINDS.PROTOCOL, `unexpected answer to ${path}`);
    }
    return body;
  }

  /** What is on screen (live channel or not). */
  getMedia() {
    return this.getObject('/media');
  }

  getVolume() {
    return this.getObject('/userinterface/volume');
  }

  async setVolume(volume) {
    await this.call('/userinterface/volume', { method: 'POST', json: { volume } });
  }

  async getApplications() {
    const body = await this.call('/applications');
    if (!Array.isArray(body)) {
      throw new BboxError(ERROR_KINDS.PROTOCOL, 'unexpected answer to /applications');
    }
    return body;
  }

  async startApplication(packageName) {
    await this.call(`/applications/${encodeURIComponent(packageName)}`, { method: 'POST' });
  }

  async showToast(message) {
    await this.call('/userinterface/toast', { method: 'POST', json: { message } });
  }
}
