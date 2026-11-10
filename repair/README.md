# FMAI journal repair — phone UI

A small isolated Home Assistant app for repairing the EXISTING local journal.
It contains a new ingress upload UI and hashes of two reviewed source packages.
It contains no private journal source package, sensor history, credentials or
producer keys. No downloads, SSH or shell input are accepted by the UI. Only HA ingress proxy
traffic is accepted; no host port is published. Each start permits one upload
with an anti-CSRF nonce; parallel attempts are rejected. Public repository access
is read access, not access to HA or the Supervisor token. The app has manager
rights to rebuild the existing journal, so stop it when repair is finished.

Install through [Home Assistant’s app store](https://my.home-assistant.io/redirect/supervisor_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FSjefsElgen%2Ffmai-journal-repair). Open its web UI in Safari, select the
reviewed `.tgz` source archive from the iPhone Files app, then press
**Klargjør journal**. The UI validates every file against embedded hashes,
backs up only the existing local-app SOURCE directory, replaces that source,
and asks Supervisor to update/build the SAME `local_fmai_z2m_journal` app.
The private source archive is uploaded directly from the phone to HA ingress;
it is never hosted in this helper repository.

The helper mounts only `local_apps`, NOT app-private `/data`, journal SQLite,
activation keys, configuration secrets or R2. Existing data, enrollment and
ACK cursor stay in the original app's volume. It never stops a running source,
creates another producer, edits source options, reduces disk reserve or retries
an uncertain rebuild. Only the journal app must already be stopped/error. Zigbee2MQTT may keep
running with its existing automatic boot/watchdog policy. The stopped journal
is parked with manual boot/watchdog off during its update. It is NOT started
by preparation; a controlled coordinator handover is a separate operation. At least 2 GiB build headroom plus 512 MiB
reserve is required. Real disk shortage is reported, never hidden.

A successful preparation is not journal activation or live R2 verification. Require new
local events and increasing signed R2 ACK before declaring the outage repaired.
The helper is one-shot per start; uncertain outcomes need inspection, not another
blind click. Source backups are retained under `.fmai-repair-backups`.

Publication and installation are NOT performed by building this directory.

## 1.0.2 — preparation while radio runs

No source-radio stop or settings writes; no journal start. Use Supervisor update
when the package version changes (rebuild is only valid for the same version).
Verify installed journal version and unchanged radio state/policy before reporting
prepared. An uncertain response is never retried automatically.
