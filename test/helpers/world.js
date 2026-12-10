// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys and a fake Bbox decoder on a
// fake network, with the integration wired on top through registerHandlers.
// No timer runs unless `timers: true` (with node:test mock timers): the tests
// read the decoder with `world.hub.pollAll()`.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { FakeBbox, createNetwork } from './fakeBbox.js';

// The integration logs every change; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

export const URL_1 = 'http://192.0.2.30:8080';
export const URL_2 = 'http://198.51.100.40:8080';

export const MDNS_ANSWER = [
  { name: 'Some printer', host: 'printer.local', addresses: ['192.0.2.99'], port: 631, txt: [] },
  {
    name: 'Bboxapi',
    host: 'bbox-miami.local',
    addresses: ['fe80::1', '192.0.2.30'],
    port: 8080,
    txt: [],
  },
];

/**
 * @param {object} [options]
 * @param {Record<string, FakeBbox>} [options.decoders] by base URL
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {Array} [options.mdns] answers of the mDNS scan
 */
export async function createWorld({
  decoders,
  config = { decoder_address: '192.0.2.30', language: 'en' },
  devices = [],
  mdns = [],
  connect = true,
  timings,
  timers = false,
  now,
  cloudOnline = true,
} = {}) {
  const network = createNetwork(decoders ?? { [URL_1]: new FakeBbox() }, { cloudOnline });
  const gladys = createFakeGladys({ config, devices, scanResults: { mdns } });
  const app = registerHandlers(gladys, { request: network.request, timers, timings, now });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return { gladys, fake: gladys.fake, network, app, hub: app.hub };
}

/** The fake decoder of a world. */
export const decoderOf = (world, url = URL_1) => world.network.decoders.get(url);

/** External ids of the device. */
export const deviceId = (gladys) => gladys.externalIds('decoder', '1').device;
export const featureId = (gladys, key) => gladys.externalIds('decoder', '1').feature(key);

/** Add every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
}

export { FakeBbox };
