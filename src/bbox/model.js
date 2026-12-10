// -----------------------------------------------------------------------------
// The answers of the Bbox API, reduced to what the integration uses.
// Examples (test/fixtures/bbox/):
//   GET /media         { "mediaService": "Live", "mediaState": "play",
//                        "mediaTitle": "TF1", "positionId": "1" }
//                      no live channel: "mediaState": "stop", "positionId": "0"
//                      and "mediaTitle": "Unable to get current live media";
//   GET /userinterface/volume   { "volume": "50" };
//   GET /applications  [{ "appName": "Netflix", "packageName": "com.netflix.ninja",
//                         "appState": "stopped" | "background" | "foreground",
//                         "leanback": true, ... }]
// -----------------------------------------------------------------------------

// The text fields carry non-breaking spaces ("Google Play Films").
const clean = (value) =>
  typeof value === 'string' && value.trim() ? value.replace(/\s+/gu, ' ').trim() : null;

// The live TV application of the decoder: in the foreground on every channel.
export const LIVE_TV_PACKAGE = 'com.ifeelsmart.smartui';

/**
 * The live channel on screen, or null (menu, replay, an application).
 * @param {Record<string, unknown>} media
 * @returns {{ number: number, name: string }|null}
 */
export function parseMedia(media = {}) {
  const number = Number(media.positionId);
  const state = clean(media.mediaState)?.toLowerCase();
  const service = clean(media.mediaService)?.toLowerCase();
  const name = clean(media.mediaTitle);
  if (service && service !== 'live') {
    return null;
  }
  if (!Number.isInteger(number) || number <= 0 || state === 'stop' || !name) {
    return null;
  }
  return { number, name: name.slice(0, 60) };
}

/**
 * @param {Record<string, unknown>} body
 * @returns {number|null} 0 to 100
 */
export function parseVolume(body = {}) {
  const raw = body.volume;
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const volume = Number(raw);
  if (!Number.isFinite(volume)) {
    return null;
  }
  return Math.min(100, Math.max(0, Math.round(volume)));
}

/**
 * @param {unknown[]} list
 * @returns {Array<{ name: string, packageName: string, state: string, leanback: boolean }>}
 */
export function parseApplications(list = []) {
  const apps = [];
  for (const item of Array.isArray(list) ? list : []) {
    const packageName = clean(item?.packageName);
    if (!packageName) {
      continue;
    }
    apps.push({
      name: (clean(item.appName) ?? packageName).slice(0, 60),
      packageName,
      state: clean(item.appState)?.toLowerCase() ?? 'stopped',
      leanback: item.leanback === true,
    });
  }
  return apps;
}

/** The application in the foreground, or null. */
export const foregroundApp = (apps) => apps.find((app) => app.state === 'foreground') ?? null;

/** Lower case, no accent, no space: "France TV" finds "france.tv". */
export const searchKey = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * The application a user means by a name or a package name: exact package,
 * then the same name, then a name that starts with it. Launchable apps only
 * (leanback: shown on the home screen of the decoder) for a name.
 * @param {ReturnType<typeof parseApplications>} apps
 * @param {unknown} wanted
 */
export function findApplication(apps, wanted) {
  const raw = typeof wanted === 'string' ? wanted.trim() : '';
  if (!raw) {
    return null;
  }
  const byPackage = apps.find((app) => app.packageName === raw);
  if (byPackage) {
    return byPackage;
  }
  const key = searchKey(raw);
  if (!key) {
    return null;
  }
  const launchable = apps.filter((app) => app.leanback);
  return (
    launchable.find((app) => searchKey(app.name) === key) ??
    launchable.find((app) => searchKey(app.name).startsWith(key)) ??
    null
  );
}
