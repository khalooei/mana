import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Pango from 'gi://Pango';
import St from 'gi://St';
import Shell from 'gi://Shell';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { DEVELOPER, PRODUCT, WEBSITE } from './brand.js';
import { RadialMenu } from './radial.js';
import { SpeechCard } from './speech-card.js';
import { recordUsage, todayUsage } from './usage.js';
import { ManaPanel } from './panel.js';
import { pickAudioFile } from './file-picker.js';
import { errorMessage, localization, LocalizedError } from './i18n.js';
import { ORB_CANVAS, OrbVisual } from './orb.js';
import { beginRecording } from './recorder.js';
import { readConfiguration, readSpeechConfiguration, transcribeFile, transcribeRecording } from './speech.js';

const SIZE = 74;
const MARGIN = 20;
const MAX_RECORDING = 90_000_000;
const INITIAL_SILENCE = 8_000_000;
const END_SILENCE = 1_600_000;
const LIVE_INTERVAL = 3_000_000;


const clamp = (value, lower, upper) => Math.min(Math.max(value, lower), Math.max(lower, upper));

const states = {
    speech: { title: 'radialSpeech', icon: 'audio-speakers-symbolic', hint: 'radialSpeech' },
    usage: { title: 'dailyUsage', icon: 'view-list-ordered-symbolic', hint: 'dailyUsage' },
    about: { title: 'radialAbout', icon: 'help-about-symbolic', hint: 'radialAbout' },
    choose: { title: 'chooseSource', icon: 'view-list-symbolic', hint: 'chooseSource' },
    selecting: { title: 'selectFile', icon: 'document-open-symbolic', hint: 'selectFile' },
    idle: { title: 'speechToText', icon: 'audio-input-microphone-symbolic', hint: 'start' },
    recording: { title: 'recording', icon: 'media-playback-stop-symbolic', hint: 'stop' },
    processing: { title: 'processing', icon: 'content-loading-symbolic', hint: 'processing' },
    success: { title: 'ready', icon: 'emblem-ok-symbolic', hint: 'ready' },
    error: { title: 'failed', icon: 'dialog-warning-symbolic', hint: 'failed' },
};

function label(text, styleClass) {
    return new St.Label({ text, style_class: styleClass });
}

function iconButton(iconName, name) {
    return new St.Button({
        child: new St.Icon({ icon_name: iconName, icon_size: 16 }),
        style_class: 'mana-icon-button', accessible_name: name,
        can_focus: true, track_hover: true,
    });
}

