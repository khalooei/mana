#!/bin/sh
set -eu

cd "$(dirname "$0")"
./build.sh
python3 - <<'PY'
import json
from pathlib import Path
import re
import shutil

output = Path('dist/site')
downloads = output / 'downloads'
downloads.mkdir(parents=True, exist_ok=True)
metadata = json.loads(Path('metadata.json').read_text())
for obsolete in list(downloads.glob('moassistant@*.shell-extension.zip')) + list(downloads.glob('moassistant.shell-extension.zip')):
    obsolete.unlink()
for source in [Path('dist/mana.shell-extension.zip'), Path('install.sh')]:
    shutil.copy2(source, downloads / source.name)
for name in ['app.js', 'styles.css']:
    shutil.copy2(Path('docs') / name, output / name)
page = Path('docs/index.html').read_text().replace('<html lang="en">', '<html lang="en" data-bundled>')
page = re.sub(r'(<span data-version>)v[^<]+', lambda match: match[1] + 'v' + metadata['version-name'], page)
page = re.sub(r'href="[^"]+" data-file="([^"]+)"', r'href="downloads/\1" data-file="\1"', page)
(output / 'index.html').write_text(page)
print(output / 'index.html')
PY
