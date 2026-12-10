// -----------------------------------------------------------------------------
// An in-memory Bbox Miami decoder behind the `request` seam of the client
// (src/bbox/http.js), with the Bouygues token endpoint. Answers are built from
// the real fixtures (test/fixtures/bbox/), with the behaviors that matter: a
// live channel or an application on screen, the volume, starting an app, the
// toasts, a decoder that requires a session, one that stops answering.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { API_PATH, TOKEN_URL } from '../../src/bbox/client.js';
import { LIVE_TV_PACKAGE } from '../../src/bbox/model.js';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/bbox/${name}.json`, import.meta.url), 'utf8'));

const CHANNELS = fixture('tvchannellist');

const json = (body, status = 200) => ({ status, headers: {}, body: JSON.stringify(body) });
const empty = (status = 204, headers = {}) => ({ status, headers, body: '' });

export const CREDENTIALS = { appId: 'test-app', appSecret: 'test-secret' };

export class FakeBbox {
  /**
   * @param {object} [options]
   * @param {number} [options.channel] live channel position (0: none)
   * @param {string} [options.foreground] package of the app on screen
   * @param {number} [options.volume]
   * @param {boolean} [options.requireSession] 401 without a valid session
   */
  constructor({
    channel = 1,
    foreground = LIVE_TV_PACKAGE,
    volume = 50,
    requireSession = false,
  } = {}) {
    this.channel = channel;
    this.foreground = foreground;
    this.volume = volume;
    this.requireSession = requireSession;
    this.online = true;
    this.requests = [];
    this.toasts = [];
    this.sessions = new Set();
    this.failNext = null; // e.g. { status: 500 }, applied to the next API call
    this.failPaths = new Map(); // path → status, every time
  }

  media() {
    const live = this.foreground === LIVE_TV_PACKAGE && this.channel > 0;
    if (!live) {
      return fixture('media-error');
    }
    const answer = fixture('media-live');
    const known = CHANNELS.find((item) => Number(item.positionId) === this.channel);
    answer.mediaTitle = known ? known.mediaTitle : `Channel ${this.channel}`;
    answer.positionId = String(this.channel);
    return answer;
  }

  applications() {
    return fixture('applications').map((app) => ({
      ...app,
      appState: app.packageName === this.foreground ? 'foreground' : 'stopped',
    }));
  }

  handle(path, { method, headers = {}, body }) {
    if (method === 'POST' && path === '/security/sessionId') {
      const token = JSON.parse(body ?? '{}').token;
      if (token !== 'token-1') {
        return empty(401);
      }
      const session = `session-${this.sessions.size + 1}`;
      this.sessions.add(session);
      return empty(204, { 'x-sessionid': session });
    }
    if (this.requireSession && !this.sessions.has(headers['x-sessionid'])) {
      return empty(401);
    }
    if (this.failPaths.has(path)) {
      return empty(this.failPaths.get(path));
    }
    const failure = this.failNext;
    this.failNext = null;
    if (failure?.status) {
      return { status: failure.status, headers: {}, body: failure.body ?? '' };
    }
    const route = `${method} ${path}`;
    if (route === 'GET /media') {
      return json(this.media());
    }
    if (route === 'GET /userinterface/volume') {
      return json({ volume: String(this.volume) });
    }
    if (route === 'POST /userinterface/volume') {
      this.volume = Number(JSON.parse(body).volume);
      return empty();
    }
    if (route === 'GET /applications') {
      return json(this.applications());
    }
    if (route === 'POST /userinterface/toast') {
      this.toasts.push(JSON.parse(body).message);
      return empty();
    }
    if (method === 'POST' && path.startsWith('/applications/')) {
      const packageName = decodeURIComponent(path.slice('/applications/'.length));
      if (!this.applications().some((app) => app.packageName === packageName)) {
        return empty(404);
      }
      this.foreground = packageName;
      return empty();
    }
    return empty(404);
  }
}

/**
 * A fake network: decoders by base URL (`http://host:port`), the Bouygues
 * token endpoint; any other address does not answer.
 */
export function createNetwork(decoders = {}, { cloudOnline = true } = {}) {
  const byOrigin = new Map(Object.entries(decoders));
  const network = {
    decoders: byOrigin,
    cloudOnline,
    tokenRequests: 0,
    async request(url, options = {}) {
      const method = options.method ?? 'GET';
      if (url === TOKEN_URL) {
        network.tokenRequests += 1;
        if (!network.cloudOnline) {
          const error = new Error('getaddrinfo ENOTFOUND api.bbox.fr');
          error.code = 'ENOTFOUND';
          throw error;
        }
        const body = JSON.parse(options.body ?? '{}');
        if (body.appId !== CREDENTIALS.appId || body.appSecret !== CREDENTIALS.appSecret) {
          return { status: 401, headers: {}, body: '{"error":"invalid credentials"}' };
        }
        return empty(204, { 'x-token': 'token-1', 'x-token-validity': '4102444800000' });
      }
      const parsed = new URL(url);
      const decoder = byOrigin.get(parsed.origin);
      if (!decoder || !decoder.online) {
        const error = new Error('The operation was aborted due to timeout');
        error.code = 'ETIMEDOUT';
        throw error;
      }
      decoder.requests.push(`${method} ${parsed.pathname}`);
      if (!parsed.pathname.startsWith(API_PATH)) {
        return empty(404);
      }
      return decoder.handle(parsed.pathname.slice(API_PATH.length), { ...options, method });
    },
  };
  return network;
}
