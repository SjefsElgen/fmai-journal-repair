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

## 1.0.3 — prepare .8 or .9 on the existing local volume

Use the existing manual repair app through HA ingress. Keep it stopped outside maintenance.
The old single-file repair form is for historical stopped installations only.
For the .8/.9 form supply both unchanged tar.gz archives named in repair/releases.json.
The ingress POST to stage accepts target (full version), previous (.8 base64) and
candidate (.9 base64) as JSON with the page's X-Repair-Nonce. Read status after 202.
A new start is required for a second operation. No archive or options belong in Git.

The helper checks both archives, every file on disk, the installed version, available
version, radio ownership, disabled automatic updates and available space. A successful
stage keeps the existing radio owner running. It only reloads the store. The original
source and verified return archive are under .fmai-repair-backups/<id>. No journal
database, private runtime data or credentials are mounted, copied or restored.
If interrupted, inspect installed and offered versions and the source backup before
any further action. Do not automatically repeat a Supervisor request. If interrupted
between directory renames, restore the verified original source directory from the
backup before reloading the store.

Confirm the source SHA and store version before the normal Supervisor update of
local_fmai_z2m_journal. That update restarts the radio process. Stage alone does not
establish continuous physical capture. Require independent proof of coverage through
the restart before activation where zero measurement loss is required. Check the
same producer, epoch, sequence, ACK progress, R2, Silver and Gold afterwards.
To undo staging choose .8 with both reviewed packages. If .9 is installed, apply
the .8 source through Supervisor update with the same continuity checks. Never
uninstall, replace the volume, rewind the database or start a second coordinator.

Build the helper from the exact release commit with the pinned Dockerfile.aarch64
or Dockerfile.amd64 in repair (build context repair). To reproduce the source
artifact use git archive --format=tar HEAD repair | gzip -n and sha256sum.
To test locally use Node 24 and set PACKAGES to the parent of the two unmodified
fmai-z2m-journal-<version> directories and matching .tar.gz files, then run
node --test stage.test.mjs. Tests use a temporary source directory and simulated
Supervisor. The existing startup workflow requires no private inputs.

## 1.0.4 — manual stop

Close the ingress listener on SIGTERM or SIGINT and allow pending work to finish. Stop the helper after checking the final status.
