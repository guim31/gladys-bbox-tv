# Bbox TV for Gladys Assistant

External integration for [Gladys Assistant](https://gladysassistant.com) that follows the **Bbox
Miami** TV decoder of Bouygues Telecom on the local network, through its local **Bbox API**
(`http://<decoder>:8080/api.bbox.lan/v0`, the API Bouygues Telecom documented for its BboxLab
developer program).

> **Developed without the hardware: feedback welcome.** The answers of the decoder come from the
> official BboxLab SDKs and from an open source client tested on a real Bbox Miami; nothing was
> tried on a real decoder by the author. Please report how it behaves in the
> [issues](https://github.com/guim31/gladys-bbox-tv/issues).

Not to be confused with the Bbox internet box, covered by
[gladys-bbox](https://github.com/guim31/gladys-bbox).

## Features

- One device: power (answers on the network; turn on by Wake-on-LAN), live channel number and name,
  application in the foreground, volume (0–100), volume up/down, mute.
- Decoder found on the network (mDNS through the Gladys core) when no address is typed, and looked
  for again when it moves.
- Widgets: **Bbox TV** (screen, volume, volume and mute buttons, turn on) and **Bbox applications**
  (four app shortcuts, the one on screen checked).
- Scene triggers: **Channel changed**, **Application opened**.
- Scene actions: **Show a message on the TV**, **Start an application**.
- Four languages (English, French, German, Spanish).

## Requirements

- A Bbox Miami decoder on the same network as Gladys (the newer Bbox 4K decoders may not offer the
  API).
- Gladys 5.3.0 or later (mediated mDNS discovery and Wake-on-LAN through the core).
- Optional: the MAC address of the decoder (Wake-on-LAN), and an App ID / App Secret of the Bbox API
  if the decoder requires a session.

## Installation

1. In Gladys, open **Integrations** → **Install from GitHub** and enter the address of this
   repository: `https://github.com/guim31/gladys-bbox-tv`.
2. Accept the network accesses shown on the install screen (mDNS browse of `_http._tcp`,
   Wake-on-LAN).
3. In the configuration, type the IP address of the decoder or leave it empty, then run **Test the
   decoder**.
4. Add the device from the **Discovery** tab.

The user documentation is in [docs/en.md](docs/en.md) ([fr](docs/fr.md), [de](docs/de.md),
[es](docs/es.md)).

## How it works

- Every 5 to 60 seconds (setting), the integration reads `GET /media` (live channel),
  `GET /userinterface/volume` and `GET /applications` (the app in the foreground), and publishes the
  states that changed. The device is published with `should_poll: false`: the container polls.
- Commands: `POST /userinterface/volume`, `POST /applications/<package>`,
  `POST /userinterface/toast`; turning on asks the Gladys core for a Wake-on-LAN packet.
- With an App ID and an App Secret, the integration gets a token from
  `https://api.bbox.fr/v1.3/security/token`, then a session on the decoder
  (`POST /security/sessionId`, header `x-sessionid`), as the official SDKs do. This is the only
  request that leaves the local network, and only when credentials are configured.

## Limitations

- The Bbox API has **no remote keys, no channel change and no standby**. The Bbox Miami is an
  Android TV decoder: [gladys-integration-android-tv-remote](https://github.com/guim31/gladys-integration-android-tv-remote)
  sends the keys of the remote with the Android TV protocol and can run alongside this integration.
- "Power" means "answers on the network": a decoder in light standby may still show as on.
- One decoder per installation. The App ID and App Secret come from Bouygues Telecom.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests use the fake Gladys of the SDK (`@gladysassistant/integration-sdk/testing`) and an
in-memory decoder (`test/helpers/fakeBbox.js`) built from the real answers of
`test/fixtures/bbox/`. See [`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- [BboxLab/bboxapi-library](https://github.com/BboxLab/bboxapi-library) and
  [BboxLab/bbox-2ndscreen-ios](https://github.com/BboxLab/bbox-2ndscreen-ios) (MIT, Bouygues
  Telecom BboxLab): the endpoints, the security flow and the mDNS service of the Bbox API.
- [bertrandmartel/bboxapi-stb](https://github.com/bertrandmartel/bboxapi-stb) (MIT, Copyright (c)
  2018 Bertrand Martel): the real answers of a Bbox Miami used as fixtures.
- Cover: the Bouygues Telecom logo from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Bouygues_Telecom_201x_logo.svg)
  (public domain as a simple logo; trademark of Bouygues Telecom).
- The architecture follows [gladys-orange-tv](https://github.com/guim31/gladys-orange-tv) and the
  conformity tests [gladys-wled](https://github.com/guim31/gladys-wled).

## Disclaimer

This project is not affiliated with, endorsed or sponsored by Bouygues Telecom. "Bbox" is a
trademark of Bouygues Telecom.

## License

Apache-2.0
