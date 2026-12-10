// -----------------------------------------------------------------------------
// The hub against fake Bbox decoders (real API answers): states, sessions,
// discovery, commands, scene events, failures shown in red, self polling.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, parseDecoderUrl, parseMac } from '../src/config.js';
import { FEATURE_KEYS } from '../src/devices.js';
import { TRIGGERS, pickDecoder } from '../src/hub.js';
import { ActionFailure } from '../src/texts.js';
import { CREDENTIALS, fixture } from './helpers/fakeBbox.js';
import {
  FakeBbox,
  MDNS_ANSWER,
  URL_1,
  URL_2,
  createAll,
  createWorld,
  decoderOf,
  deviceId,
  featureId,
} from './helpers/world.js';

const NETFLIX = 'com.netflix.ninja';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return { ...w, decoder: decoderOf(w, options?.url ?? URL_1) };
}

const state = (w, key) => w.fake.lastState(featureId(w.gladys, key));

/** Asserts a promise fails with an ActionFailure carrying the four languages. */
async function failsWith(promise, pattern) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof ActionFailure, `ActionFailure expected, got ${err}`);
    assert.deepEqual(Object.keys(err.message).sort(), ['de', 'en', 'es', 'fr']);
    assert.match(err.message.en, pattern);
    return true;
  });
}

// --- Configuration --------------------------------------------------------------

test('the configuration: address, MAC address, credentials both or nothing', () => {
  assert.equal(parseDecoderUrl('192.0.2.30'), 'http://192.0.2.30:8080');
  assert.equal(parseDecoderUrl(' http://bbox.lan:8081/x '), 'http://bbox.lan:8081');
  assert.equal(parseDecoderUrl('https://192.0.2.30'), null);
  assert.equal(parseDecoderUrl('http://user:pw@192.0.2.30'), null);
  assert.equal(parseMac('AA-BB-CC-DD-EE-0F'), 'aa:bb:cc:dd:ee:0f');
  assert.equal(parseMac('aabb.ccdd.ee0f'), 'aa:bb:cc:dd:ee:0f');
  assert.equal(parseMac('AA:BB:CC'), null);

  const empty = normalizeConfig({});
  assert.equal(empty.discover, true);
  assert.equal(empty.url, null);
  assert.equal(empty.pollIntervalMs, 10_000);
  assert.equal(empty.language, 'fr');
  assert.equal(normalizeConfig({ app_id: 'x' }).credentials, null);
  assert.deepEqual(normalizeConfig({ app_id: ' x ', app_secret: 'y' }).credentials, {
    appId: 'x',
    appSecret: 'y',
  });
  const wrong = normalizeConfig({ decoder_address: 'ftp://x', mac_address: 'nope' });
  assert.equal(wrong.invalidAddress, true);
  assert.equal(wrong.discover, false);
  assert.equal(wrong.invalidMac, true);
  assert.equal(normalizeConfig({ poll_interval: '7' }).pollIntervalMs, 10_000);
});

// --- States -------------------------------------------------------------------------

test('a live channel: number, name, the TV application, the volume', async (t) => {
  const w = await world(t);
  assert.equal(state(w, FEATURE_KEYS.POWER), 1);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 1);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL_NAME), 'TF1');
  assert.equal(state(w, FEATURE_KEYS.APPLICATION), 'BBOX TV');
  assert.equal(state(w, FEATURE_KEYS.VOLUME), 50);
  const [device] = w.fake.discoveredDevices;
  assert.equal(device.should_poll, false);
  assert.deepEqual(device.params, [{ name: 'DECODER_URL', value: URL_1 }]);
});

test('an application on screen: no channel, its name instead', async (t) => {
  const w = await world(t);
  w.decoder.foreground = NETFLIX;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 0);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL_NAME), 'Netflix');
  assert.equal(state(w, FEATURE_KEYS.APPLICATION), 'Netflix');
});

