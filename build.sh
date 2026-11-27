#!/bin/sh
set -eu

cd "$(dirname "$0")"
glib-compile-schemas --strict --dry-run schemas
python3 - <<'PY'
import json
import os
from pathlib import Path
import re
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

metadata = json.loads(Path('metadata.json').read_text())
repository = os.environ.get('MOASSISTANT_REPOSITORY', '')
if repository:
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}', repository) or repository.split('/')[1] in {'.', '..'}:
        raise SystemExit('MOASSISTANT_REPOSITORY must be a GitHub owner/repo.')
    metadata['url'] = f'https://github.com/{repository}'

sources = ['extension.js', 'prefs.js', 'speech.js', 'orb.js', 'i18n.js', 'updates.js', 'update.py',
           'stylesheet.css', 'schemas/org.gnome.shell.extensions.moassistant.gschema.xml']
output = Path('dist')
output.mkdir(exist_ok=True)
artifact = output / f"{metadata['uuid']}.shell-extension.zip"
with tempfile.TemporaryDirectory(dir=output) as staging:
    archive = Path(staging) / artifact.name
    with ZipFile(archive, 'w', ZIP_DEFLATED) as bundle:
        bundle.writestr('metadata.json', json.dumps(metadata, indent=2) + '\n')
        for source in sources:
            bundle.write(source)
    archive.replace(artifact)
print(artifact)
PY
