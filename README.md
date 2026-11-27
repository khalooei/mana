# MoAssistant

**A personal desktop assistant for voice notes and dictation on GNOME.**

Developed by **Mohammad Khalooei**.

**English** · [فارسی](docs/README.fa.md) · [العربية](docs/README.ar.md) · [简体中文](docs/README.zh-CN.md)

![MoAssistant recording in English and displaying a transcript in Persian](docs/preview.png)

Click the floating orb to record, then click again to transcribe. MoAssistant shows the result beside the orb and can copy it to your clipboard automatically. The glass-like orb keeps a soft halo at rest and moves more energetically while recording or transcribing. Drag it with the left mouse button to place it anywhere on your displays. Right-click it to open Preferences.

- **Choose your provider.** Configure any hosted or local OpenAI-compatible API that supports audio transcriptions.
- **Choose your language.** The interface supports English, Persian, Arabic, and Simplified Chinese. Set the spoken language separately or leave it blank for provider-side detection.
- **Make it yours.** The orb remembers where you leave it. Use **Desktop** to return it to a corner or change automatic copying. Use **Updates** to opt in to GitHub Releases updates.

## Install on Ubuntu 26.04 and GNOME Shell 50

Install the desktop dependencies once if they are missing.

```sh
sudo apt install python3 glib2.0-bin gstreamer1.0-tools gstreamer1.0-plugins-base \
  gstreamer1.0-plugins-good gir1.2-soup-3.0 gir1.2-secret-1
```

Download `moassistant@yasP.local.shell-extension.zip` from the repository’s [Releases page](https://github.com/khalooei/moassistant/releases). For the ZIP that comes with the project, use `./install.sh` from the `moassistant` directory, or pass a downloaded ZIP as the script’s argument. To install a ZIP directly from your Downloads directory, run:

```sh
gnome-extensions install --force ~/Downloads/moassistant@yasP.local.shell-extension.zip
gnome-extensions enable moassistant@yasP.local
```

If GNOME has yet to discover the extension, sign out and back in, then run the `enable` command again. Right-click the orb to open Preferences. The same window opens with `gnome-extensions prefs moassistant@yasP.local`.

## Connect an OpenAI-compatible API

In **Speech to text**, enter the following settings and select **Save service settings**.

| Setting | What to enter |
| --- | --- |
| API endpoint | A base URL such as `https://api.openai.com/v1` or `http://localhost:8000/v1`, or the full `…/audio/transcriptions` URL |
| Transcription model | A model supported by your provider, such as `whisper-1` |
| API key | Only if your provider requires it. The key is stored in the system keyring for that service origin |
| Spoken language | Leave blank for automatic detection, or enter a two-letter code such as `en`, `fa`, `ar`, or `zh` |

The provider needs to accept `POST /audio/transcriptions` with a `multipart/form-data` request containing a WAV file and a model name. When you finish recording, MoAssistant sends the audio to the service you configured and removes the temporary file after the request finishes or is canceled. Recordings stop automatically after 90 seconds.

## Enable automatic updates

Open **Preferences → Updates** and turn on **Install updates automatically**. The official repository is prefilled. To use a different trusted public repository, enter it as `owner/repo` and press Enter. Use **Check for updates** on the first settings page or in **Updates** to check immediately.

While the extension is active, MoAssistant checks for stable releases once a day. It verifies the package’s SHA-256 digest against GitHub Releases and checks GNOME Shell compatibility before installation. Sign out and back in after an update to load the new version. Your settings stay in your GNOME profile and your API keys stay in the system keyring.

## Build and publish

```sh
./build.sh
./install.sh
```

The build puts the installable bundle in `dist/`. Publish the **contents** of `moassistant` at the root of the public GitHub repository, including `.github/workflows/release.yml`. With the source committed and pushed, publish this version by pushing its tag:

```sh
git tag v1.2.0
git push origin v1.2.0
```

The workflow checks that the tag matches `version-name` in `metadata.json`, embeds the repository URL into the bundle, and attaches the ZIP to a stable GitHub release. For later releases, increase the integer `version`, set `version-name` to the new semantic version, and push the matching `vMAJOR.MINOR.PATCH` tag.
