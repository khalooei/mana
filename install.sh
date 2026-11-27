#!/bin/sh
set -eu

uuid=moassistant@moassistant.local
project=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
filename=moassistant.shell-extension.zip
archive=${1:-"$project/dist/$filename"}

if [ "$(id -u)" -eq 0 ]; then
    printf 'Run this installer as your desktop user, without sudo.\n' >&2
    exit 1
fi
for dependency in gnome-shell gnome-extensions gjs gsettings python3; do
    if ! command -v "$dependency" >/dev/null 2>&1; then
        printf 'Missing dependency: %s. See the MoAssistant installation guide.\n' "$dependency" >&2
        exit 1
    fi
done
if ! gjs -c 'imports.gi.Gst.version_string();' >/dev/null 2>&1; then
    printf 'Missing GStreamer introspection bindings. Install gir1.2-gstreamer-1.0 on Ubuntu.\n' >&2
    exit 1
fi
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
const {Gio, GLib} = imports.gi;
const settings = new Gio.Settings({schema_id: "org.gnome.shell"});
const uuid = ARGV[0];
const enabled = settings.get_strv("enabled-extensions");
const disabled = settings.get_strv("disabled-extensions");
const extensions = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_data_dir(), "gnome-shell", "extensions"]));
function isPreviousMoAssistant(id) {
    if (id === uuid || !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+$/.test(id))
        return false;
    try {
        const [, bytes] = extensions.get_child(id).get_child("metadata.json").load_contents(null);
        const metadata = JSON.parse(new TextDecoder().decode(bytes));
        return metadata.uuid === id && metadata.name === "MoAssistant" &&
            metadata["settings-schema"] === "org.gnome.shell.extensions.moassistant";
    } catch {
        return false;
    }
}
const current = enabled.filter(id => !isPreviousMoAssistant(id));
if (!current.includes(uuid))
    current.push(uuid);
settings.delay();
if (current.join("\n") !== enabled.join("\n") && !settings.set_strv("enabled-extensions", current))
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

read_info() {
    LC_ALL=C gnome-extensions info "$uuid" 2>/dev/null || true
}
info=$(read_info)
loaded_version=$(printf '%s\n' "$info" | awk '$1 == "Version:" { print $2 }')
if [ "$loaded_version" != "$version" ]; then
    printf 'MoAssistant %s is installed and enabled for the next GNOME session.\nSign out and back in once for GNOME to load it.\n' "$version"
    exit 0
fi

for attempt in 1 2 3 4 5; do
    case "$info" in
        *'State: ACTIVE'*)
            printf 'MoAssistant %s is active. Right-click the floating orb to open Preferences.\n' "$version"
            exit 0
            ;;
        *'State: ERROR'*) break ;;
    esac
    sleep 0.2
    info=$(read_info)
done
printf '%s\n' "$info" >&2
printf 'GNOME knows this MoAssistant version, but did not activate it. Check MoAssistant in the GNOME Extensions app.\n' >&2
exit 1
