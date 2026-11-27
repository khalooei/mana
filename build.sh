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
from stat import S_IFREG
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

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
    with ZipFile(archive, 'w') as bundle:
        files = {'metadata.json': (json.dumps(metadata, indent=2) + '\n').encode()}
        files.update((source, Path(source).read_bytes()) for source in sources)
        for name, contents in files.items():
            member = ZipInfo(name)
            member.create_system = 3
            member.external_attr = (S_IFREG | 0o644) << 16
            bundle.writestr(member, contents, compress_type=ZIP_DEFLATED)
    archive.replace(artifact)
print(artifact)
PY
