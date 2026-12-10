// -----------------------------------------------------------------------------
// The decoder hub: the Bbox TV decoder of the configuration (or found on the
// network), read on a timer of the container (the interval chosen in the
// configuration), its states published to Gladys when they change, its scene
// events fired on transitions, and the commands of the device, the widgets
// and the scene actions.
//
// Gladys never polls this device (should_poll: false): the scene events must
// fire even when the device was not added, and a device created without
// should_poll is never polled by Gladys 5.2 anyway.
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { BboxClient, BboxError, ERROR_KINDS } from './bbox/client.js';
import {
  LIVE_TV_PACKAGE,
  findApplication,
  foregroundApp,
  parseApplications,
  parseMedia,
  parseVolume,
} from './bbox/model.js';
import { normalizeConfig } from './config.js';
import {
  FEATURE_KEYS,
  buildDevice,
  decoderName,
  describeApp,
  describeScreen,
  deviceIds,
  featureOf,
  featureStates,
} from './devices.js';
import {
  ACTION_TEXT,
  ActionFailure,
  CONNECTION_TEXT,
  ERROR_TEXT,
  REPORT_TEXT,
  STATE_TEXT,
  eachLanguage,
  labelled,
  pick,
} from './texts.js';

const logger = createLogger({ name: 'bbox-tv-hub' });

// Widget keys (manifest `widgets`): permanent once published.
export const WIDGET_KEYS = Object.freeze({ REMOTE: 'remote', APPS: 'apps' });

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  CHANNEL_CHANGED: 'channel_changed',
  APP_OPENED: 'app_opened',
});

// Launchers shown between two applications: not an "application opened".
const QUIET_PACKAGES = new Set([
  'com.google.android.leanbacklauncher',
  'com.google.android.tvlauncher',
]);

// The mDNS service the decoder announces its API with (BboxLab SDKs).
export const MDNS_SERVICE = '_http._tcp';

export const HUB_TIMINGS = {
  // Readings without answer in a row before the decoder counts as off.
  offAfterFailures: 2,
  // A command changes the screen a moment later: read the decoder again then.
  followUpMs: 2500,
  // A decoder woken by Wake-on-LAN takes a while to answer.
  wakeFollowUpMs: 20_000,
  // A decoder found on the network that went silent: look for it again (a
  // new IP address) at most this often.
  rediscoverMs: 10 * 60_000,
  // Re-publish unchanged values this often (Gladys flags values older than 48 h).
  heartbeatMs: 12 * 60 * 60_000,
};

// Steps of the volume buttons, and the volume "unmute" gives back when the
// one before muting is unknown (the integration restarted in between).
export const VOLUME_STEP = 5;
export const UNMUTE_VOLUME = 20;

/**
 * The Bbox API answers of an mDNS scan: the services whose name says Bbox,
 * on their IPv4 address; the REST port (8080) before any other.
 * @param {Array<{ name?: string, host?: string, addresses?: string[], port?: number }>} services
 * @returns {string|null} `http://host:port`
 */
export function pickDecoder(services = []) {
  const candidates = [];
  for (const service of Array.isArray(services) ? services : []) {
    // The official SDKs keep the services named "Bboxapi…" only: the Bbox
    // router or another "bbox" device may announce _http._tcp too.
    if (!/^bboxapi/i.test(service?.name ?? '')) {
      continue;
    }
    const address = (service.addresses ?? []).find((item) => /^\d{1,3}(\.\d{1,3}){3}$/.test(item));
    const port = Number(service.port);
    if (!address || !Number.isInteger(port) || port <= 0 || port > 65535) {
      continue;
    }
    candidates.push({ address, port });
  }
  const best = candidates.find((item) => item.port === 8080) ?? candidates[0];
  return best ? `http://${best.address}:${best.port}` : null;
}

