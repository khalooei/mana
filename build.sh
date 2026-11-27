#!/bin/sh
set -eu

cd "$(dirname "$0")"
case "${1:-}" in
    ''|--gnome-extensions) ;;
    *) printf 'Usage: %s [--gnome-extensions]\n' "$0" >&2; exit 2 ;;
esac
glib-compile-schemas --strict --dry-run schemas
python3 - "${1:-}" <<'PY'
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from stat import S_IFREG
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

store = sys.argv[1] == '--gnome-extensions'
metadata = json.loads(Path('metadata.json').read_text())
repository = os.environ.get('MOASSISTANT_REPOSITORY', '')
if repository:
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}', repository) or repository.split('/')[1] in {'.', '..'}:
        raise SystemExit('MOASSISTANT_REPOSITORY must be a GitHub owner/repo.')
    metadata['url'] = f'https://github.com/{repository}'

shared = ['brand.js', 'panel.js', 'radial.js', 'speech-card.js', 'playback.js', 'usage.js', 'speech.js', 'recorder.js', 'file-picker.js', 'orb.js', 'i18n.js', 'stylesheet.css', 'LICENSE',
          'schemas/org.gnome.shell.extensions.moassistant.gschema.xml']
sources = {name: name for name in shared}
if store:
    metadata['uuid'] = 'moassistant@khalooei.github.io'
    metadata['description'] = (
        'Record and transcribe speech from a floating orb on the GNOME desktop. '
        'Transcribe a local audio file, follow an interim transcript, or generate speech from text. '
        'Set an OpenAI-compatible endpoint, model, and optional API key in Preferences.\n\n'
        'Mana uses the microphone while recording and sends the recording to the configured service '
        'when recording finishes or at intervals in live mode. Selected files and text submitted for speech synthesis are sent to the same service. '
        'It writes the final transcript to the clipboard when copying is enabled '
        'or when you choose Copy transcript. Clipboard copying can be disabled in Preferences.\n\n'
        'Requires GStreamer audio plugins, GStreamer introspection bindings, libsoup 3, and libsecret.'
    )
    # GNOME Extensions assigns its own submission version.
    metadata.pop('version', None)
    metadata.pop('author', None)
    sources.update({'extension.js': 'extension.js', 'prefs.js': 'prefs.js'})
else:
    sources.update({'extension.js': 'github/extension.js', 'prefs.js': 'github/prefs.js',
                    'mana.js': 'extension.js', 'preferences.js': 'prefs.js',
                    'updates.js': 'updates.js', 'update.py': 'update.py'})

output = Path('dist')
output.mkdir(exist_ok=True)
artifact = output / ('mana-gnome-extensions.zip' if store else 'mana.shell-extension.zip')
with tempfile.TemporaryDirectory(dir=output) as staging:
    archive = Path(staging) / artifact.name
    with ZipFile(archive, 'w') as bundle:
        files = {'metadata.json': (json.dumps(metadata, indent=2) + '\n').encode()}
        files.update((name, Path(source).read_bytes()) for name, source in sources.items())
        for name, contents in files.items():
            member = ZipInfo(name)
            member.create_system = 3
            member.external_attr = (S_IFREG | 0o644) << 16
            bundle.writestr(member, contents, compress_type=ZIP_DEFLATED)
    archive.replace(artifact)
print(artifact)
PY
