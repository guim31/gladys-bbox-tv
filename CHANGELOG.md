# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-10

### Added

- Bbox TV integration: follows the Bbox Miami TV decoder of Bouygues Telecom through its local Bbox
  API. One device with the power state (turn on by Wake-on-LAN), the live channel number and name,
  the application on screen and the volume (set, up, down, mute).
- Decoder found on the network (mDNS) when no address is typed, looked for again when it moves.
- Optional App ID and App Secret of the Bbox API, for the decoders that require a session.
- Widgets **Bbox TV** (screen, volume, volume and mute buttons, turn on) and **Bbox applications**
  (four application shortcuts).
- Scene triggers **Channel changed** and **Application opened**; scene actions **Show a message on
  the TV** and **Start an application**.
- English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-bbox-tv/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-bbox-tv/releases/tag/v1.0.0