test('the French names and texts', async (t) => {
  const w = await world(t, { config: { decoder_address: '192.0.2.30', language: 'fr' } });
  const names = w.fake.discoveredDevices[0].features.map((feature) => feature.name);
  assert.ok(names.includes('Numéro de chaîne'));
  w.decoder.online = false;
  await w.hub.pollAll();
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.CHANNEL_NAME), 'Éteint');
});

test('a decoder that stops answering is off after two readings, and comes back', async (t) => {
  const w = await world(t);
  w.decoder.online = false;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.POWER), 1, 'one miss is not off');
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.POWER), 0);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 0);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL_NAME), 'Off');
  const transports = w.fake.bodies('POST', '/device/transport').flatMap((body) => body);
  assert.match(JSON.stringify(transports), /unreachable/);
  // Off after having answered: the integration itself stays connected.
  assert.equal(w.fake.connectionStatus?.connected ?? true, true);
  w.decoder.online = true;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.POWER), 1);
});

test('a volume or application list refused keeps the decoder on', async (t) => {
  const w = await world(t);
  w.decoder.failPaths.set('/userinterface/volume', 500);
  w.decoder.failPaths.set('/applications', 404);
  w.decoder.channel = 6;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.POWER), 1);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 6);
  assert.equal(state(w, FEATURE_KEYS.VOLUME), 50, 'the last volume read stays');
});

test('a device added later gets every state again, and the widgets refresh', async (t) => {
  const w = await world(t);
  const before = w.fake.states.length;
  await createAll(w);
  assert.ok(w.fake.states.length > before);
});

// --- Security -------------------------------------------------------------------------

test('a decoder that wants a session, without credentials: reported', async (t) => {
  const w = await world(t, {
    decoders: { [URL_1]: new FakeBbox({ requireSession: true }) },
  });
  const status = w.hub.connectionStatus();
  assert.equal(status.connected, false);
  assert.match(status.message.en, /App ID and App Secret needed/);
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /App ID/);
});

test('with credentials: one token, one session, renewed when the decoder forgets it', async (t) => {
  const w = await world(t, {
    decoders: { [URL_1]: new FakeBbox({ requireSession: true }) },
    config: {
      decoder_address: '192.0.2.30',
      app_id: CREDENTIALS.appId,
      app_secret: CREDENTIALS.appSecret,
    },
  });
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 1);
  await w.hub.pollAll();
  assert.equal(w.network.tokenRequests, 1);
  assert.equal(w.decoder.sessions.size, 1);
  w.decoder.sessions.clear(); // the decoder restarted
  w.decoder.channel = 2;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 2);
  assert.equal(w.network.tokenRequests, 1, 'the token is still valid');
  assert.equal(w.decoder.sessions.size, 1);
});

test('wrong credentials: the token is refused, said as such', async (t) => {
  const w = await world(t, {
    decoders: { [URL_1]: new FakeBbox({ requireSession: true }) },
    config: { decoder_address: '192.0.2.30', app_id: 'x', app_secret: 'y' },
  });
  const status = w.hub.connectionStatus();
  assert.equal(status.connected, false);
  assert.match(status.message.fr, /jeton de Bouygues Telecom/);
});

// --- Discovery -------------------------------------------------------------------------

test('mDNS: only a Bbox service, on its IPv4 address, the REST port first', () => {
  assert.equal(pickDecoder(MDNS_ANSWER), 'http://192.0.2.30:8080');
  assert.equal(
    pickDecoder([
      { name: 'Bboxapi', addresses: ['192.0.2.30'], port: 9090 },
      { name: 'Bboxapi', addresses: ['192.0.2.30'], port: 8080 },
    ]),
    'http://192.0.2.30:8080',
  );
  assert.equal(pickDecoder([{ name: 'printer', addresses: ['192.0.2.9'], port: 80 }]), null);
  assert.equal(pickDecoder(undefined), null);
});

test('an empty address: the decoder is found on the network', async (t) => {
  const w = await world(t, { config: { decoder_address: '' }, mdns: MDNS_ANSWER });
  assert.equal(w.fake.discoveredDevices.length, 1);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 1);
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.en, /found on the network/);
});

