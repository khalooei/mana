import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

export const ORB_CANVAS = 112;
const TAU = Math.PI * 2;
const WHITE = [0.94, 0.99, 1];
const palettes = {
    idle: { colors: [[0.81, 0.27, 1], [0.12, 0.79, 1], [0.28, 0.45, 1]], speed: 1.45, energy: 0.4 },
    recording: { colors: [[1, 0.29, 0.58], [0.22, 0.89, 1], [0.86, 0.19, 1]], speed: 3.0, energy: 1 },
    processing: { colors: [[0.53, 0.36, 1], [0.18, 0.96, 1], [0.26, 0.49, 1]], speed: 4.0, energy: 0.87 },
    success: { colors: [[0.25, 0.82, 0.64], [0.23, 0.92, 1], [0.31, 0.47, 1]], speed: 1.55, energy: 0.49 },
    error: { colors: [[1, 0.45, 0.37], [0.97, 0.72, 0.41], [0.65, 0.3, 0.97]], speed: 1.4, energy: 0.44 },
};

function gradient(pattern, stops) {
    for (const [offset, color, alpha] of stops)
        pattern.addColorStopRGBA(offset, ...color, alpha);
    return pattern;
}

function glow(cr, x, y, size, stops) {
    cr.setSource(gradient(new Cairo.RadialGradient(x, y, 0, x, y, size), stops));
    cr.arc(x, y, size, 0, TAU);
    cr.fill();
}

function ribbon(cr, angle, shape, color, energy, reach) {
    cr.save();
    cr.rotate(angle);
    cr.scale(reach, 1);
    cr.moveTo(-27, shape + 4);
    cr.curveTo(-19, -22, 8, -31, 25, -16);
    cr.curveTo(38, 1, 7, 15 + shape, -5, 8);
    cr.curveTo(-13, 4, -18, shape - 1, -27, shape + 4);
    cr.closePath();
    cr.setSource(gradient(new Cairo.LinearGradient(-21, 14, 24, -21), [
        [0, color, 0.08], [0.36, color, 0.43 + energy * 0.15],
        [0.63, color, 0.78], [1, color, 0.20],
    ]));
    cr.fill();
    cr.restore();
}

export class OrbVisual {
    constructor() {
        this.actor = new St.DrawingArea({ width: ORB_CANVAS, height: ORB_CANVAS });
        this._palette = palettes.idle;
        this._phase = 0.9;
        this._lastFrame = 0;
        this._highlight = false;
        this._active = false;
        this._settings = St.Settings.get();
        this._timeline = new Clutter.Timeline({ actor: this.actor, duration: 2000, repeat_count: -1 });
        const frame = this._timeline.connect('new-frame', () => this._animate());
        this.actor.connect('repaint', () => this._paint());
        const mapped = this.actor.connect('notify::mapped', () => this._syncClock());
        const animation = this._settings.connect('notify::enable-animations', () => this._syncClock());
        this.actor.connect('destroy', () => {
            this.actor.disconnect(mapped);
            this._settings.disconnect(animation);
            this._timeline.disconnect(frame);
            this._timeline.stop();
        });
    }

    setState(state) {
        this._palette = palettes[state];
        this._active = state === 'recording' || state === 'processing';
        this._syncClock();
        this.actor.queue_repaint();
    }

    highlight(value) {
        if (this._highlight === value)
            return;
        this._highlight = value;
        this.actor.queue_repaint();
    }

    destroy() {
        this.actor.destroy();
    }

    _syncClock() {
        const animate = this._active && this.actor.mapped && this._settings.enable_animations;
        if (animate && !this._timeline.is_playing()) {
            this._lastFrame = GLib.get_monotonic_time();
            this._timeline.start();
        } else if (!animate && this._timeline.is_playing()) {
            this._timeline.stop();
        }
    }

    _animate() {
        const now = GLib.get_monotonic_time();
        const elapsed = now - this._lastFrame;
        if (elapsed < 33_000)
            return;
        this._lastFrame = now;
        this._phase = (this._phase + Math.min(elapsed / 1e6, 0.065) * this._palette.speed) % (TAU * 20);
        this.actor.queue_repaint();
    }

