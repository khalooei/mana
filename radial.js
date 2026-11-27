import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const WIDTH = 98;
const HEIGHT = 75;
const EDGE = 10;
const STEP = Math.PI / 36;

export function radialPositions(area, x, y, count) {
    const inward = Math.atan2(area.y + area.height / 2 - y, area.x + area.width / 2 - x);
    const fits = (left, top, positions) =>
        left >= area.x + EDGE && top >= area.y + EDGE &&
        left + WIDTH <= area.x + area.width - EDGE && top + HEIGHT <= area.y + area.height - EDGE &&
        positions.every(([a, b]) => Math.abs(a - left) >= WIDTH + 3 || Math.abs(b - top) >= HEIGHT + 3);

    const solve = (radius, step, rings) => {
        for (let turn = 0; turn < 72; turn++) {
            const middle = inward + STEP * (turn % 2 ? (turn + 1) / 2 : -turn / 2);
            const positions = [];
            for (let i = 0; i < count; i++) {
                const ring = Math.floor(i / rings);
                const size = Math.min(rings, count - ring * rings);
                const angle = middle + STEP * step * (i % rings - (size - 1) / 2);
                const distance = radius + ring * 132;
                const left = Math.round(x + distance * Math.cos(angle) - WIDTH / 2);
                const top = Math.round(y + distance * Math.sin(angle) - HEIGHT / 2);
                if (!fits(left, top, positions))
                    break;
                positions.push([left, top]);
            }
            if (positions.length === count)
                return positions;
        }
        return null;
    };

    for (let radius = 118; radius <= 208; radius += 18) {
        for (let step = 3; step <= 13; step++) {
            const positions = solve(radius, step, count);
            if (positions)
                return positions;
        }
    }
    for (let radius = 154; radius <= 226; radius += 18) {
        for (let step = 5; step <= 8; step++) {
            const positions = solve(radius, step, Math.ceil(count / 2));
            if (positions)
                return positions;
        }
    }
    return null;
}

export class RadialMenu {
    constructor(actions, t, escape) {
        this.opened = false;
        this._tiles = actions.map(({ icon, title, run }) => {
            const content = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'mana-radial-tile' });
            const symbol = new St.Bin({ style_class: 'mana-radial-circle', x_align: Clutter.ActorAlign.CENTER,
                child: new St.Icon({ icon_name: icon, icon_size: 22 }) });
            const caption = new St.Label({ text: t(title), style_class: 'mana-radial-caption',
                x_align: Clutter.ActorAlign.CENTER });
            content.add_child(symbol);
            content.add_child(caption);
            const tile = new St.Button({ child: content, width: WIDTH, height: HEIGHT,
                visible: false, can_focus: true, track_hover: true, accessible_name: t(title) });
            tile.connect('clicked', () => { if (this.opened) run(); });
            tile.connect('key-press-event', (_actor, event) => escape(event));
            Main.layoutManager.addTopChrome(tile);
            return tile;
        });
    }

    open(area, x, y, focus = false) {
        const positions = radialPositions(area, x, y, this._tiles.length);
        if (!positions)
            return false;
        this._anchor = [x - WIDTH / 2, y - HEIGHT / 2];
        this._layout = [area.x, area.y, area.width, area.height, x, y].join(':');
        this.opened = true;
        for (const [i, tile] of this._tiles.entries()) {
            const [a, b] = positions[i];
            tile.remove_all_transitions();
            tile.set_position(a, b);
            tile.set_translation(this._anchor[0] - a, this._anchor[1] - b, 0);
            tile.opacity = 0;
            tile.reactive = false;
            tile.show();
            tile.ease({ opacity: 255, translation_x: 0, translation_y: 0, duration: 235 + i * 18,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onComplete: () => { if (this.opened) tile.reactive = true; } });
        }
        if (focus)
            this._tiles[0].grab_key_focus();
        return true;
    }

    reposition(area, x, y) {
        if (!this.opened)
            return;
        const layout = [area.x, area.y, area.width, area.height, x, y].join(':');
        if (layout === this._layout)
            return;
        this._layout = layout;
        const positions = radialPositions(area, x, y, this._tiles.length);
        if (!positions) {
            this.close(false);
            return;
        }
        this._anchor = [x - WIDTH / 2, y - HEIGHT / 2];
        this._tiles.forEach((tile, i) => {
            tile.remove_all_transitions();
            tile.set_position(...positions[i]);
            tile.set_translation(0, 0, 0);
            tile.opacity = 255;
            tile.reactive = true;
        });
    }

    close(animate = true) {
        if (!this.opened)
            return;
        this.opened = false;
        for (const tile of this._tiles) {
            tile.remove_all_transitions();
            tile.reactive = false;
            if (!animate) {
                tile.hide();
                continue;
            }
            tile.ease({ opacity: 0, translation_x: this._anchor[0] - tile.x,
                translation_y: this._anchor[1] - tile.y, duration: 150, mode: Clutter.AnimationMode.EASE_IN_CUBIC,
                onComplete: () => tile.hide() });
        }
    }

    destroy() {
        this._tiles.forEach(tile => tile.destroy());
    }
}