export default class Mana extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._state = 'idle';
        this._transcript = '';
        this._draft = '';
        this._radial = null;
        this._speech = null;
        this._aboutFeedback = null;
        this._aboutChecking = false;
        this._cardClosing = false;
        this._cardLayoutSource = 0;
        this._detail = null;
        this._copied = false;
        this._animationTick = 0;
        this._recordingTick = 0;
        this._job = null;
        this._availableVersion = '';
        this._updatePending = false;
        this._storeUpdate = false;

        this._drag = null;
        const orbLayout = new St.Widget({ layout_manager: new Clutter.FixedLayout() });
        this._visual = new OrbVisual();
        const inset = (SIZE - ORB_CANVAS) / 2;
        this._visual.actor.set_position(inset, inset);
        orbLayout.add_child(this._visual.actor);
        this._orbIcon = new St.Icon({ icon_size: 12, style_class: 'mana-orb-icon' });
        this._badge = new St.Bin({ child: this._orbIcon, style_class: 'mana-orb-badge',
            width: 20, height: 20, x: SIZE - 24, y: SIZE - 24 });
        orbLayout.add_child(this._badge);
        this._orb = new St.Button({
            child: orbLayout, width: SIZE, height: SIZE, can_focus: true, track_hover: true,
            toggle_mode: false, button_mask: St.ButtonMask.ONE | St.ButtonMask.THREE,
            cursor_type: Clutter.CursorType.GRAB,
        });
        this._orb.connect('clicked', (_button, mouseButton) => {
            if (mouseButton === 3)
                this._openSettings();
            else if (!this._drag)
                this._onOrbClick(!mouseButton);
        });
        this._orbHoverSignal = this._orb.connect('notify::hover', () => this._updateOrbHighlight());
        this._addDragGesture();
        this._orb.connect('key-press-event', (_actor, event) => this._escape(event));

        this._orbLayer = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: SIZE, height: SIZE });
        this._orbLayer.add_child(this._orb);
        Main.layoutManager.addTopChrome(this._orbLayer, { trackFullscreen: true });
        this._orbLayerVisibilitySignal = this._orbLayer.connect('notify::visible', () => {
            if (!this._orbLayer.visible) {
                this._radial?.close(false);
                this._closeCard();
            }
        });
        this._panel = new ManaPanel(this.uuid, this._settings, {
            activate: () => {
                if (this._job)
                    this._activateOrb();
                else if (['success', 'error'].includes(this._state))
                    this._showCard();
                else
                    this._showModes();
            },
            preferences: () => this._openSettings(),
        }, localization(this._settings.get_string('interface-language')).t);
        this._loadInterface();
        this._refreshVisibility();
        this._orbVisibilitySignal = this._settings.connect('changed::show-orb', () => this._refreshVisibility());
        this._panelVisibilitySignal = this._settings.connect('changed::show-panel', () => this._refreshVisibility());
        this._storeUpdate = Main.extensionManager.lookup(this.uuid)?.hasUpdate ?? false;
        this._storeUpdateSignal = Main.extensionManager.connect('extension-state-changed', (_manager, extension) => {
            if (extension.uuid === this.uuid) {
                this._storeUpdate = extension.hasUpdate;
                this._refreshUpdateBadge();
            }
        });
        this._refreshUpdateBadge();
        this._monitorSignal = Main.layoutManager.connect('monitors-changed', () => this._place());
        this._workAreaSignal = global.display.connect('workareas-changed', () => this._place());
        this._positionSignal = this._settings.connect('changed::position', () => this._place());
        this._floatingSignal = this._settings.connect('changed::floating-position', () => this._place());
        this._languageSignal = this._settings.connect('changed::interface-language', () => this._loadInterface());
    }

    disable() {
        this._radial?.close(false);
        this._cancel();
        this._stopAnimation();
        this._settings.disconnect(this._positionSignal);
        this._settings.disconnect(this._floatingSignal);
        this._settings.disconnect(this._languageSignal);
        this._settings.disconnect(this._orbVisibilitySignal);
        this._settings.disconnect(this._panelVisibilitySignal);
        Main.extensionManager.disconnect(this._storeUpdateSignal);
        Main.layoutManager.disconnect(this._monitorSignal);
        global.display.disconnect(this._workAreaSignal);
        this._drag = null;
        this._orbLayer.disconnect(this._orbLayerVisibilitySignal);
        this._orb.disconnect(this._orbHoverSignal);
        this._radial?.destroy();
        this._destroyCard();
        this._visual.destroy();
        this._panel.destroy();
        this._orbLayer.destroy();
        this._card = this._orb = this._orbLayer = this._panel = this._settings = this._radial = this._speech = null;
    }

    _destroyCard() {
        if (this._cardLayoutSource) {
            GLib.source_remove(this._cardLayoutSource);
            this._cardLayoutSource = 0;
        }
        if (this._card) {
            this._card.remove_all_transitions();
            this._card.disconnect(this._cardHeightSignal);
            // Resolve any pending allocation while the actor is still on the stage.
            this._card.get_allocation_box();
            this._card.hide();
            Main.layoutManager.removeChrome(this._card);
            this._speech?.destroy();
            this._card.destroy();
        }
        this._aboutStatus = this._card = this._speech = null;
        this._cardClosing = false;
    }

    _loadInterface() {
        const hadCard = !!this._card;
        const wasOpen = this._card?.visible && !this._cardClosing;
        const resumeRadial = this._radial?.opened;
        const speechText = this._speech?.text ?? '';
        this._radial?.destroy();
        this._radial = null;
        this._destroyCard();
        this._locale = localization(this._settings.get_string('interface-language'));
        this._panel.localize(this._locale.t);
        this._refreshUpdateBadge();
        if (hadCard) {
            this._ensureCard(speechText);
            this._setState(this._state, this._detail);
        } else {
            this._updateStatus();
        }
        if (resumeRadial)
            this._openRadial();
        else if (wasOpen)
            this._showCard();
    }

    _ensureCard(speechText = '') {
        if (this._card)
            return;
        this._buildCard(this._inputModes(), speechText);
        Main.layoutManager.addTopChrome(this._card);
        this._cardHeightSignal = this._card.connect('notify::height', card => {
            if (!card.mapped || this._cardLayoutSource)
                return;
            this._cardLayoutSource = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._cardLayoutSource = 0;
                this._place();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _inputModes() {
        return [
            { icon: 'media-record-symbolic', title: 'radialLive', detail: 'liveTip', run: () => this._start(true) },
            { icon: 'audio-input-microphone-symbolic', title: 'radialDictate', detail: 'smartTip', run: () => this._start() },
            { icon: 'document-open-symbolic', title: 'radialFile', detail: 'uploadTip', run: () => this._upload() },
            { icon: 'audio-speakers-symbolic', title: 'radialSpeech', detail: 'speechHint', run: () => this._showTool('speech') },
            { icon: 'view-list-ordered-symbolic', title: 'radialUsage', run: () => this._showTool('usage') },
            { icon: 'help-about-symbolic', title: 'radialAbout', run: () => this._showTool('about') },
        ];
    }

    _buildCard(modes, speechText) {
        const { rtl, t } = this._locale;
        const leading = rtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
        const add = (box, children) => {
            for (const child of rtl ? children.toReversed() : children)
                box.add_child(child);
        };
        this._card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL, style_class: 'mana-card', reactive: true,
            visible: false, width: 350,
        });
        this._card.set_text_direction(rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR);
        this._card.connect('key-press-event', (_actor, event) => this._escape(event));

        const header = new St.BoxLayout({ style_class: 'mana-header' });
        const brand = label(PRODUCT, 'mana-brand');
        brand.x_expand = true;
        brand.x_align = leading;
        brand.y_align = Clutter.ActorAlign.CENTER;
        const settings = iconButton('emblem-system-symbolic', t('preferences'));
        settings.connect('clicked', () => this._openSettings());
        const close = iconButton('window-close-symbolic', t('close'));
        close.connect('clicked', () => this._closeCard(true));
        add(header, [brand, settings, close]);
        this._card.add_child(header);

        const status = new St.BoxLayout({ style_class: 'mana-status', x_align: leading });
        this._statusIcon = new St.Icon({ icon_size: 15 });
        this._title = label('', 'mana-title');
        this._title.y_align = Clutter.ActorAlign.CENTER;
        add(status, [this._statusIcon, this._title]);
        this._card.add_child(status);

        this._description = label('', 'mana-description');
        this._description.clutter_text.line_wrap = true;
        this._description.x_align = leading;
        this._description.clutter_text.set_text_direction(rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR);
        this._description.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this._description.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._card.add_child(this._description);

        this._sourceMenu = new St.ScrollView({ hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true, visible: false });
        const sources = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'mana-sources' });
        this._sourceMenu.set_child(sources);
        const sourceButton = (icon, title, description, onClick) => {
            const copy = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
            copy.add_child(label(t(title), 'mana-source-title'));
            if (description)
                copy.add_child(label(t(description), 'mana-source-caption'));
            const row = new St.BoxLayout({ style_class: 'mana-source-row' });
            add(row, [new St.Icon({ icon_name: icon, icon_size: 19, style_class: 'mana-source-icon',
                y_align: Clutter.ActorAlign.CENTER }), copy]);
            const button = new St.Button({ child: row, style_class: 'mana-source', can_focus: true,
                track_hover: true, accessible_name: t(title) });
            button.connect('clicked', onClick);
            sources.add_child(button);
        };
        for (const { icon, title, detail, run } of modes)
            sourceButton(icon, title, detail, run);
        this._card.add_child(this._sourceMenu);
        this._buildTools(speechText);

        this._wave = new St.BoxLayout({
            style_class: 'mana-wave', x_align: Clutter.ActorAlign.CENTER, height: 24,
        });
        this._bars = [10, 16, 23, 16, 10].map(height => {
            const bar = new St.Widget({
                style_class: 'mana-wave-bar', width: 4, height,
                y_align: Clutter.ActorAlign.CENTER,
                pivot_point: new Graphene.Point({ x: 0.5, y: 0.5 }),
            });
            this._wave.add_child(bar);
            return bar;
        });
        this._card.add_child(this._wave);

        this._scroll = new St.ScrollView({
            style_class: 'mana-scroll', hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true, visible: false,
        });
        const result = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });
        this._resultLabel = label('', 'mana-result');
        this._resultLabel.x_expand = true;
        this._resultLabel.x_align = Clutter.ActorAlign.FILL;
        this._resultLabel.clutter_text.line_wrap = true;
        this._resultLabel.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this._resultLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        result.add_child(this._resultLabel);
        this._scroll.set_child(result);
        this._card.add_child(this._scroll);

        const actions = new St.BoxLayout({ style_class: 'mana-actions', x_align: leading });
        this._primary = new St.Button({
            style_class: 'mana-action mana-primary', can_focus: true, track_hover: true,
        });
        this._primary.connect('clicked', () => {
            if (this._state === 'success')
                this._copy();
            else if (this._state === 'recording')
                this._stopRecording();
            else
                this._showModes();
        });
        this._secondary = new St.Button({
            style_class: 'mana-action mana-secondary', can_focus: true, track_hover: true,
        });
        this._secondary.connect('clicked', () => {
            if (this._job)
                this._cancel();
            else
                this._showModes();
        });
        add(actions, [this._primary, this._secondary]);
        this._card.add_child(actions);
    }

    _buildTools(speechText) {
        const { t } = this._locale;
        this._speech = new SpeechCard(t, () => this._serviceConfiguration(true), speechText);
        this._card.add_child(this._speech.actor);
        this._usageView = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'mana-tool', visible: false });
        this._usageValues = ['usageTranscriptions', 'usageSpeech', 'usageAudio', 'usageCharacters'].map(key => {
            const row = new St.BoxLayout({ style_class: 'mana-stat' });
            const name = label(t(key), 'mana-stat-label');
            name.x_expand = true;
            const value = label('', 'mana-stat-value');
            row.add_child(name);
            row.add_child(value);
            this._usageView.add_child(row);
            return value;
        });
        this._card.add_child(this._usageView);

        this._aboutView = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'mana-tool', visible: false });
        this._aboutView.add_child(label(t('author'), 'mana-about-author'));
        this._aboutView.add_child(label(`${t('installedVersion')} · ${this.metadata['version-name']}`, 'mana-description'));
        this._aboutStatus = label('', 'mana-description');
        this._aboutStatus.clutter_text.line_wrap = true;
        this._aboutView.add_child(this._aboutStatus);
        const action = (title, callback, primary = false) => {
            const button = new St.Button({ label: t(title), can_focus: true, track_hover: true,
                style_class: `mana-action ${primary ? 'mana-primary' : 'mana-secondary'}` });
            button.connect('clicked', callback);
            this._aboutView.add_child(button);
            return button;
        };
        this._aboutUpdate = action(this._runAboutUpdate ? 'checkUpdates' : 'manageUpdates', () => {
            if (this._runAboutUpdate)
                this._runAboutUpdate();
            else {
                const app = Shell.AppSystem.get_default().lookup_app('org.gnome.Extensions.desktop') ??
                    Shell.AppSystem.get_default().lookup_app('com.mattjakeman.ExtensionManager.desktop');
                if (app)
                    app.activate();
                else
                    Gio.AppInfo.launch_default_for_uri('https://extensions.gnome.org/', null);
            }
        }, true);
        action('officialWebsite', () => Gio.AppInfo.launch_default_for_uri(WEBSITE, null));
        action('developerWebsite', () => Gio.AppInfo.launch_default_for_uri(DEVELOPER, null));
        this._card.add_child(this._aboutView);
    }

    _serviceConfiguration(speech = false) {
        const settings = this._settings;
        const configuration = speech ? readSpeechConfiguration(settings) : readConfiguration(settings);
        return { ...configuration, onRequest: (type, amount) => recordUsage(settings, type, amount) };
    }

    _refreshUsage() {
        const { numbers } = todayUsage(this._settings);
        const locale = this._locale.locale;
        const integer = new Intl.NumberFormat(locale);
        const audio = new Intl.NumberFormat(locale, { style: 'unit', unit: numbers[2] < 1_000_000 ? 'kilobyte' : 'megabyte',
            maximumFractionDigits: 1 }).format(numbers[2] / (numbers[2] < 1_000_000 ? 1_000 : 1_000_000));
        const values = [integer.format(numbers[0]), integer.format(numbers[1]), audio, integer.format(numbers[3])];
        this._usageValues.forEach((label, index) => { label.text = values[index]; });
    }

    _refreshAbout() {
        if (!this._aboutStatus)
            return;
        const { t } = this._locale;
        const status = this._updatePending ? 'updatePendingRestart' :
            this._availableVersion || this._storeUpdate ? 'newVersion' : '';
        const feedback = this._aboutFeedback;
        this._aboutStatus.text = feedback ? `${t(feedback.key)}${feedback.detail ? ` · ${feedback.detail}` : ''}` : (status ? `${t(status)}${this._availableVersion ? ` · v${this._availableVersion}` : ''}` : '');
        this._aboutStatus.visible = !!this._aboutStatus.text;
        this._aboutUpdate.reactive = !this._aboutChecking;
        this._aboutUpdate.can_focus = !this._aboutChecking;
    }

    _showTool(state) {
        this._radial?.close();
        this._setState(state);
        this._showCard();
    }

    _updateStatus() {
        const state = this._state;
        const { title, icon, hint } = states[state];
        this._orb.set_accessible_name(this._locale.t(hint));
        this._orbIcon.icon_name = icon;
        this._panel.setStatus(state === 'idle' ? 'panelReady' : title, icon,
            state === 'recording' ? 'stop' : state === 'success' ? 'showTranscript' :
                ['processing', 'selecting', 'error'].includes(state) ? 'showStatus' : 'chooseSource');
        this._orb.set_style_class_name(`mana-orb mana-${state}`);
        this._visual.setState(state === 'selecting' ? 'processing' :
            ['choose', 'speech', 'usage', 'about'].includes(state) ? 'idle' : state);
        this._updateOrbHighlight();
    }

    _setState(state, detail = null) {
        this._ensureCard();
        const { t } = this._locale;
        if (this._state === 'speech' && state !== 'speech')
            this._speech.suspend();
        this._state = state;
        this._detail = detail;
        this._updateStatus();
        this._statusIcon.icon_name = states[state].icon;
        this._title.text = t(states[state].title);
        this._card.set_style_class_name(`mana-card mana-${state}`);
        this._primary.visible = !['choose', 'selecting', 'processing', 'speech', 'usage', 'about'].includes(state);
        this._secondary.visible = ['selecting', 'recording', 'processing', 'success'].includes(state);
        this._sourceMenu.visible = state === 'choose';
        this._speech.actor.visible = state === 'speech';
        this._usageView.visible = state === 'usage';
        this._aboutView.visible = state === 'about';
        if (state === 'usage')
            this._refreshUsage();
        if (state === 'about')
            this._refreshAbout();
        this._secondary.label = t(state === 'success' ? 'newRecording' : 'cancel');
        this._wave.visible = state === 'recording';
        this._updateTranscript();
        this._refreshText();
        this._restartAnimation();
        this._place();
    }

    _updateTranscript() {
        const final = this._state === 'success';
        const text = final ? this._transcript :
            this._job?.live && ['recording', 'processing'].includes(this._state) ? this._draft : '';
        this._scroll.visible = !!text;
        if (!text) {
            this._resultLabel.text = '';
            return;
        }

        const rtl = Pango.find_base_dir(text, -1) === Pango.Direction.RTL;
        const direction = rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR;
        // Keep the document direction for every paragraph while preserving the original clipboard text.
        const mark = rtl ? '\u200f' : '\u200e';
        this._resultLabel.text = mark + text.replace(/(\r\n|[\n\r\u2028\u2029])/g, `$1${mark}`);
        this._resultLabel.set_text_direction(direction);
        this._resultLabel.clutter_text.set_text_direction(direction);
        this._resultLabel.clutter_text.line_alignment = rtl ? Pango.Alignment.RIGHT : Pango.Alignment.LEFT;
        if (final) {
            const adjustment = this._scroll.vadjustment;
            adjustment.value = adjustment.lower;
        }
        this._place();
    }

    _refreshText() {
        const { t } = this._locale;
        switch (this._state) {
        case 'usage':
            this._description.text = t('usageTip');
            break;
        case 'about':
            this._description.text = t('aboutDescription');
            break;
        case 'speech':
        case 'choose':
        case 'selecting':
            this._description.text = '';
            break;
        case 'recording': {
            const seconds = Math.max(0, Math.floor((GLib.get_monotonic_time() - this._job.startedAt) / 1e6));
            const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            const hint = this._job.previewFailed ? 'liveUnavailable' : this._draft ? 'liveDraft' :
                this._job.live ? 'manualRecording' : this._job.recording.activity.lastSpeechAt ? 'silenceStops' : 'waitingForVoice';
            this._description.text = `\u2066${clock}\u2069 · ${t(hint)}`;
            this._primary.label = t('stop');
            break;
        }
        case 'processing':
            this._description.text = t('waiting');
            break;
        case 'success':
            this._description.text = this._copied ? t('copied') : '';
            this._primary.label = t(this._copied ? 'copyAgain' : 'copy');
            break;
        case 'error':
            this._description.text = errorMessage(this._detail, t, 'failed');
            this._primary.label = t('retry');
            break;
        default:
            this._description.text = t('clickToRecord');
            this._primary.label = t('start');
        }
        this._description.visible = this._description.text !== '';
    }

    _addDragGesture() {
        const pan = new Clutter.PanGesture({ required_button: 1, begin_threshold: 7 });
        pan.connect('recognize', () => {
            this._radial?.close(false);
            this._drag = { originX: this._orbLayer.x, originY: this._orbLayer.y, x: this._orbLayer.x,
                y: this._orbLayer.y, monitor: this._orbMonitor };
            this._orb.set_cursor_type(Clutter.CursorType.GRABBING);
            this._updateOrbHighlight();
        });
        pan.connect('pan-update', () => {
            if (!this._drag)
                return;
            const delta = pan.get_accumulated_delta_abs();
            const { x: pointerX, y: pointerY } = pan.get_centroid_abs();
            const monitor = Main.layoutManager.monitors.find(item =>
                pointerX >= item.x && pointerX < item.x + item.width &&
                pointerY >= item.y && pointerY < item.y + item.height);
            this._drag.x = this._drag.originX + delta.get_x();
            this._drag.y = this._drag.originY + delta.get_y();
            this._drag.monitor = monitor?.index ?? this._drag.monitor;
            this._place();
        });
        pan.connect('end', () => this._endDrag(true));
        pan.connect('cancel', () => this._endDrag(false));
        this._orb.add_action(pan);
    }

    _endDrag(save) {
        if (!this._drag)
            return;
        const monitor = this._orbMonitor;
        this._drag = null;
        this._orb.set_cursor_type(Clutter.CursorType.GRAB);
        this._updateOrbHighlight();
        if (save) {
            const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
            const manager = global.backend.get_monitor_manager();
            const logicalMonitor = manager.get_logical_monitors().find(item => item.get_number() === monitor);
            const connector = logicalMonitor?.get_monitors()[0]?.get_connector() ?? '';
            const x = clamp((this._orbLayer.x - area.x) / Math.max(1, area.width - SIZE), 0, 1);
            const y = clamp((this._orbLayer.y - area.y) / Math.max(1, area.height - SIZE), 0, 1);
            this._settings.set_value('floating-position', new GLib.Variant('(sdd)', [connector, x, y]));
        }
        this._place();
    }

    _place() {
        if (!Main.layoutManager.primaryMonitor)
            return;
        const [connector, relativeX, relativeY] = this._settings.get_value('floating-position').deepUnpack();
        const savedMonitor = connector ? global.backend.get_monitor_manager().get_monitor_for_connector(connector) : -1;
        const preferred = this._drag?.monitor ?? savedMonitor;
        const anchoredToPanel = !this._orb.visible || !this._orbLayer.visible;
        const index = anchoredToPanel ? Main.layoutManager.primaryIndex :
            Main.layoutManager.monitors[preferred]?.index ?? Main.layoutManager.primaryIndex;
        const area = Main.layoutManager.getWorkAreaForMonitor(index);
        const position = this._settings.get_string('position');
        const custom = relativeX >= 0 && relativeY >= 0;
        const defaultX = position.endsWith('left') ? area.x + MARGIN : area.x + area.width - SIZE - MARGIN;
        const defaultY = position.startsWith('top') ? area.y + MARGIN : area.y + area.height - SIZE - MARGIN;
        const desiredX = this._drag?.x ?? (custom ? area.x + relativeX * (area.width - SIZE) : defaultX);
        const desiredY = this._drag?.y ?? (custom ? area.y + relativeY * (area.height - SIZE) : defaultY);
        const x = Math.round(clamp(desiredX, area.x, area.x + area.width - SIZE));
        const y = Math.round(clamp(desiredY, area.y, area.y + area.height - SIZE));
        this._orbMonitor = index;
        this._orbLayer.set_position(x, y);
        this._radial?.reposition(area, x + SIZE / 2, y + SIZE / 2);

        if (!this._card?.visible)
            return;
        const width = Math.min(350, Math.max(SIZE, area.width - MARGIN * 2));
        this._card.width = width;
        if (this._sourceMenu.visible) {
            const available = area.height - (anchoredToPanel ? 100 : 86);
            const sources = this._sourceMenu.child.get_preferred_height(width)[1];
            this._sourceMenu.height = Math.round(Math.min(sources, Math.max(40, available)));
        }
        const height = this._card.get_preferred_height(width)[1];
        if (anchoredToPanel) {
            const panel = this._panel.button;
            const [left] = panel.get_transformed_position();
            this._cardAbove = false;
            const cardX = left + panel.width / 2 - width / 2;
            this._card.set_position(clamp(cardX, area.x + MARGIN, area.x + area.width - width - MARGIN), area.y + 12);
            return;
        }
        const above = y - area.y;
        const below = area.y + area.height - y - SIZE;
        this._cardAbove = above >= height + 9 || above > below;
        const cardY = this._cardAbove ? y - height - 9 : y + SIZE + 9;
        const cardX = x + SIZE / 2 - width / 2;
        this._card.set_position(clamp(cardX, area.x + MARGIN, area.x + area.width - width - MARGIN),
            clamp(cardY, area.y, area.y + area.height - height));
    }

    _showCard() {
        if (this._card.visible && !this._cardClosing || !(this._orb.visible && this._orbLayer.visible) &&
            !this._settings.get_boolean('show-panel'))
            return;
        this._card.remove_all_transitions();
        this._cardClosing = false;
        this._card.show();
        this._place();
        this._card.opacity = 0;
        this._card.set_pivot_point(0.5, 0.5);
        this._card.set_scale(1, 1);
        this._card.translation_x = 0;
        this._card.translation_y = this._cardAbove ? 7 : -7;
        this._card.ease({ opacity: 255, translation_y: 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_CUBIC });
    }

    _closeCard(animate = false) {
        if (!this._card?.visible)
            return;
        if (this._state === 'speech')
            this._speech.suspend();
        this._card.remove_all_transitions();
        this._cardClosing = animate;
        if (!animate) {
            this._card.hide();
            return;
        }
        const card = this._card;
        const towardOrb = this._state === 'speech' && this._orb.visible && this._orbLayer.visible;
        const offsetX = towardOrb ? this._orbLayer.x + SIZE / 2 - card.x - card.width / 2 : 0;
        const offsetY = towardOrb ? this._orbLayer.y + SIZE / 2 - card.y - card.height / 2 :
            this._cardAbove ? 12 : -12;
        card.ease({ opacity: 0, translation_x: offsetX, translation_y: offsetY,
            scale_x: towardOrb ? 0.18 : 1, scale_y: towardOrb ? 0.18 : 1,
            duration: towardOrb ? 235 : 140, mode: Clutter.AnimationMode.EASE_IN_CUBIC, onComplete: () => {
                this._cardClosing = false;
                card.hide();
            } });
    }

    _openSettings() {
        this._radial?.close(false);
        this._closeCard();
        this.openPreferences();
    }

    _escape(event) {
        if (event.get_key_symbol() !== Clutter.KEY_Escape || !(this._card?.visible || this._radial?.opened))
            return Clutter.EVENT_PROPAGATE;
        this._radial?.close();
        this._closeCard(true);
        if (this._orb.visible)
            this._orb.grab_key_focus();
        else
            this._panel.button.grab_key_focus();
        return Clutter.EVENT_STOP;
    }

    _refreshVisibility() {
        const orb = this._settings.get_boolean('show-orb');
        const panel = this._settings.get_boolean('show-panel');
        this._orb.visible = orb;
        this._panel.setVisibility(orb, panel);
        if (!orb)
            this._radial?.close(false);
        if (!orb && !panel)
            this._closeCard();
        this._place();
    }

    _refreshUpdateBadge() {
        this._panel.setUpdate(this._availableVersion, this._updatePending, this._storeUpdate);
        this._refreshAbout();
    }

    _updateOrbHighlight() {
        const highlighted = this._orb.hover || this._drag !== null;
        this._visual.highlight(highlighted);
        this._badge.visible = this._state !== 'idle' || highlighted;
    }

    _stopAnimation() {
        if (this._animationTick) {
            GLib.source_remove(this._animationTick);
            this._animationTick = 0;
        }
    }

    _restartAnimation() {
        this._stopAnimation();
        if (this._state !== 'recording')
            return;
        let frame = 0;
        this._animationTick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 155, () => {
            if (this._card.mapped && St.Settings.get().enable_animations) {
                const level = clamp((this._job.recording.activity.level + 60) / 45, 0, 1);
                this._bars.forEach((bar, index) => bar.ease({
                    scale_y: 0.24 + (0.16 + 0.6 * level) * Math.abs(Math.sin(frame + index * 0.85)),
                    duration: 150, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
                }));
                frame += 0.66;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _onOrbClick(focus) {
        if (this._job) {
            this._activateOrb();
        } else if (this._radial?.opened) {
            this._radial?.close();
        } else if (this._state === 'choose' && this._card.visible) {
            this._closeCard(true);
        } else {
            this._closeCard(true);
            this._openRadial(focus);
        }
    }

    _openRadial(focus = false) {
        if (!Main.layoutManager.primaryMonitor)
            return;
        this._radial ??= new RadialMenu(this._inputModes(), this._locale.t, event => this._escape(event));
        const area = Main.layoutManager.getWorkAreaForMonitor(this._orbMonitor);
        if (!this._radial.open(area, this._orbLayer.x + SIZE / 2, this._orbLayer.y + SIZE / 2, focus))
            this._showModes();
    }

    _showModes() {
        if (!this._job) {
            this._radial?.close();
            this._setState('choose');
            this._showCard();
        }
    }

    _activateOrb() {
        if (this._state === 'recording') {
            this._showCard();
            this._stopRecording();
        } else if (this._job) {
            if (this._card.visible)
                this._closeCard();
            else
                this._showCard();
        } else {
            this._showModes();
        }
    }

    _start(live = false) {
        if (this._job)
            return;
        this._radial?.close(false);
        try {
            const configuration = this._serviceConfiguration();
            const recording = beginRecording();
            const startedAt = GLib.get_monotonic_time();
            const job = {
                configuration, recording, cancellable: new Gio.Cancellable(),
                startedAt, live, previewAt: startedAt + LIVE_INTERVAL, previewSpeechAt: 0,
                preview: null, previewFailed: false, stopping: false,
            };
            this._job = job;
            this._communicate(job);
            this._transcript = '';
            this._draft = '';
            this._copied = false;
            this._setState('recording');
            this._recordingTick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => this._recordingTicked(job));
        } catch (error) {
            this._setState('error', error);
        }
        this._showCard();
    }

    _recordingTicked(job) {
        const now = GLib.get_monotonic_time();
        const elapsed = now - job.startedAt;
        const { lastSpeechAt } = job.recording.activity;
        if (!job.live && !lastSpeechAt && elapsed >= INITIAL_SILENCE) {
            this._recordingTick = 0;
            this._cancel();
            this._setState('error', new LocalizedError('noVoice'));
            this._showCard();
            return GLib.SOURCE_REMOVE;
        }
        if (elapsed >= MAX_RECORDING || (!job.live && lastSpeechAt && now - lastSpeechAt >= END_SILENCE)) {
            this._recordingTick = 0;
            this._stopRecording();
            return GLib.SOURCE_REMOVE;
        }
        if (job.live && !job.preview && !job.previewFailed && now >= job.previewAt && lastSpeechAt > job.previewSpeechAt) {
            job.previewAt = now + LIVE_INTERVAL;
            job.previewSpeechAt = lastSpeechAt;
            this._preview(job);
        }
        this._refreshText();
        return GLib.SOURCE_CONTINUE;
    }

    async _preview(job) {
        const preview = new Gio.Cancellable();
        job.preview = preview;
        try {
            const text = await transcribeRecording(job.recording.path, job.configuration, preview);
            if (this._job === job && !job.stopping) {
                this._draft = text;
                this._updateTranscript();
                this._refreshText();
            }
        } catch (error) {
            if (!preview.is_cancelled() && !['noTranscript', 'shortRecording'].includes(error.message))
                job.previewFailed = true;
        } finally {
            job.preview = null;
        }
    }

    async _upload() {
        if (this._job)
            return;
        this._radial?.close(false);
        const job = { cancellable: new Gio.Cancellable() };
        this._job = job;
        try {
            const configuration = this._serviceConfiguration();
            this._draft = '';
            this._copied = false;
            this._setState('selecting');
            job.picker = pickAudioFile(this._locale.t);
            const uri = await job.picker.finished;
            job.picker = null;
            if (this._job !== job)
                return;
            if (!uri) {
                this._job = null;
                this._showModes();
                return;
            }
            this._setState('processing');
            this._showCard();
            const text = await transcribeFile(uri, configuration, job.cancellable);
            if (this._job === job)
                this._acceptResult(text);
        } catch (error) {
            if (this._job === job) {
                const detail = error instanceof LocalizedError ? error : new LocalizedError('fileReadFailed');
                this._setState('error', detail);
                this._showCard();
            }
        } finally {
            if (this._job === job)
                this._job = null;
        }
    }

    _stopTimer() {
        if (this._recordingTick) {
            GLib.source_remove(this._recordingTick);
            this._recordingTick = 0;
        }
    }

    _stopRecording() {
        const job = this._job;
        if (!job || job.stopping)
            return;
        this._stopTimer();
        job.stopping = true;
        job.preview?.cancel();
        job.recording.stop();
        this._setState('processing');
    }

    _cancel() {
        this._stopTimer();
        const job = this._job;
        if (!job)
            return;
        this._job = null;
        job.cancellable.cancel();
        job.preview?.cancel();
        job.picker?.cancel();
        job.recording?.cancel();
        this._closeCard();
        this._setState('idle');
    }

    async _communicate(job) {
        try {
            await job.recording.finished;
            if (this._job !== job)
                return;
            if (!job.stopping)
                throw new LocalizedError('audioSource');
            const transcript = await transcribeRecording(job.recording.path, job.configuration, job.cancellable);
            if (this._job === job)
                this._acceptResult(transcript);
        } catch (error) {
            if (this._job === job) {
                this._setState('error', error);
                this._showCard();
            }
        } finally {
            job.recording.clean();
            if (this._job === job) {
                this._job = null;
                this._stopTimer();
            }
        }
    }

    _acceptResult(text) {
        this._transcript = text;
        if (this._settings.get_boolean('auto-copy'))
            this._copy();
        this._setState('success');
        this._showCard();
    }

    _copy() {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._transcript);
        this._copied = true;
        this._refreshText();
    }
}
