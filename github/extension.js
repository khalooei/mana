import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import MoAssistant from './moassistant.js';
import { checkForUpdates, releaseRepository } from './updates.js';

export default class GitHubExtension extends MoAssistant {
    enable() {
        super.enable();
        this._updateTimer = 0;
        this._updateSession = {};
        this._updateSignal = this._settings.connect('changed::automatic-updates', () => this._scheduleUpdate(60));
        this._repositorySignal = this._settings.connect('changed::update-repository', () => this._scheduleUpdate(60));
        this._scheduleUpdate(60);
    }

    disable() {
        this._clearUpdateTimer();
        this._updateSession = null;
        this._settings.disconnect(this._updateSignal);
        this._settings.disconnect(this._repositorySignal);
        super.disable();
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
}
