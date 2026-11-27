import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import { PRODUCT } from './brand.js';
import Mana from './mana.js';
import { checkForUpdates, releaseRepository } from './updates.js';

export default class GitHubExtension extends Mana {
    enable() {
        super.enable();
        this._updateTimer = 0;
        this._updateSession = {};
        this._updateSignal = this._settings.connect('changed::automatic-updates', () => this._scheduleUpdate(60));
        this._repositorySignal = this._settings.connect('changed::update-repository', () => this._scheduleUpdate(60));
        this._panelOpenSignal = this._panel.button.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this._syncInstalledVersion();
        });
        this._scheduleUpdate(60);
    }

    disable() {
        this._clearUpdateTimer();
        this._updateSession = null;
        this._settings.disconnect(this._updateSignal);
        this._settings.disconnect(this._repositorySignal);
        this._panel.button.menu.disconnect(this._panelOpenSignal);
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
        if (!repository)
            return;
        const session = this._updateSession;
        this._updateTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay, () => {
            this._updateTimer = 0;
            this._scheduleUpdate(24 * 60 * 60);
            const checkOnly = !this._settings.get_boolean('automatic-updates');
            let available = '';
            checkForUpdates(this.dir, repository, Config.PACKAGE_VERSION.split('.')[0], event => {
                if (event.phase === 'available')
                    available = event.version;
            }, checkOnly).then(status => {
                if (this._updateSession !== session)
                    return;
                if (status === 'updateAvailable') {
                    this._availableVersion = available;
                    this._updatePending = false;
                    this._refreshUpdateBadge();
                } else if (status === 'updateInstalled' || status === 'upToDate') {
                    this._syncInstalledVersion(status === 'upToDate');
                    if (status === 'updateInstalled')
                        Main.notify(PRODUCT, this._locale.t(status));
                }
            });
            return GLib.SOURCE_REMOVE;
        });
    }

    _syncInstalledVersion(clearAvailability = false) {
        try {
            const [, bytes] = this.dir.get_child('metadata.json').load_contents(null);
            const installed = JSON.parse(new TextDecoder().decode(bytes));
            if (installed.version > this.metadata.version) {
                this._availableVersion = installed['version-name'];
                this._updatePending = true;
            } else if (clearAvailability) {
                this._availableVersion = '';
                this._updatePending = false;
            }
            this._refreshUpdateBadge();
        } catch {
            // The installed metadata can be unavailable during an update.
        }
    }
}
