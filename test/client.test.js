// -----------------------------------------------------------------------------
// The Bbox API client and the parsers, on the real answers of the fixtures.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API_PATH, BboxClient, ERROR_KINDS, TOKEN_URL } from '../src/bbox/client.js';
import {
  findApplication,
  foregroundApp,
  parseApplications,
  parseMedia,
  parseVolume,
} from '../src/bbox/model.js';
import { CREDENTIALS, FakeBbox, createNetwork, fixture } from './helpers/fakeBbox.js';

const URL_1 = 'http://192.0.2.30:8080';

const client = (decoder, options = {}) => {
  const network = createNetwork({ [URL_1]: decoder });
  return { network, client: new BboxClient({ url: URL_1, request: network.request, ...options }) };
};

test('the parsers read the real answers', () => {
  assert.deepEqual(parseMedia(fixture('media-live')), { number: 1, name: 'TF1' });
  assert.equal(parseMedia(fixture('media-error')), null);
  assert.equal(parseMedia({ mediaService: 'VOD', mediaState: 'play', positionId: '3' }), null);
  assert.equal(parseVolume(fixture('volume')), 50);
  assert.equal(parseVolume({ volume: '130' }), 100);
  assert.equal(parseVolume({ volume: 'x' }), null);
  assert.equal(parseVolume({}), null);
  const apps = parseApplications(fixture('applications'));
  assert.equal(foregroundApp(apps).name, 'BBOX TV');
  // Non-breaking spaces of the real answer become plain spaces.
  assert.ok(apps.some((app) => app.name === 'Google Play Films et séries'));
  assert.equal(findApplication(apps, 'com.netflix.ninja').name, 'Netflix');
  assert.equal(findApplication(apps, 'arte').packageName, 'tv.arte.plus7');
  assert.equal(findApplication(apps, 'Google Play Films').leanback, true);
  // An app hidden from the home screen is not found by its name.
  assert.equal(findApplication(apps, 'Services Google Play'), null);
  assert.equal(findApplication(apps, ''), null);
});

test('the calls: paths, methods, bodies', async () => {
  const decoder = new FakeBbox();
  const { client: api } = client(decoder);
  await api.setVolume(12);
  assert.equal(decoder.volume, 12);
  await api.startApplication('com.netflix.ninja');
  await api.showToast('Hi');
  assert.deepEqual(decoder.requests, [
    `POST ${API_PATH}/userinterface/volume`,
    `POST ${API_PATH}/applications/com.netflix.ninja`,
    `POST ${API_PATH}/userinterface/toast`,
  ]);
  assert.deepEqual(decoder.toasts, ['Hi']);
});

test('the errors: no answer, not the API, refused', async () => {
  const decoder = new FakeBbox();
  const { client: api } = client(decoder);
  decoder.online = false;
  await assert.rejects(api.getMedia(), { kind: ERROR_KINDS.UNREACHABLE });
  decoder.online = true;
  decoder.failNext = { status: 200, body: '<html>' };
  await assert.rejects(api.getMedia(), { kind: ERROR_KINDS.PROTOCOL });
  decoder.failNext = { status: 200, body: '[1]' };
  await assert.rejects(api.getMedia(), { kind: ERROR_KINDS.PROTOCOL });
  decoder.failNext = { status: 403 };
  await assert.rejects(api.getMedia(), { kind: ERROR_KINDS.AUTH });
  await assert.rejects(api.startApplication('nope'), { kind: ERROR_KINDS.PROTOCOL, status: 404 });
});

test('the session: token from the cloud, kept until its validity, session header', async () => {
  let now = 1_000;
  const decoder = new FakeBbox({ requireSession: true });
  const { network, client: api } = client(decoder, {
    credentials: CREDENTIALS,
    now: () => now,
  });
  await api.getMedia();
  await api.getVolume();
  assert.equal(network.tokenRequests, 1);
  assert.equal(decoder.sessions.size, 1);
  now += 51 * 60_000; // past the session age: a new session, same token
  await api.getMedia();
  assert.equal(network.tokenRequests, 1);
  assert.equal(decoder.sessions.size, 2);
});

test('the session: wrong credentials, cloud unreachable, session refused', async () => {
  const decoder = new FakeBbox({ requireSession: true });
  const wrong = client(decoder, { credentials: { appId: 'a', appSecret: 'b' } });
  await assert.rejects(wrong.client.getMedia(), { kind: ERROR_KINDS.TOKEN, status: 401 });

  const offline = client(decoder, { credentials: CREDENTIALS });
  offline.network.cloudOnline = false;
  await assert.rejects(offline.client.getMedia(), { kind: ERROR_KINDS.TOKEN });

  const refusing = client(decoder, { credentials: CREDENTIALS });
  const request = refusing.client.request;
  refusing.client.request = async (url, options) =>
    url === TOKEN_URL
      ? { status: 204, headers: { 'x-token': 'stale' }, body: '' }
      : request(url, options);
  await assert.rejects(refusing.client.getMedia(), { kind: ERROR_KINDS.AUTH });
  assert.equal(refusing.client.token, null, 'a token the decoder refuses is dropped');
});