    _paint() {
        const cr = this.actor.get_context();
        const [width, height] = this.actor.get_surface_size();
        const { colors: [violet, cyan, blue], energy } = this._palette;
        const moving = this._settings.enable_animations;
        const phase = this._phase;
        const breath = moving ? Math.sin(phase * 1.8) : 0;
        const radius = 30 + breath * (0.9 + 1.6 * energy) + Number(this._highlight) * 2;
        const sway = moving ? 1.3 + 2.4 * energy : 0;
        cr.translate(width / 2, height / 2);
        cr.scale(width / ORB_CANVAS, height / ORB_CANVAS);
        cr.translate(Math.sin(phase * 1.25) * sway, Math.cos(phase * 1.45) * sway * 0.68);

        glow(cr, -3, -2, 54, [
            [0, violet, 0.24], [0.54, violet, 0.45 + energy * 0.17 + breath * 0.04],
            [0.73, violet, 0.17 + energy * 0.10], [1, violet, 0],
        ]);
        glow(cr, 6, 4, 48, [
            [0, cyan, 0.36], [0.56, cyan, 0.25 + energy * 0.10],
            [0.77, cyan, 0.11 + energy * 0.06], [1, cyan, 0],
        ]);

        cr.save();
        cr.arc(0, 0, radius, 0, TAU);
        cr.clip();
        cr.setSource(gradient(new Cairo.RadialGradient(-9, -14, 1, 0, 2, 38), [
            [0, [0.15, 0.15, 0.34], 1], [0.53, [0.072, 0.074, 0.21], 1],
            [0.83, [0.021, 0.026, 0.11], 1], [1, [0.09, 0.12, 0.29], 1],
        ]));
        cr.paint();
        cr.setOperator(Cairo.Operator.ADD);
        ribbon(cr, -0.65 + phase * 0.32, 5 * Math.sin(phase + 0.5), violet, energy, 1.02);
        ribbon(cr, 1.52 + phase * 0.32 + 0.38 * Math.cos(phase * 1.25), 3 * Math.sin(phase * 1.6), cyan, energy, 0.87);
        ribbon(cr, 3.34 + phase * 0.32 + 0.26 * Math.sin(phase * 1.75), 6 * Math.cos(phase * 1.1), blue, energy, 1.07);
        glow(cr, Math.sin(phase * 1.5) * 4, Math.cos(phase * 1.7) * 3, 18 + breath * 2, [
            [0, WHITE, 0.87], [0.18, WHITE, 0.66], [0.37, cyan, 0.39], [1, cyan, 0],
        ]);
        cr.setOperator(Cairo.Operator.OVER);
        glow(cr, -12, -20, 25, [[0, WHITE, 0.18], [0.62, violet, 0.06], [1, violet, 0]]);
        cr.restore();

        cr.setLineWidth(1.2);
        cr.arc(0, 0, radius - 0.5, 0, TAU);
        cr.setSource(gradient(new Cairo.LinearGradient(-17, -30, 18, 30), [
            [0, WHITE, 0.83], [0.23, violet, 0.76], [0.54, blue, 0.44],
            [0.81, cyan, 0.68], [1, WHITE, 0.50],
        ]));
        cr.stroke();
        if (energy >= 0.85) {
            const orbit = radius + 5 + breath * 1.8;
            cr.setLineWidth(1.2);
            cr.setLineCap(Cairo.LineCap.ROUND);
            cr.arc(0, 0, orbit, phase * 1.15, phase * 1.15 + 1.08);
            cr.setSourceRGBA(...cyan, 0.79);
            cr.stroke();
            cr.arc(0, 0, orbit + 2, phase * 1.15 + 2.6, phase * 1.15 + 3.4);
            cr.setSourceRGBA(...violet, 0.64);
            cr.stroke();
        }
        cr.$dispose();
    }
}