export class DecoderHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {Function} [options.request] HTTP seam (src/bbox/http.js)
   * @param {boolean} [options.timers] periodic timers (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, request, timers = true, timings, now }) {
    this.gladys = gladys;
    this.request = request;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    // Until Gladys gives the configuration (a failing getConfig keeps this).
    this.config = normalizeConfig();
    /** The decoder, once its address is known. */
    this.record = null;
    this.discoveredUrl = null;
    this.lastScan = null;
    this.transport = null;
    this.connection = null;
    this.pollTimer = null;
    this.stopped = false;
    /** Problems already logged, by key: their repeats go to debug. */
    this.warned = new Set();
  }

  // --- Logs ------------------------------------------------------------------
  // Info keeps the lifecycle only (decoder found, lost, back, user commands).
  // A problem that repeats is logged once, then at debug until it clears.

  problem(key, message, err, level = 'warn') {
    const args = err === undefined ? [message] : [message, err];
    if (this.warned.has(key)) {
      logger.debug(...args);
      return;
    }
    this.warned.add(key);
    logger[level](...args);
  }

  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  label(record = this.record) {
    return `Bbox TV (${record?.url.replace(/^http:\/\//, '') ?? 'not found'})`;
  }

  name() {
    return decoderName(this.gladys, this.record?.url ?? null);
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    await this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.gladys.forgetPublishedStates();
    this.transport = null;
    this.connection = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const credentialsChanged =
      JSON.stringify(config.credentials) !== JSON.stringify(this.config.credentials);
    this.config = config;
    if (!config.discover) {
      this.discoveredUrl = null;
    } else if (!this.discoveredUrl) {
      await this.discover();
    }
    this.useUrl(this.wantedUrl(), { force: credentialsChanged });
    // The feature names and the screen text follow the language.
    this.gladys.forgetPublishedStates();
    try {
      await this.publishDevices();
      await this.pollAll();
    } finally {
      // A refused discovery must not stop the readings for good.
      this.schedulePoll();
    }
  }

  wantedUrl() {
    return this.config.discover ? this.discoveredUrl : this.config.url;
  }

  /** Point the hub at an address (a new client), or at nothing. */
  useUrl(url, { force = false } = {}) {
    if (!force && (this.record?.url ?? null) === url) {
      return;
    }
    if (this.record) {
      this.dropRecord(this.record);
    }
    this.record = url ? this.newRecord(url, this.record) : null;
  }

  newRecord(url, previous) {
    return {
      url,
      client: new BboxClient({
        url,
        credentials: this.config.credentials,
        request: this.request,
        now: this.now,
      }),
      // state: null (not read yet), 'on', 'off' (no answer).
      snapshot: { state: null, channel: null, volume: null, app: null },
      apps: [],
      lastChannel: null,
      lastApp: null,
      error: null,
      failures: 0,
      answered: false,
      polling: null,
      queue: Promise.resolve(),
      followUpTimer: null,
      // The volume before "mute", kept across a new address.
      mutedVolume: previous?.mutedVolume ?? null,
      volumeCommands: 0,
    };
  }

  dropRecord(record) {
    record.dropped = true;
    clearTimeout(record.followUpTimer);
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    if (this.record) {
      clearTimeout(this.record.followUpTimer);
    }
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollAll();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', 'Reading failed', err, 'error');
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  /** Read the decoder again shortly after a command, to show its effect. */
  scheduleFollowUp(record, delay = this.timings.followUpMs) {
    clearTimeout(record.followUpTimer);
    if (!this.timersEnabled || this.stopped) {
      return;
    }
    record.followUpTimer = setTimeout(() => {
      this.poll(record)
        .then((changed) => this.afterChanges(changed))
        .catch((err) => this.problem('follow-up', 'Reading after a command failed', err, 'error'));
    }, delay);
    record.followUpTimer.unref?.();
  }

  // --- Discovery -------------------------------------------------------------

  /** Look for the decoder on the network (mDNS, through the core). */
  async discover() {
    this.lastScan = this.now();
    let services;
    try {
      services = await this.gladys.scanNetwork('mdns', { timeoutSeconds: 5 });
      this.resolved('scan');
    } catch (err) {
      this.problem('scan', `Network scan refused: ${err.message}`);
      return this.discoveredUrl;
    }
    const url = pickDecoder(services);
    if (url && url !== this.discoveredUrl) {
      logger.info(`Bbox decoder found on the network: ${url.replace(/^http:\/\//, '')}`);
      this.discoveredUrl = url;
    } else if (!url) {
      logger.debug('No Bbox decoder in the mDNS answers');
    }
    return this.discoveredUrl;
  }

  async publishDevices() {
    const devices = this.record
      ? [buildDevice(this.gladys, this.record.url, this.config.language)]
      : [];
    // Even an empty list: the Discovery tab then shows no stale decoder.
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.resolved('discovery');
    } catch (err) {
      this.problem('discovery', `Devices refused: ${err.message}`, undefined, 'error');
    }
  }

  /** "Search" in the Discovery tab: look again, publish, read. */
  async rediscover() {
    if (this.config.discover) {
      await this.discover();
      this.useUrl(this.wantedUrl());
    }
    await this.publishDevices();
    await this.pollAll();
  }

  /** The user added the device: the states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    if (!this.record || device.external_id !== deviceIds(this.gladys).device) {
      return;
    }
    this.gladys.forgetPublishedStates(device.external_id);
    await this.publishStates(this.record);
    // The badge sent before the device existed may have been dropped too.
    this.transport = null;
    await this.publishTransports();
    this.refreshWidgets();
  }

  refreshWidgets() {
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  // --- Reading the decoder ---------------------------------------------------

  async pollAll() {
    if (!this.record) {
      await this.publishConnectionStatus();
      return;
    }
    const changed = await this.poll(this.record);
    await this.afterChanges(changed);
  }

  /** Gladys asks for a refresh (onPoll): read the decoder now. */
  async pollDevice(device) {
    if (this.record && device.external_id === deviceIds(this.gladys).device) {
      await this.afterChanges(await this.poll(this.record));
    }
  }

  /**
   * Read the decoder and apply what changed. Concurrent calls share the read.
   * @returns {Promise<boolean>} whether the widgets show something new
   */
  poll(record) {
    record.polling ??= this.read(record).finally(() => {
      record.polling = null;
    });
    return record.polling;
  }

  async read(record) {
    // A volume command during this reading makes its volume stale.
    const commandsBefore = record.volumeCommands;
    let media;
    try {
      media = await record.client.getMedia();
    } catch (err) {
      if (!(err instanceof BboxError)) {
        throw err;
      }
      return this.applyFailure(record, err);
    }
    // The volume and the applications are extras: a decoder that refuses
    // them still answers, and keeps the values it gave before.
    const volume = await this.optional(record, 'volume', () => record.client.getVolume());
    const apps = await this.optional(record, 'applications', () => record.client.getApplications());
    const stale = volume === undefined || record.volumeCommands !== commandsBefore;
    return this.applyReading(record, {
      channel: parseMedia(media),
      volume: stale ? record.snapshot.volume : parseVolume(volume),
      apps: apps === undefined ? null : parseApplications(apps),
    });
  }

  async optional(record, what, call) {
    try {
      const value = await call();
      this.resolved(`optional:${what}`);
      return value;
    } catch (err) {
      if (!(err instanceof BboxError)) {
        throw err;
      }
      this.problem(`optional:${what}`, `${this.label(record)}: no ${what} (${err.message})`);
      return undefined;
    }
  }

  async applyReading(record, reading) {
    if (record.dropped) {
      return false;
    }
    if (record.error) {
      logger.info(`${this.label(record)} answers again`);
    } else if (!record.answered) {
      logger.info(`${this.label(record)}: connected`);
    }
    record.error = null;
    record.failures = 0;
    record.answered = true;

    if (reading.apps) {
      record.apps = reading.apps;
    }
    const app = reading.apps ? foregroundApp(reading.apps) : record.snapshot.app;
    // An application in front of the live TV hides the channel, whatever
    // /media still says.
    const hidden = app && app.packageName !== LIVE_TV_PACKAGE;
    const previous = record.snapshot;
    const next = {
      state: 'on',
      channel: hidden ? null : reading.channel,
      volume: reading.volume,
      app: app ? { name: app.name, packageName: app.packageName } : null,
    };
    record.snapshot = next;
    await this.transitions(record, previous, next, { appsKnown: Boolean(reading.apps) });
    await this.publishStates(record);
    return this.widgetView(previous) !== this.widgetView(next);
  }

  /** What the widgets show of a snapshot: they refresh when it changes. */
  widgetView(snapshot) {
    return JSON.stringify([
      snapshot.state,
      describeScreen(snapshot, 'en'),
      describeApp(snapshot, 'en'),
      snapshot.volume,
    ]);
  }

  async applyFailure(record, err) {
    if (record.dropped) {
      return false;
    }
    const wasError = record.error?.kind;
    record.error = { kind: err.kind, message: err.message };
    record.failures += 1;
    // One line when the problem starts (or changes), not one per reading.
    // A decoder that stops answering is most often turned off: not an error.
    if (wasError !== err.kind) {
      const level = err.kind === ERROR_KINDS.UNREACHABLE ? 'info' : 'warn';
      logger[level](`${this.label(record)}: ${err.message}`);
    } else {
      logger.debug(`${this.label(record)}: ${err.message} (again)`);
    }
    if (
      err.kind === ERROR_KINDS.UNREACHABLE &&
      this.config.discover &&
      record.failures >= this.timings.offAfterFailures &&
      this.now() - (this.lastScan ?? 0) >= this.timings.rediscoverMs
    ) {
      // Found on the network once: it may have a new address.
      await this.discover();
      // The configuration may have changed during the scan.
      if (record.dropped || this.record !== record || !this.config.discover) {
        return false;
      }
      if (this.discoveredUrl !== record.url) {
        this.useUrl(this.discoveredUrl);
        await this.publishDevices();
        return true;
      }
    }
    const previous = record.snapshot;
    if (record.failures < this.timings.offAfterFailures) {
      return wasError !== err.kind;
    }
    if (previous.state === 'off') {
      // Still silent: nothing changes, but the heartbeat must go on.
      await this.publishStates(record);
      return wasError !== err.kind;
    }
    record.snapshot = { ...previous, state: 'off', channel: null, app: null };
    await this.publishStates(record);
    return true;
  }

  /** Scene events of a reading: live channel changed, application opened. */
  async transitions(record, previous, next, { appsKnown = true } = {}) {
    const channel = next.channel;
    const app = next.app;
    if (previous.state === null) {
      // The first reading tells where we are, it is not an event.
      record.lastChannel = channel ?? record.lastChannel;
      if (appsKnown) {
        record.lastApp = app?.packageName ?? null;
      }
      return;
    }
    if (channel && channel.number !== record.lastChannel?.number) {
      const before = record.lastChannel;
      record.lastChannel = channel;
      await this.fire(TRIGGERS.CHANNEL_CHANGED, {
        channel: channel.number,
        channel_name: channel.name,
        previous_channel: before?.number ?? null,
        previous_channel_name: before?.name ?? null,
      });
    }
    if (!appsKnown) {
      // No application list this time: nothing to compare.
      return;
    }
    const appPackage = app?.packageName ?? null;
    if (appPackage !== record.lastApp) {
      record.lastApp = appPackage;
      // The launcher between two apps is not an app the user opens.
      if (app && !QUIET_PACKAGES.has(app.packageName)) {
        await this.fire(TRIGGERS.APP_OPENED, {
          application: app.name,
          package: app.packageName,
        });
      }
    }
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, {
        device: deviceIds(this.gladys).device,
        decoder: this.name(),
        ...data,
      });
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Publishing to Gladys --------------------------------------------------

  async publishStates(record) {
    if (record.dropped) {
      return;
    }
    const states = featureStates(this.gladys, record.snapshot, this.config.language);
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      this.resolved('states');
    } catch (err) {
      this.problem('states', `States of ${this.label(record)} refused: ${err.message}`);
    }
  }

  async afterChanges(widgetChanged) {
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (widgetChanged) {
      this.refreshWidgets();
    }
  }

  async publishTransports() {
    const record = this.record;
    if (!record || record.snapshot.state === null) {
      return;
    }
    const transport =
      record.snapshot.state === 'off' ? DEVICE_TRANSPORTS.UNREACHABLE : DEVICE_TRANSPORTS.LOCAL;
    const key = `${record.url} ${transport}`;
    if (this.transport === key) {
      return;
    }
    try {
      await this.gladys.publishTransports([
        { external_id: deviceIds(this.gladys).device, transport },
      ]);
      this.transport = key;
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /**
   * The status under the integration name. A decoder that stops answering is
   * most often off: the integration stays connected once it has answered, and
   * reports a decoder that never did (wrong address), that refuses access or
   * answers something else than the Bbox API.
   */
  connectionStatus() {
    const { invalidAddress, invalidMac } = this.config;
    if (!this.record) {
      return {
        connected: false,
        message: invalidAddress ? CONNECTION_TEXT.invalidAddress : CONNECTION_TEXT.notFound,
      };
    }
    const { error, answered } = this.record;
    const failing = error && (!answered || error.kind !== ERROR_KINDS.UNREACHABLE);
    if (!failing && !invalidMac) {
      return { connected: true };
    }
    const message = eachLanguage((language) => {
      const parts = [];
      if (failing) {
        parts.push(labelled(this.name(), pick(ERROR_TEXT[error.kind], language), language));
      }
      if (invalidMac) {
        parts.push(pick(CONNECTION_TEXT.invalidMac, language));
      }
      return parts.join(' · ').slice(0, 200);
    });
    return { connected: !failing, message };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  // --- Commands --------------------------------------------------------------

  /**
   * The decoder a command targets. `deviceExternalId` (a scene or widget
   * field) may be empty; when given, it must be our device.
   */
  target(deviceExternalId) {
    if (!this.record) {
      throw new ActionFailure(ACTION_TEXT.noDecoder);
    }
    if (deviceExternalId && deviceExternalId !== deviceIds(this.gladys).device) {
      throw new ActionFailure(ACTION_TEXT.unknownDecoder);
    }
    return this.record;
  }

  /** Run a command alone on the decoder: two volume changes never mix. */
  exclusive(record, task) {
    const run = record.queue.then(task, task);
    record.queue = run.catch(() => {});
    return run;
  }

  /** The user-facing failure of a Bbox API error. */
  failure(err) {
    if (err instanceof ActionFailure) {
      return err;
    }
    if (!(err instanceof BboxError)) {
      logger.error('Command failed', err);
      return new ActionFailure(ACTION_TEXT.failed);
    }
    if (err.kind === ERROR_KINDS.UNREACHABLE) {
      return new ActionFailure(ACTION_TEXT.offline);
    }
    return new ActionFailure(
      eachLanguage((language) =>
        labelled('Bbox TV', pick(ERROR_TEXT[err.kind], language), language),
      ),
    );
  }

  async api(task) {
    try {
      return await task();
    } catch (err) {
      throw this.failure(err);
    }
  }

  /**
   * Turn the decoder on (Wake-on-LAN) or off (refused: the API has no
   * standby). Resolves with whether something was sent.
   */
  async setPower(deviceExternalId, on) {
    const record = this.target(deviceExternalId);
    return this.exclusive(record, async () => {
      await record.polling?.catch(() => {});
      await this.afterChanges(await this.poll(record));
      // A missed reading leaves the state "on" until the second one: only a
      // reading that just succeeded says the decoder is on.
      const isOn = !record.error && record.snapshot.state === 'on';
      if (isOn === on) {
        return false;
      }
      if (!on) {
        throw new ActionFailure(ACTION_TEXT.noStandby);
      }
      if (!this.config.mac) {
        throw new ActionFailure(ACTION_TEXT.noMac);
      }
      try {
        await this.gladys.wakeOnLan(this.config.mac);
      } catch (err) {
        logger.warn(`Wake-on-LAN refused: ${err.message}`);
        throw new ActionFailure(ACTION_TEXT.wakeRefused);
      }
      logger.info(`${this.label(record)}: Wake-on-LAN sent`);
      this.scheduleFollowUp(record, this.timings.wakeFollowUpMs);
      return true;
    });
  }

  /** Set the volume (0 to 100) and show it at once. */
  async applyVolume(record, volume) {
    record.volumeCommands += 1;
    await this.api(() => record.client.setVolume(volume));
    if (record.dropped) {
      return;
    }
    record.snapshot = { ...record.snapshot, volume };
    await this.publishStates(record);
    this.scheduleFollowUp(record);
  }

  async currentVolume(record) {
    const volume = parseVolume(await this.api(() => record.client.getVolume()));
    if (volume === null) {
      throw this.failure(new BboxError(ERROR_KINDS.PROTOCOL, 'no volume'));
    }
    return volume;
  }

  /** Resolves with the volume set. */
  async setVolume(deviceExternalId, raw) {
    const volume = Number(raw);
    if (raw === '' || raw === null || !Number.isInteger(volume) || volume < 0 || volume > 100) {
      return Promise.reject(new ActionFailure(ACTION_TEXT.badVolume));
    }
    const record = this.target(deviceExternalId);
    return this.exclusive(record, async () => {
      await this.applyVolume(record, volume);
      logger.info(`${this.label(record)}: volume ${volume}`);
      return volume;
    });
  }

  /** Volume up or down by one step; resolves with the new volume. */
  async stepVolume(deviceExternalId, direction) {
    const record = this.target(deviceExternalId);
    return this.exclusive(record, async () => {
      const current = await this.currentVolume(record);
      const volume = Math.min(100, Math.max(0, current + direction * VOLUME_STEP));
      await this.applyVolume(record, volume);
      if (volume > 0) {
        record.mutedVolume = null;
      }
      logger.info(`${this.label(record)}: volume ${volume}`);
      return volume;
    });
  }

  /** Mute (volume 0) or give the volume back; resolves with whether it is now muted. */
  async toggleMute(deviceExternalId) {
    const record = this.target(deviceExternalId);
    return this.exclusive(record, async () => {
      const current = await this.currentVolume(record);
      if (current > 0) {
        await this.applyVolume(record, 0);
        record.mutedVolume = current;
        logger.info(`${this.label(record)}: muted`);
        return true;
      }
      const volume = record.mutedVolume ?? UNMUTE_VOLUME;
      await this.applyVolume(record, volume);
      record.mutedVolume = null;
      logger.info(`${this.label(record)}: volume ${volume}`);
      return false;
    });
  }

  /** The applications of the decoder, read now. */
  async applications(record) {
    const apps = parseApplications(await this.api(() => record.client.getApplications()));
    record.apps = apps;
    return apps;
  }

  /** Start an application by its name (or package); resolves with it. */
  async launchApp(deviceExternalId, wanted) {
    if (typeof wanted !== 'string' || !wanted.trim()) {
      return Promise.reject(new ActionFailure(ACTION_TEXT.noAppName));
    }
    const record = this.target(deviceExternalId);
    return this.exclusive(record, async () => {
      const app = findApplication(await this.applications(record), wanted);
      if (!app) {
        throw new ActionFailure(ACTION_TEXT.noApp);
      }
      await this.api(() => record.client.startApplication(app.packageName));
      logger.info(`${this.label(record)}: started ${app.name}`);
      this.scheduleFollowUp(record);
      return app;
    });
  }

  /** Show a message on the TV screen. */
  async showMessage(deviceExternalId, message) {
    const text = typeof message === 'string' ? message.trim().slice(0, 200) : '';
    if (!text) {
      return Promise.reject(new ActionFailure(ACTION_TEXT.noMessage));
    }
    const record = this.target(deviceExternalId);
    return this.exclusive(record, async () => {
      await this.api(() => record.client.showToast(text));
      logger.info(`${this.label(record)}: message shown`);
      return text;
    });
  }

  /** A command from a device feature (power, volume, a button). */
  async setValue(device, feature, value) {
    const definition =
      device.external_id === deviceIds(this.gladys).device
        ? featureOf(this.gladys, feature.external_id)
        : null;
    if (!definition || definition.definition.read_only) {
      throw new ActionFailure(ACTION_TEXT.notControllable);
    }
    switch (definition.key) {
      case FEATURE_KEYS.POWER:
        await this.setPower(device.external_id, Number(value) === 1);
        break;
      case FEATURE_KEYS.VOLUME:
        await this.setVolume(device.external_id, Math.round(Number(value)));
        break;
      case FEATURE_KEYS.VOLUME_UP:
        await this.stepVolume(device.external_id, 1);
        break;
      case FEATURE_KEYS.VOLUME_DOWN:
        await this.stepVolume(device.external_id, -1);
        break;
      case FEATURE_KEYS.MUTE:
        await this.toggleMute(device.external_id);
        break;
      default:
        throw new ActionFailure(ACTION_TEXT.notControllable);
    }
  }

  // --- Report ----------------------------------------------------------------

  /** "Test the decoder": look for it if needed, read it now, one line. */
  async testConnection() {
    if (this.config.discover) {
      await this.rediscover();
    } else {
      await this.pollAll();
    }
    if (!this.record) {
      throw new ActionFailure(this.connectionStatus().message);
    }
    const record = this.record;
    const name = this.name();
    if (record.error) {
      throw new ActionFailure(
        eachLanguage((language) =>
          labelled(name, pick(ERROR_TEXT[record.error.kind], language), language),
        ),
      );
    }
    return eachLanguage((language) => {
      const text = REPORT_TEXT[language];
      const parts = [text.ok, pick(STATE_TEXT.on, language).toLowerCase()];
      const screen = describeScreen(record.snapshot, language);
      if (screen) {
        parts.push(screen);
      }
      if (record.snapshot.volume !== null) {
        parts.push(`${text.volume} ${record.snapshot.volume}`);
      }
      if (this.config.discover) {
        parts.push(text.found);
      }
      return labelled(name, parts.join(', '), language).slice(0, 200);
    });
  }
}
