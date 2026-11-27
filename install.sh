#!/bin/sh
set -eu

uuid=moassistant@yasP.local
project=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
filename=$uuid.shell-extension.zip
archive=${1:-"$project/dist/$filename"}

if [ "$(id -u)" -eq 0 ]; then
    printf 'Run this installer as your desktop user, without sudo.\n' >&2
    exit 1
fi
for dependency in gnome-shell gnome-extensions gjs gsettings gst-launch-1.0 python3; do
    if ! command -v "$dependency" >/dev/null 2>&1; then
        printf 'Missing dependency: %s. See the MoAssistant installation guide.\n' "$dependency" >&2
        exit 1
    fi
done
case $(gnome-shell --version) in
    'GNOME Shell 50'|'GNOME Shell 50.'*) ;;
    *) printf 'MoAssistant requires GNOME Shell 50.\n' >&2; exit 1 ;;
esac

if [ "$#" -eq 0 ] && [ ! -f "$archive" ]; then
    if [ -f "$project/$filename" ]; then
        archive=$project/$filename
    elif [ -x "$project/build.sh" ]; then
        "$project/build.sh"
    fi
fi
if [ ! -f "$archive" ]; then
    printf 'Package missing: %s. Place the downloaded ZIP next to this installer or pass its path.\n' "$archive" >&2
    exit 1
fi

version=$(python3 - "$archive" "$uuid" <<'PY'
import json
import sys
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as bundle:
    metadata = json.loads(bundle.read('metadata.json'))
if metadata.get('uuid') != sys.argv[2] or '50' not in metadata.get('shell-version', []):
    raise SystemExit('This ZIP is not a MoAssistant package for GNOME Shell 50.')
print(metadata['version-name'])
PY
)
gnome-extensions install --force "$archive"

# GNOME Shell discovers local ZIP installations at the start of a session.
# Queue the UUID without replacing the user's other enabled extensions.
gjs -c '
const Gio = imports.gi.Gio;
const settings = new Gio.Settings({schema_id: "org.gnome.shell"});
const uuid = ARGV[0];
const enabled = settings.get_strv("enabled-extensions");
const disabled = settings.get_strv("disabled-extensions");
settings.delay();
if (!enabled.includes(uuid) && !settings.set_strv("enabled-extensions", [...enabled, uuid]))
    throw new Error("GNOME does not allow changing the enabled extensions list");
if (disabled.includes(uuid) && !settings.set_strv("disabled-extensions", disabled.filter(item => item !== uuid)))
    throw new Error("GNOME does not allow enabling this extension");
settings.apply();
Gio.Settings.sync();
' "$uuid"

if [ "$(gsettings get org.gnome.shell allow-extension-installation)" = false ]; then
    printf 'MoAssistant %s was installed. This GNOME profile blocks user-installed extensions.\n' "$version" >&2
    exit 1
fi
if [ "$(gsettings get org.gnome.shell disable-user-extensions)" = true ]; then
    printf 'MoAssistant %s was queued. Turn on extensions in the GNOME Extensions app. If this is a first install, sign out and back in afterward.\n' "$version"
    exit 0
fi

info=$(LC_ALL=C gnome-extensions info "$uuid" 2>/dev/null || true)
case "$info" in
    *'State: ERROR'*)
        printf '%s\n' "$info" >&2
        printf 'MoAssistant is registered, but GNOME reported an error while loading it.\n' >&2
        exit 1
        ;;
esac
if printf '%s\n' "$info" | awk -v version="$version" '$1 == "Version:" && $2 == version { current = 1 } $1 == "State:" && $2 == "ACTIVE" { active = 1 } END { exit !(current && active) }'; then
    printf 'MoAssistant %s is active. Right-click the floating orb to open Preferences.\n' "$version"
else
    printf 'MoAssistant %s is installed and enabled for your next GNOME session.\nSign out and back in once. The orb appears automatically.\n' "$version"
fi