test('nothing found on the network: no device, and the status says what to do', async (t) => {
  const w = await world(t, { config: { decoder_address: '' }, mdns: [] });
  assert.equal(w.fake.discoveredDevices.length, 0);
  assert.match(w.hub.connectionStatus().message.en, /No Bbox decoder found/);
  await failsWith(w.hub.setVolume(null, 10), /No Bbox decoder yet/);
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Aucun décodeur Bbox/);
});

test('a decoder found on the network that moved is looked for again', async (t) => {
  const moved = new FakeBbox({ channel: 5 });
  const w = await world(t, {
    config: { decoder_address: '' },
    mdns: MDNS_ANSWER,
    decoders: { [URL_1]: new FakeBbox(), [URL_2]: moved },
    timings: { rediscoverMs: 0 },
  });
  const deviceBefore = w.fake.discoveredDevices[0].external_id;
  w.decoder.online = false;
  w.gladys.fake.scanResults.mdns = [
    { name: 'Bboxapi', host: 'bbox.local', addresses: ['198.51.100.40'], port: 8080, txt: [] },
  ];
  await w.hub.pollAll();
  await w.hub.pollAll();
  await w.hub.pollAll();
  assert.equal(w.hub.record.url, URL_2);
  assert.equal(w.fake.discoveredDevices[0].external_id, deviceBefore, 'same device');
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 5);
});

// --- Commands -------------------------------------------------------------------------

test('the volume: set, steps, mute and back', async (t) => {
  const w = await world(t);
  await createAll(w);
  const device = { external_id: deviceId(w.gladys) };
  await w.fake.setValue(device, { external_id: featureId(w.gladys, FEATURE_KEYS.VOLUME) }, 30);
  assert.equal(w.decoder.volume, 30);
  assert.equal(state(w, FEATURE_KEYS.VOLUME), 30);
  assert.equal(await w.hub.stepVolume(null, 1), 35);
  assert.equal(await w.hub.stepVolume(null, -1), 30);
  assert.equal(await w.hub.toggleMute(null), true);
  assert.equal(w.decoder.volume, 0);
  assert.equal(await w.hub.toggleMute(null), false);
  assert.equal(w.decoder.volume, 30);
  w.decoder.volume = 98;
  assert.equal(await w.hub.stepVolume(null, 1), 100);
  // Muted before the integration started: a reasonable volume comes back.
  w.decoder.volume = 0;
  w.hub.record.mutedVolume = null;
  assert.equal(await w.hub.toggleMute(null), false);
  assert.equal(w.decoder.volume, 20);
  await failsWith(w.hub.setVolume(null, 101), /whole number from 0 to 100/);
  await failsWith(w.hub.setVolume(null, ''), /whole number/);
});

test('turn on: Wake-on-LAN with the MAC address, refused without it, no standby', async (t) => {
  const w = await world(t, {
    config: { decoder_address: '192.0.2.30', mac_address: 'AA-BB-CC-DD-EE-0F' },
  });
  await failsWith(w.hub.setPower(null, false), /cannot put the decoder in standby/);
  assert.equal(await w.hub.setPower(null, true), false, 'already on');
  w.decoder.online = false;
  await w.hub.pollAll();
  await w.hub.pollAll();
  assert.equal(await w.hub.setPower(null, true), true);
  assert.deepEqual(w.fake.bodies('POST', '/network/wake'), [{ mac: 'aa:bb:cc:dd:ee:0f' }]);
  assert.equal(await w.hub.setPower(null, false), false, 'already off');

  const without = await world(t, { decoders: { [URL_1]: new FakeBbox() } });
  without.decoder.online = false;
  await without.hub.pollAll();
  await without.hub.pollAll();
  await failsWith(without.hub.setPower(null, true), /MAC address/);
});

