# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration stores nothing under `/data`: its configuration (decoder
address, MAC address, App ID, options) is kept by Gladys, the App Secret as a
Gladys secret. The App Secret, the Bouygues token and the decoder session are
kept in memory only and never logged. The integration talks, in plain HTTP on
the local network, to the Bbox decoder (port 8080 by default) and, only when
an App ID and App Secret are configured, in HTTPS to the Bouygues Telecom
token endpoint (`api.bbox.fr`). It asks the Gladys core for an mDNS browse of
`_http._tcp` (to find the decoder) and for Wake-on-LAN packets (to turn it
on), two accesses shown on the install screen.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
the decoder, its firmware and the Bouygues Telecom services.
