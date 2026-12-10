// -----------------------------------------------------------------------------
// The two widgets: contents within the core vocabulary and budget (the SDK's
// validateWidgetContent), the check mark on the app on screen, what a tap
// does, and failures shown in red.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { FakeBbox, URL_1, createAll, createWorld, decoderOf } from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return { ...w, decoder: decoderOf(w) };
}

async function content(w, key, settings = {}, language = 'en') {
  const ack = await w.fake.widgetGet(key, { settings, language });
  assert.equal(ack.success, true, ack.error);
  const { content: data } = ack.data;
  assert.deepEqual(validateWidgetContent(data), [], JSON.stringify(data));
  return data;
}

const buttons = (data) => data.components.filter((c) => c.type === 'button');
const rows = (data) => data.components.find((c) => c.type === 'status').items;

test('remote: state, screen, volume and the volume buttons', async (t) => {
  const w = await world(t);
  const data = await content(w, 'remote', {}, 'fr');
  assert.deepEqual(
    rows(data).map((row) => [row.label, row.value]),
    [
      ['Bbox TV 192.0.2.30', 'Allumé'],
      ['À l’écran', 'TF1'],
      ['Volume', 50],
    ],
  );
  assert.deepEqual(
    buttons(data).map((b) => [b.label, b.action.key]),
    [
      ['Volume −', 'volume_down'],
      ['Volume +', 'volume_up'],
      ['Muet', 'mute'],
    ],
  );
});

test('remote: the name given in Gladys, and "Turn on" when off with a MAC address', async (t) => {
  const w = await world(t, {
    config: { decoder_address: '192.0.2.30', mac_address: 'aa:bb:cc:dd:ee:0f' },
  });
  await createAll(w);
  const [device] = w.fake.discoveredDevices;
  await w.fake.deviceUpdated({ ...device, name: 'Salon' });
  w.decoder.online = false;
  await w.hub.pollAll();
  await w.hub.pollAll();
  const data = await content(w, 'remote');
  assert.deepEqual(
    rows(data).map((row) => [row.label, row.value]),
    [['Salon', 'Off']],
  );
  assert.deepEqual(
    buttons(data).map((b) => b.action.key),
    ['power', 'volume_down', 'volume_up', 'mute'],
  );
  const hidden = await content(w, 'remote', { hide_power: true });
  assert.equal(buttons(hidden)[0].action.key, 'volume_down');
  const bare = await content(w, 'remote', { hide_power: true, hide_volume: true, hide_mute: true });
  assert.equal(buttons(bare).length, 0);
  const ack = await w.fake.widgetAction('remote', 'power');
  assert.equal(ack.success, true, ack.error);
  assert.match(ack.data.message.en, /Wake-on-LAN sent/);
});

test('remote: the buttons change the volume, a silent decoder fails in red', async (t) => {
  const w = await world(t);
  const up = await w.fake.widgetAction('remote', 'volume_up');
  assert.equal(up.success, true, up.error);
  assert.equal(w.decoder.volume, 55);
  assert.equal(up.data.message.fr, 'Volume 55.');
  const mute = await w.fake.widgetAction('remote', 'mute');
  assert.equal(mute.data.message.en, 'Sound muted.');
  const back = await w.fake.widgetAction('remote', 'mute');
  assert.equal(back.data.message.en, 'Volume 55.');
  w.decoder.online = false;
  const failed = await w.fake.widgetAction('remote', 'volume_down');
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /ne répond pas/);
  const unknown = await w.fake.widgetAction('remote', 'nope');
  assert.equal(unknown.success, false);
});

test('apps: four buttons, the app on screen checked, unknown names said', async (t) => {
  const w = await world(t, {
    decoders: { [URL_1]: new FakeBbox({ foreground: 'com.google.android.youtube.tv' }) },
  });
  const data = await content(w, 'apps');
  assert.deepEqual(
    buttons(data).map((b) => [b.label, b.icon, b.action.key]),
    [
      ['Netflix', 'play', 'app_1'],
      ['YouTube', 'check-circle', 'app_2'],
      ['france.tv', 'play', 'app_3'],
      ['ARTE', 'play', 'app_4'],
    ],
  );
  const custom = await content(w, 'apps', { app_1: 'gulli', app_4: 'Molotov' }, 'fr');
  assert.deepEqual(
    buttons(custom).map((b) => b.label),
    ['Gulli', 'YouTube', 'france.tv'],
  );
  assert.match(
    custom.components.find((c) => c.type === 'text').text,
    /Absentes du décodeur : Molotov/,
  );
  const ack = await w.fake.widgetAction('apps', 'app_1', { name: 'gulli' });
  assert.equal(ack.success, true, ack.error);
  assert.equal(w.decoder.foreground, 'com.ldf.gulli.view');
  assert.equal(ack.data.message.en, 'Gulli started.');
});

test('apps: nothing known while the decoder never answered', async (t) => {
  const w = await world(t, { decoders: {} });
  const data = await content(w, 'apps');
  assert.equal(buttons(data).length, 0);
  const ack = await w.fake.widgetAction('apps', 'app_1', { name: 'Netflix' });
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /does not answer/);
});

test('no decoder found: the widgets say what to do', async (t) => {
  const w = await world(t, { config: { decoder_address: '' } });
  for (const key of ['remote', 'apps']) {
    const data = await content(w, key);
    assert.match(data.components[0].text, /No Bbox decoder yet/);
  }
});