test('a command to a decoder that does not answer says so', async (t) => {
  const w = await world(t);
  w.decoder.online = false;
  await failsWith(w.hub.stepVolume(null, 1), /does not answer: turn it on first/);
  await failsWith(w.hub.setVolume('decoder:other', 10), /not the Bbox decoder/);
});

test('start an application by its name, case and accents aside', async (t) => {
  const w = await world(t);
  const app = await w.hub.launchApp(null, 'FRANCE TV');
  assert.equal(app.packageName, 'fr.francetv.pluzz');
  assert.equal(w.decoder.foreground, 'fr.francetv.pluzz');
  await failsWith(w.hub.launchApp(null, 'Molotov'), /No application of the decoder/);
  await failsWith(w.hub.launchApp(null, '  '), /name of an application/);
});

test('scene actions fail in red, with the four languages', async (t) => {
  const w = await world(t);
  const unknown = await w.fake.sceneAction('launch_app', { application: 'Molotov' });
  assert.equal(unknown.success, false);
  assert.match(unknown.error.fr, /Aucune application/);
  const blank = await w.fake.sceneAction('show_message', { message: ' ' });
  assert.equal(blank.success, false);
  assert.match(blank.error.de, /leer/);
  w.decoder.failNext = { status: 500 };
  const refused = await w.fake.sceneAction('show_message', { message: 'Hi' });
  assert.equal(refused.success, false);
  assert.match(refused.error.en, /not with the Bbox API/);
  const ok = await w.fake.sceneAction('show_message', { message: 'Hi' });
  assert.equal(ok.success, true);
});

// --- Scene events ----------------------------------------------------------------------

test('channel changed and application opened, not on the first reading', async (t) => {
  const w = await world(t);
  assert.deepEqual(w.fake.sceneEvents, []);
  w.decoder.channel = 6;
  await w.hub.pollAll();
  w.decoder.foreground = NETFLIX;
  await w.hub.pollAll();
  // Back to the TV on the same channel: the app opens, the channel did not change.
  w.decoder.foreground = 'com.ifeelsmart.smartui';
  await w.hub.pollAll();
  const events = w.fake.sceneEvents.map((event) => [event.key, event.data]);
  assert.deepEqual(events, [
    [
      TRIGGERS.CHANNEL_CHANGED,
      {
        device: deviceId(w.gladys),
        decoder: 'Bbox TV 192.0.2.30',
        channel: 6,
        channel_name: 'M6',
        previous_channel: 1,
        previous_channel_name: 'TF1',
      },
    ],
    [
      TRIGGERS.APP_OPENED,
      {
        device: deviceId(w.gladys),
        decoder: 'Bbox TV 192.0.2.30',
        application: 'Netflix',
        package: NETFLIX,
      },
    ],
    [
      TRIGGERS.APP_OPENED,
      {
        device: deviceId(w.gladys),
        decoder: 'Bbox TV 192.0.2.30',
        application: 'BBOX TV',
        package: 'com.ifeelsmart.smartui',
      },
    ],
  ]);
});

// --- Configuration changes, timers -----------------------------------------------------

test('a new address in the configuration keeps the device', async (t) => {
  const w = await world(t, { decoders: { [URL_1]: new FakeBbox(), [URL_2]: new FakeBbox() } });
  const id = w.fake.discoveredDevices[0].external_id;
  await w.fake.configUpdated({ decoder_address: '198.51.100.40', language: 'en' });
  await w.app.ready;
  await w.hub.pollAll();
  assert.equal(w.hub.record.url, URL_2);
  assert.equal(w.fake.discoveredDevices.at(-1).external_id, id);
});

test('the container reads the decoder on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = await world(t, {
    timers: true,
    config: { decoder_address: '192.0.2.30', poll_interval: '5', language: 'en' },
  });
  const reads = () => w.decoder.requests.filter((r) => r.endsWith('/media')).length;
  assert.equal(reads(), 1);
  w.decoder.channel = 3;
  t.mock.timers.tick(5000);
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(reads(), 2);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 3);
});

