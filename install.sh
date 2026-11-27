#!/bin/sh
set -eu

uuid=moassistant@yasP.local
project=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
archive=${1:-"$project/dist/$uuid.shell-extension.zip"}

for dependency in gnome-shell gnome-extensions gst-launch-1.0 python3; do
    if ! command -v "$dependency" >/dev/null 2>&1; then
        printf 'Missing dependency: %s. See README.md for Ubuntu installation commands.\n' "$dependency" >&2
        exit 1
    fi
done

case $(gnome-shell --version) in
    'GNOME Shell 50'|'GNOME Shell 50.'*) ;;
    *) printf 'MoAssistant requires GNOME Shell 50.\n' >&2; exit 1 ;;
esac

if [ ! -f "$archive" ]; then
    printf 'Package missing: %s. Build with ./build.sh or pass the downloaded release ZIP.\n' "$archive" >&2
    exit 1
fi

gnome-extensions install --force "$archive"
if gnome-extensions enable "$uuid"; then
    printf 'MoAssistant is enabled. Right-click the floating orb to open Preferences.\n'
else
    printf 'MoAssistant is installed. Sign out and back in, then run:\n  gnome-extensions enable %s\n' "$uuid"
fi
