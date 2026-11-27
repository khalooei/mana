import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';

import { errorMessage } from './i18n.js';
import { createPlayback } from './playback.js';
import { MAX_SPEECH_CHARACTERS, synthesizeSpeech } from './speech.js';

export class SpeechCard {
    constructor(t, getSettings, initialText = '') {
        this._t = t;
        this._getSettings = getSettings;
        this._request = null;
        this._player = null;
        this._playing = false;
        this.actor = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'mana-speech', visible: false });
        this._entry = new St.Entry({ text: initialText, hint_text: t('speechPlaceholder'),
            style_class: 'mana-speech-entry', can_focus: true });
        const editor = this._entry.clutter_text;
        editor.set_single_line_mode(false);
        editor.set_line_wrap(true);
        editor.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
        editor.set_activatable(false);
        editor.set_max_length(MAX_SPEECH_CHARACTERS);
        this.actor.add_child(this._entry);
        const actions = new St.BoxLayout({ style_class: 'mana-actions' });
        this._generate = new St.Button({ label: t('generateSpeech'), style_class: 'mana-action mana-primary',
            can_focus: true, track_hover: true });
        this._generate.connect('clicked', () => this._synthesize());
        this._play = new St.Button({ label: t('playSpeech'), style_class: 'mana-action mana-secondary',
            can_focus: true, track_hover: true, visible: false });
        this._play.connect('clicked', () => this._togglePlayback());
        actions.add_child(this._generate);
        actions.add_child(this._play);
        this.actor.add_child(actions);
        this._status = new St.Label({ text: t('speechHint'), style_class: 'mana-description' });
        this._status.clutter_text.line_wrap = true;
        this.actor.add_child(this._status);
        const placeText = () => {
            const rtl = Pango.find_base_dir(this.text, -1) === Pango.Direction.RTL;
            const direction = rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR;
            this._entry.set_text_direction(direction);
            editor.set_text_direction(direction);
            editor.set_line_alignment(rtl ? Pango.Alignment.RIGHT : Pango.Alignment.LEFT);
        };
        editor.connect('text-changed', () => {
            placeText();
            this.suspend();
            this._player?.destroy();
            this._player = null;
            this._play.hide();
            this._status.text = t('speechHint');
            this._refresh();
        });
        placeText();
        this._refresh();
    }

    get text() {
        return this._entry.text;
    }

    _refresh() {
        this._generate.reactive = !!this.text.trim() && !this._request;
        this._generate.can_focus = this._generate.reactive;
        this._generate.label = this._t(this._request ? 'generatingSpeech' : 'generateSpeech');
        this._play.label = this._t(this._playing ? 'stopPlayback' : 'playSpeech');
    }

    async _synthesize() {
        if (this._request)
            return;
        const request = new Gio.Cancellable();
        this._request = request;
        this._player?.stop();
        this._playing = false;
        this._play.hide();
        this._status.text = this._t('generatingSpeech');
        this._refresh();
        try {
            const { bytes, extension } = await synthesizeSpeech(this.text.trim(), this._getSettings(), request);
            if (this._request !== request)
                return;
            const player = await createPlayback(bytes, extension, request, failed => {
                this._playing = false;
                this._status.text = this._t(failed ? 'playbackFailed' : 'speechReady');
                this._refresh();
            });
            if (this._request !== request) {
                player.destroy();
                return;
            }
            this._player?.destroy();
            this._player = player;
            this._status.text = this._t('speechReady');
            this._play.show();
        } catch (error) {
            if (this._request === request)
                this._status.text = errorMessage(error, this._t, 'speechFailed');
        } finally {
            if (this._request === request) {
                this._request = null;
                this._refresh();
            }
        }
    }

    _togglePlayback() {
        if (!this._player)
            return;
        if (this._playing) {
            this._player.stop();
            this._playing = false;
            this._status.text = this._t('speechReady');
        } else {
            try {
                this._player.play();
                this._playing = true;
                this._status.text = this._t('playingSpeech');
            } catch (error) {
                this._status.text = errorMessage(error, this._t, 'playbackFailed');
            }
        }
        this._refresh();
    }

    suspend() {
        this._request?.cancel();
        this._request = null;
        this._player?.stop();
        this._playing = false;
        this._play.visible = !!this._player;
        this._status.text = this._t(this._player ? 'speechReady' : 'speechHint');
        this._refresh();
    }

    destroy() {
        this.suspend();
        this._player?.destroy();
        this._player = null;
        this.actor.destroy();
    }
}
