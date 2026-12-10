# Bbox Miami API fixtures

Real answers of the local API of a Bbox Miami decoder
(`http://<decoder>:8080/api.bbox.lan/v0`), taken from the test resources of
[bertrandmartel/bboxapi-stb](https://github.com/bertrandmartel/bboxapi-stb)
(MIT License, Copyright (c) 2018 Bertrand Martel):

| File                 | Request                     | Source file                  |
| -------------------- | --------------------------- | ---------------------------- |
| `media-live.json`    | `GET /media` (live channel) | `current_channel.json`       |
| `media-error.json`   | `GET /media` (no live)      | `current_channel_error.json` |
| `volume.json`        | `GET /userinterface/volume` | `volume.json`                |
| `applications.json`  | `GET /applications`         | `apps.json`                  |
| `tvchannellist.json` | `GET /media/tvchannellist`  | `channels.json`              |

Two adult-content applications were removed from `applications.json`. The
other endpoints (`POST /userinterface/volume`, `POST /userinterface/toast`,
`POST /applications/<package>`, `POST /security/sessionId`) answer
`204 No Content` according to the official BboxLab SDK
([BboxLab/bboxapi-library](https://github.com/BboxLab/bboxapi-library), MIT).