test('the decoder answering something else is not the Bbox API', async (t) => {
  const w = await world(t, { connect: false });
  w.decoder.failPaths.set('/media', 404);
  await w.gladys.connect();
  await w.app.ready;
  assert.match(w.hub.connectionStatus().message.en, /not with the Bbox API/);
});

// --- Review findings ---------------------------------------------------------------

test('turn on right after one missed reading sends the Wake-on-LAN', async (t) => {
  const w = await world(t, {
    config: { decoder_address: '192.0.2.30', mac_address: 'aa:bb:cc:dd:ee:0f' },
  });
  w.decoder.online = false; // turned off with the remote, no reading since
  assert.equal(await w.hub.setPower(null, true), true);
  assert.equal(w.fake.bodies('POST', '/network/wake').length, 1);
});

test('mDNS: a "bbox" service that is not the Bbox API is ignored', () => {
  assert.equal(
    pickDecoder([{ name: 'bbox-router', host: 'bbox.lan', addresses: ['192.0.2.1'], port: 80 }]),
    null,
  );
});

test('an address typed during a rediscovery scan wins', async (t) => {
  const w = await world(t, {
    config: { decoder_address: '' },
    mdns: MDNS_ANSWER,
    decoders: { [URL_1]: new FakeBbox(), [URL_2]: new FakeBbox({ channel: 7 }) },
    timings: { rediscoverMs: 0 },
  });
  w.decoder.online = false;
  await w.hub.pollAll();
  const scan = w.gladys.scanNetwork.bind(w.gladys);
  w.gladys.scanNetwork = async (...args) => {
    // The user types an address while the core scans.
    await w.hub.reconfigure(normalizeConfig({ decoder_address: '198.51.100.40', language: 'en' }));
    return scan(...args);
  };
  await w.hub.pollAll();
  assert.equal(w.hub.record.url, URL_2);
  assert.equal(w.hub.config.discover, false);
  w.gladys.scanNetwork = scan;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 7);
});

test('an application in front hides the channel /media still reports', async (t) => {
  const w = await world(t);
  w.decoder.media = () => fixture('media-live'); // the decoder keeps saying TF1
  w.decoder.foreground = NETFLIX;
  await w.hub.pollAll();
  assert.equal(state(w, FEATURE_KEYS.CHANNEL), 0);
  assert.equal(state(w, FEATURE_KEYS.CHANNEL_NAME), 'Netflix');
});

test('no false "application opened" when the list is missing, nor for the launcher', async (t) => {
  const w = await world(t);
  w.decoder.failPaths.set('/applications', 500);
  await w.hub.pollAll();
  w.decoder.failPaths.delete('/applications');
  await w.hub.pollAll();
  w.decoder.foreground = 'com.google.android.leanbacklauncher';
  await w.hub.pollAll();
  assert.deepEqual(w.fake.sceneEvents, []);
});

test('refused credentials: the Bouygues cloud is not asked at every reading', async (t) => {
  const w = await world(t, {
    decoders: { [URL_1]: new FakeBbox({ requireSession: true }) },
    config: { decoder_address: '192.0.2.30', app_id: 'x', app_secret: 'y' },
  });
  for (let i = 0; i < 5; i += 1) {
    await w.hub.pollAll();
  }
  assert.equal(w.network.tokenRequests, 1);
});

test('a read-only feature refuses the command in four languages', async (t) => {
  const w = await world(t);
  await failsWith(
    w.hub.setValue(
      { external_id: deviceId(w.gladys) },
      { external_id: featureId(w.gladys, FEATURE_KEYS.CHANNEL) },
      3,
    ),
    /cannot be controlled/,
  );
});

test('the volume stays published while the decoder is off (heartbeat)', async (t) => {
  const w = await world(t);
  w.decoder.online = false;
  await w.hub.pollAll();
  await w.hub.pollAll();
  const volumes = w.fake.states.filter(
    (item) => item.device_feature_external_id === featureId(w.gladys, FEATURE_KEYS.VOLUME),
  );
  assert.equal(volumes.at(-1).state, 50);
});
