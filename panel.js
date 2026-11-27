import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { DEVELOPER, PRODUCT, WEBSITE } from './brand.js';

export class ManaPanel {
    constructor(uuid, settings, actions, t) {
        this.button = new PanelMenu.Button(0.5, PRODUCT);
        const box = new St.BoxLayout({ style_class: 'mana-panel-indicator' });
        this._symbol = new St.Icon({ style_class: 'system-status-icon' });
        this._badge = new St.Widget({ style_class: 'mana-panel-badge', visible: false,
            y_align: Clutter.ActorAlign.CENTER });
        box.add_child(this._symbol);
        box.add_child(this._badge);
        this.button.add_child(box);
        this._heading = new PopupMenu.PopupMenuItem(PRODUCT, { reactive: false });
        this._heading.label.add_style_class_name('mana-panel-heading');
        this._status = new PopupMenu.PopupMenuItem('', { reactive: false });
        this._status.label.add_style_class_name('mana-panel-status');
        this._update = new PopupMenu.PopupMenuItem('', { reactive: false });
        this._update.label.add_style_class_name('mana-panel-update');
        this.button.menu.addMenuItem(this._heading);
        this.button.menu.addMenuItem(this._status);
        this.button.menu.addMenuItem(this._update);
        this.button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._action = this._item(actions.activate);
        this._orb = new PopupMenu.PopupSwitchMenuItem('', settings.get_boolean('show-orb'));
        this._orb.connect('toggled', (_item, enabled) => settings.set_boolean('show-orb', enabled));
        this.button.menu.addMenuItem(this._orb);
        this._preferences = this._item(actions.preferences);
        this.button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._website = this._item(() => Gio.AppInfo.launch_default_for_uri(WEBSITE, null));
        this._developer = this._item(() => Gio.AppInfo.launch_default_for_uri(DEVELOPER, null));
        this._hide = this._item(() => settings.set_boolean('show-panel', false));
        this.localize(t);
        Main.panel.addToStatusArea(`mana-${uuid}`, this.button);
    }

    _item(action) {
        const item = new PopupMenu.PopupMenuItem('');
        item.connect('activate', action);
        this.button.menu.addMenuItem(item);
        return item;
    }

    localize(t) {
        this._t = t;
        this._orb.label.text = t('showOrb');
        this._preferences.label.text = t('preferences');
        this._website.label.text = t('officialWebsite');
        this._developer.label.text = t('developerWebsite');
        this._hide.label.text = t('hidePanel');
    }

    setStatus(title, icon, action) {
        this._status.label.text = this._t(title);
        this._symbol.icon_name = icon;
        this._action.label.text = this._t(action);
    }

    setVisibility(orb, panel) {
        this._orb.setToggleState(orb);
        if (!panel)
            this.button.menu.close();
        this.button.container.visible = panel;
    }

    setUpdate(version, pending, storeAvailable) {
        const available = !!version || pending || storeAvailable;
        this._badge.visible = available;
        this._update.actor.visible = available;
        const text = this._t(pending ? 'updatePendingRestart' : 'newVersion');
        this._update.label.text = version ? `${text} · v${version}` : text;
        this.button.set_accessible_name(available ? `${PRODUCT} · ${text}` : PRODUCT);
    }

    destroy() {
        this.button.destroy();
    }
}
