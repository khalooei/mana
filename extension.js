import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Pango from 'gi://Pango';
import St from 'gi://St';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import { errorMessage, localization, LocalizedError } from './i18n.js';
import { ORB_CANVAS, OrbVisual } from './orb.js';
import { beginRecording, readConfiguration, transcribe } from './speech.js';
import { checkForUpdates, releaseRepository } from './updates.js';

const SIZE = 74;
const MARGIN = 20;
const MAX_RECORDING_SECONDS = 90;

const clamp = (value, lower, upper) => Math.min(Math.max(value, lower), Math.max(lower, upper));

const states = {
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
        style_class: 'moassistant-icon-button', accessible_name: name,
        can_focus: true, track_hover: true,
    });
}

export default class MoAssistant extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._state = 'idle';
        this._transcript = '';
        this._detail = null;
        this._copied = false;
        this._animationTick = 0;
        this._recordingTick = 0;
        this._job = null;
        this._updateTimer = 0;
        this._updateSession = {};

        this._drag = null;
        const orbLayout = new St.Widget({ layout_manager: new Clutter.FixedLayout() });
        this._visual = new OrbVisual();
        const inset = (SIZE - ORB_CANVAS) / 2;
        this._visual.actor.set_position(inset, inset);
        orbLayout.add_child(this._visual.actor);
        this._orbIcon = new St.Icon({ icon_size: 12, style_class: 'moassistant-orb-icon' });
        this._badge = new St.Bin({ child: this._orbIcon, style_class: 'moassistant-orb-badge',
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
                this._activateOrb();
        });
        this._orb.connect('notify::hover', () => this._updateOrbHighlight());
        this._addDragGesture();
        this._orb.connect('key-press-event', (_actor, event) => this._escape(event));

        this._loadInterface();
        Main.layoutManager.addTopChrome(this._orb, { trackFullscreen: true });
        this._orb.connect('notify::visible', () => {
            if (!this._orb.visible)
                this._closeCard();
        });
        this._monitorSignal = Main.layoutManager.connect('monitors-changed', () => this._place());
        this._workAreaSignal = global.display.connect('workareas-changed', () => this._place());
        this._positionSignal = this._settings.connect('changed::position', () => this._place());
        this._floatingSignal = this._settings.connect('changed::floating-position', () => this._place());
        this._languageSignal = this._settings.connect('changed::interface-language', () => this._loadInterface());
        this._updateSignal = this._settings.connect('changed::automatic-updates', () => this._scheduleUpdate(60));
        this._repositorySignal = this._settings.connect('changed::update-repository', () => this._scheduleUpdate(60));
        this._scheduleUpdate(60);
    }

    disable() {
        this._cancel();
        this._stopAnimation();
        this._clearUpdateTimer();
        this._updateSession = null;
        this._settings.disconnect(this._positionSignal);
        this._settings.disconnect(this._floatingSignal);
        this._settings.disconnect(this._languageSignal);
        this._settings.disconnect(this._updateSignal);
        this._settings.disconnect(this._repositorySignal);
        Main.layoutManager.disconnect(this._monitorSignal);
        global.display.disconnect(this._workAreaSignal);
        this._drag = null;
        this._card.destroy();
        this._visual.destroy();
        this._orb.destroy();
        this._card = this._orb = this._settings = null;
    }

    _clearUpdateTimer() {
        if (this._updateTimer) {
            GLib.source_remove(this._updateTimer);
            this._updateTimer = 0;
        }
    }

    _scheduleUpdate(delay) {
        this._clearUpdateTimer();
        const repository = releaseRepository(this._settings, this.metadata);
        if (!repository || !this._settings.get_boolean('automatic-updates'))
            return;
        const session = this._updateSession;
        this._updateTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay, () => {
            this._updateTimer = 0;
            this._scheduleUpdate(24 * 60 * 60);
            checkForUpdates(this.dir, repository, Config.PACKAGE_VERSION.split('.')[0]).then(status => {
                if (this._updateSession === session && status === 'updateInstalled')
                    Main.notify('MoAssistant', this._locale.t(status));
            });
            return GLib.SOURCE_REMOVE;
        });
    }

    _loadInterface() {
        const wasOpen = this._card?.visible;
        this._card?.destroy();
        this._locale = localization(this._settings.get_string('interface-language'));
        this._buildCard();
        Main.layoutManager.addTopChrome(this._card);
        this._card.connect('notify::height', () => this._place());
        this._setState(this._state, this._detail);
        if (wasOpen)
            this._showCard();
    }

    _buildCard() {
        const { rtl, t } = this._locale;
        const leading = rtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
        const add = (box, children) => {
            for (const child of rtl ? children.toReversed() : children)
                box.add_child(child);
        };
        this._card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL, style_class: 'moassistant-card', reactive: true,
            visible: false, width: 350,
        });
        this._card.set_text_direction(rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR);
        this._card.connect('key-press-event', (_actor, event) => this._escape(event));

        const header = new St.BoxLayout({ style_class: 'moassistant-header' });
        const brand = label('MoAssistant', 'moassistant-brand');
        brand.x_expand = true;
        brand.x_align = leading;
        brand.y_align = Clutter.ActorAlign.CENTER;
        const settings = iconButton('emblem-system-symbolic', t('preferences'));
        settings.connect('clicked', () => this._openSettings());
        const close = iconButton('window-close-symbolic', t('close'));
        close.connect('clicked', () => this._closeCard());
        add(header, [brand, settings, close]);
        this._card.add_child(header);

        const status = new St.BoxLayout({ style_class: 'moassistant-status', x_align: leading });
        this._statusIcon = new St.Icon({ icon_size: 15 });
        this._title = label('', 'moassistant-title');
        this._title.y_align = Clutter.ActorAlign.CENTER;
        add(status, [this._statusIcon, this._title]);
        this._card.add_child(status);

        this._description = label('', 'moassistant-description');
        this._description.clutter_text.line_wrap = true;
        this._description.x_align = leading;
        this._description.clutter_text.set_text_direction(rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR);
        this._description.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this._description.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._card.add_child(this._description);

        this._wave = new St.BoxLayout({
            style_class: 'moassistant-wave', x_align: Clutter.ActorAlign.CENTER, height: 24,
        });
        this._bars = [10, 16, 23, 16, 10].map(height => {
            const bar = new St.Widget({
                style_class: 'moassistant-wave-bar', width: 4, height,
                y_align: Clutter.ActorAlign.CENTER,
                pivot_point: new Graphene.Point({ x: 0.5, y: 0.5 }),
            });
            this._wave.add_child(bar);
            return bar;
        });
        this._card.add_child(this._wave);

        this._scroll = new St.ScrollView({
            style_class: 'moassistant-scroll', hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true, visible: false,
        });
        const result = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });
        this._resultLabel = label('', 'moassistant-result');
        this._resultLabel.clutter_text.line_wrap = true;
        this._resultLabel.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this._resultLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        result.add_child(this._resultLabel);
        this._scroll.set_child(result);
        this._card.add_child(this._scroll);

        const actions = new St.BoxLayout({ style_class: 'moassistant-actions', x_align: leading });
        this._primary = new St.Button({
            style_class: 'moassistant-action moassistant-primary', can_focus: true, track_hover: true,
        });
        this._primary.connect('clicked', () => {
            if (this._state === 'success')
                this._copy();
            else if (this._state === 'recording')
                this._stopRecording();
            else
                this._start();
        });
        this._secondary = new St.Button({
            style_class: 'moassistant-action moassistant-secondary', can_focus: true, track_hover: true,
        });
        this._secondary.connect('clicked', () => {
            if (this._job)
                this._cancel();
            else
                this._start();
        });
        add(actions, [this._primary, this._secondary]);
        this._card.add_child(actions);
    }

    _setState(state, detail = null) {
        const { t } = this._locale;
        this._state = state;
        this._detail = detail;
        const { title, icon, hint } = states[state];
        this._orb.set_accessible_name(t(hint));
        this._orbIcon.icon_name = icon;
        this._statusIcon.icon_name = icon;
        this._title.text = t(title);
        this._orb.set_style_class_name(`moassistant-orb moassistant-${state}`);
        this._card.set_style_class_name(`moassistant-card moassistant-${state}`);
        this._primary.visible = state !== 'processing';
        this._secondary.visible = ['recording', 'processing', 'success'].includes(state);
        this._secondary.label = t(state === 'success' ? 'newRecording' : 'cancel');
        this._wave.visible = state === 'recording';
        this._scroll.visible = state === 'success';
        this._resultLabel.text = state === 'success' ? this._transcript : '';
        if (state === 'success') {
            const rtl = Pango.find_base_dir(this._transcript, -1) === Pango.Direction.RTL;
            const direction = rtl ? Clutter.TextDirection.RTL : Clutter.TextDirection.LTR;
            this._resultLabel.x_align = rtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
            this._resultLabel.set_text_direction(direction);
            this._resultLabel.clutter_text.set_text_direction(direction);
            this._resultLabel.clutter_text.line_alignment = rtl ? Pango.Alignment.RIGHT : Pango.Alignment.LEFT;
            const adjustment = this._scroll.vadjustment;
            adjustment.value = adjustment.lower;
        }
        this._visual.setState(state);
        this._updateOrbHighlight();
        this._refreshText();
        this._restartAnimation();
        this._place();
    }

    _refreshText() {
        const { t } = this._locale;
        switch (this._state) {
        case 'recording': {
            const seconds = Math.max(0, Math.floor((GLib.get_monotonic_time() - this._job.startedAt) / 1e6));
            const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            this._description.text = `\u2066${clock}\u2069 · ${t('recordingHint')}`;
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
            this._drag = { originX: this._orb.x, originY: this._orb.y, x: this._orb.x,
                y: this._orb.y, monitor: this._orbMonitor };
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
            const x = clamp((this._orb.x - area.x) / Math.max(1, area.width - SIZE), 0, 1);
            const y = clamp((this._orb.y - area.y) / Math.max(1, area.height - SIZE), 0, 1);
            this._settings.set_value('floating-position', new GLib.Variant('(sdd)', [connector, x, y]));
        }
        this._place();
    }

    _place() {
        if (!this._card || !Main.layoutManager.primaryMonitor)
            return;
        const [connector, relativeX, relativeY] = this._settings.get_value('floating-position').deepUnpack();
        const savedMonitor = connector ? global.backend.get_monitor_manager().get_monitor_for_connector(connector) : -1;
        const preferred = this._drag?.monitor ?? savedMonitor;
        const index = Main.layoutManager.monitors[preferred]?.index ?? Main.layoutManager.primaryIndex;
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
        this._orb.set_position(x, y);

        const width = Math.min(350, Math.max(SIZE, area.width - MARGIN * 2));
        this._card.width = width;
        const height = this._card.get_preferred_height(width)[1];
        const above = y - area.y;
        const below = area.y + area.height - y - SIZE;
        this._cardAbove = above >= height + 9 || above > below;
        const cardY = this._cardAbove ? y - height - 9 : y + SIZE + 9;
        const cardX = x + SIZE / 2 - width / 2;
        this._card.set_position(clamp(cardX, area.x + MARGIN, area.x + area.width - width - MARGIN),
            clamp(cardY, area.y, area.y + area.height - height));
    }

    _showCard() {
        if (this._card.visible || !this._orb.visible)
            return;
        this._card.show();
        this._place();
        this._card.opacity = 0;
        this._card.translation_y = this._cardAbove ? 7 : -7;
        this._card.ease({ opacity: 255, translation_y: 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_CUBIC });
    }

    _closeCard() {
        this._card.remove_all_transitions();
        this._card.hide();
    }

    _openSettings() {
        this._closeCard();
        this.openPreferences();
    }

    _escape(event) {
        if (event.get_key_symbol() !== Clutter.KEY_Escape || !this._card.visible)
            return Clutter.EVENT_PROPAGATE;
        this._closeCard();
        this._orb.grab_key_focus();
        return Clutter.EVENT_STOP;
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
                this._bars.forEach((bar, index) => bar.ease({
                    scale_y: 0.42 + 0.58 * Math.abs(Math.sin(frame + index * 0.85)),
                    duration: 150, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
                }));
                frame += 0.66;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _activateOrb() {
        if (this._state === 'recording') {
            this._showCard();
            this._stopRecording();
        } else if (this._state === 'processing' || this._state === 'success' || this._state === 'error') {
            if (this._card.visible)
                this._closeCard();
            else
                this._showCard();
        } else {
            this._start();
        }
    }

    _start() {
        if (this._job)
            return;
        try {
            const configuration = readConfiguration(this._settings);
            const recording = beginRecording();
            const job = {
                configuration, recording, cancellable: new Gio.Cancellable(),
                startedAt: GLib.get_monotonic_time(), stopping: false, killTimer: 0,
            };
            this._job = job;
            this._communicate(job);
            this._transcript = '';
            this._copied = false;
            this._setState('recording');
            this._recordingTick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                if (GLib.get_monotonic_time() - job.startedAt >= MAX_RECORDING_SECONDS * 1e6) {
                    this._recordingTick = 0;
                    this._stopRecording();
                    return GLib.SOURCE_REMOVE;
                }
                this._refreshText();
                return GLib.SOURCE_CONTINUE;
            });
        } catch (error) {
            this._setState('error', error);
        }
        this._showCard();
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
        job.recording.process.send_signal(2);
        job.killTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
            job.killTimer = 0;
            job.recording.process.force_exit();
            return GLib.SOURCE_REMOVE;
        });
        this._setState('processing');
    }

    _cancel() {
        this._stopTimer();
        const job = this._job;
        if (!job)
            return;
        this._job = null;
        job.cancellable.cancel();
        job.recording.process.force_exit();
        this._closeCard();
        this._setState('idle');
    }

    async _communicate(job) {
        try {
            await job.recording.finished;
            if (job.killTimer) {
                GLib.source_remove(job.killTimer);
                job.killTimer = 0;
            }
            if (this._job !== job)
                return;
            if (!job.stopping)
                throw new LocalizedError('audioSource');
            const transcript = await transcribe(job.recording.path, job.configuration, job.cancellable);
            if (this._job !== job)
                return;
            this._transcript = transcript;
            if (this._settings.get_boolean('auto-copy'))
                this._copy();
            this._setState('success');
            this._showCard();
        } catch (error) {
            if (this._job === job) {
                this._setState('error', error);
                this._showCard();
            }
        } finally {
            if (job.killTimer)
                GLib.source_remove(job.killTimer);
            job.recording.clean();
            if (this._job === job) {
                this._job = null;
                this._stopTimer();
            }
        }
    }

    _copy() {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._transcript);
        this._copied = true;
        this._refreshText();
    }
}
