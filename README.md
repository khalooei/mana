# Mana

**A personal desktop assistant for voice notes and dictation on GNOME.**

Developed by **Mohammad Khalooei**.

**English** · [فارسی](docs/README.fa.md) · [العربية](docs/README.ar.md) · [简体中文](docs/README.zh-CN.md)

![Mana’s floating tool menu and text-to-speech panel](docs/preview.png)

Click the floating orb to open its tools. Mana places the controls in the available space around the orb. Mana shows the result beside the orb and can copy it to your clipboard automatically. The glass-like orb keeps a soft halo at rest and moves more energetically while recording or transcribing. Drag it with the left mouse button to place it anywhere on your displays. Right-click it to open Preferences.

- **Choose your provider.** Configure any hosted or local OpenAI-compatible API that supports audio transcriptions.
- **Choose your language.** The interface supports English, Persian, Arabic, and Simplified Chinese. Set the spoken language separately or leave it blank for provider-side detection.
- **Make it yours.** The orb remembers where you leave it. Use **Desktop** to return it to a corner or change automatic copying. Use **Updates** to opt in to GitHub Releases updates.

## Install on Ubuntu 26.04 and GNOME Shell 50

Install the desktop dependencies once if they are missing.

```sh
sudo apt install python3 libglib2.0-bin gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base \
  gstreamer1.0-plugins-good gir1.2-soup-3.0 gir1.2-secret-1 xdg-desktop-portal
```

Download `mana.shell-extension.zip` and `install.sh` into the same folder. Run the installer as your desktop user.

```sh
cd ~/Downloads
sh ./install.sh
```

The installer registers Mana in your enabled extensions. After a first ZIP install, sign out and back in so GNOME can discover it. The orb appears automatically after you return. Right-click the orb or open Mana from the top bar to access Preferences.

If you are upgrading from 1.3.0 or earlier, run the current installer once to switch to the new extension identifier. Your saved settings and API key carry over.

## Choose an input or tool

- **Live** shows a draft while you speak and finishes when you stop it, up to the 90-second recording limit. It sends periodic audio snapshots and a final transcription request.
- **Dictate** ends after about 1.6 seconds of silence following speech. After eight seconds without detected speech, it ends without sending audio.
- **Audio file** transcribes a supported local file up to 25 MB.
- **Text to speech** sends the entered text to your provider’s `/audio/speech` endpoint and plays the audio on demand. Configure the synthesis model and voice in Preferences. Closing the card stops playback and keeps the draft available for the current session.
- **Usage** shows the day’s local transcription requests, synthesis requests, audio volume and text characters. Your provider determines billing.
- **About** shows the installed version, update status, and project links. The GitHub build can check and install a newer release from this panel.

The first strong character sets transcript direction, so Persian and Arabic start on the right in English and other interfaces.

## Desktop controls

Open **Mana** from the GNOME top bar to see the current status, start a transcription, open Preferences, or visit the project and developer pages. The menu can hide the floating orb. The **Desktop** preferences control the visibility of both the orb and the top-bar icon. An amber badge marks a newer release or an installed update waiting for the next session.

## Connect an OpenAI-compatible API

In **Speech to text**, enter the following settings and select **Save service settings**.

| Setting | What to enter |
| --- | --- |
| API endpoint | A base URL such as `https://api.openai.com/v1` or `http://localhost:8000/v1`, or the full `…/audio/transcriptions` URL |
| Transcription model | A model supported by your provider, such as `whisper-1` |
| API key | Only if your provider requires it. The key is stored in the system keyring for that service origin |
| Spoken language | Leave blank for automatic detection, or enter a two-letter code such as `en`, `fa`, `ar`, or `zh` |

The provider needs to accept `POST /audio/transcriptions` with a `multipart/form-data` request containing a WAV file and a model name. When you finish recording, Mana sends the audio to the service you configured and removes the temporary file after the request finishes or is canceled. Recordings stop automatically after 90 seconds.

Use **Test connection** to send a one-second generated audio sample and verify that the configured endpoint, model, and credentials are accepted.

## Enable automatic updates

Open **Preferences → Updates** and turn on **Install updates automatically**. The official repository is prefilled. To use a different trusted public repository, enter it as `owner/repo` and press Enter. Use **Check for updates** on the first settings page or in **Updates** to check immediately. A progress bar shows the download percentage and the verification and installation stages.

While the extension is active, Mana checks for stable releases once a day. It verifies the package’s SHA-256 digest against GitHub Releases and checks GNOME Shell compatibility before installation. Sign out and back in after an update to load the new version. Your settings stay in your GNOME profile and your API keys stay in the system keyring.

## If the orb does not appear

After installing from ZIP, sign out of GNOME and sign back in. If the orb is still missing, open the **Extensions** app and check that both extensions and Mana are enabled.

Open Mana’s preferences from the Extensions app if the orb and the top-bar icon are both hidden.
