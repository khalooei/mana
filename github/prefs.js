import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import * as Config from 'resource:///org/gnome/Shell/Extensions/js/misc/config.js';
import MoAssistantPreferences from './preferences.js';
import { checkForUpdates, releaseRepository, validRepository } from './updates.js';

export default class GitHubPreferences extends MoAssistantPreferences {
    addChannelPreferences({ window, settings, pages, widgets, leftToRight, about, translated, translations, translate, toast }) {
        const updatesPage = translated(new Adw.PreferencesPage({ icon_name: 'software-update-available-symbolic' }), { title: 'updates' });
        const updates = translated(new Adw.PreferencesGroup(), { description: 'repoHint' });
        const repository = translated(new Adw.EntryRow({
            text: releaseRepository(settings, this.metadata), show_apply_button: true,
        }), { title: 'repository' });
        const automatic = translated(new Adw.SwitchRow(), { title: 'automaticUpdates', subtitle: 'updateTip' });
        settings.bind('automatic-updates', automatic, 'active', Gio.SettingsBindFlags.DEFAULT);
        const check = new Gtk.Button({ css_classes: ['suggested-action', 'pill'], halign: Gtk.Align.START });
        const checkFromService = new Gtk.Button({ css_classes: ['pill'], halign: Gtk.Align.START, valign: Gtk.Align.CENTER });
        const updateRow = translated(new Adw.ActionRow(), { title: 'updates' });
        updateRow.add_suffix(checkFromService);
        about.add(updateRow);
        const progressRow = new Adw.PreferencesRow({ visible: false, activatable: false });
        const progressOnService = new Gtk.ProgressBar({ show_text: true, hexpand: true,
            margin_top: 10, margin_bottom: 12, margin_start: 12, margin_end: 12 });
        progressRow.set_child(progressOnService);
        about.add(progressRow);
        const progressOnUpdates = new Gtk.ProgressBar({ show_text: true, hexpand: true,
            margin_top: 8, visible: false });
        const progressBars = [progressOnService, progressOnUpdates];
        let progress = null;
        let closed = false;
        window.connect('close-request', () => {
            closed = true;
            return false;
        });
        const refreshProgress = () => {
            progressRow.visible = progress !== null;
            progressOnUpdates.visible = progress !== null;
            if (!progress)
                return;
            const { phase, received = 0, total = 0 } = progress;
            const fraction = total ? Math.min(1, received / total) : phase === 'checking' ? 0 : 1;
            const label = phase === 'downloading'
                ? `${translate('downloadingUpdate')} · ${Math.round(fraction * 100)}%`
                : translate({ checking: 'checking', verifying: 'verifyingUpdate', installing: 'installingUpdate',
                    installed: 'updateComplete' }[phase]);
            for (const bar of progressBars) {
                bar.fraction = fraction;
                bar.text = label;
            }
        };
        translations.push(refreshProgress);

        const updateButtons = [check, checkFromService];
        let checking = false;
        const refreshUpdateButtons = () => {
            for (const button of updateButtons) {
                button.label = translate(checking ? 'checking' : 'checkUpdates');
                button.sensitive = !checking;
            }
        };
        translations.push(refreshUpdateButtons);
        updates.add(repository);
        updates.add(automatic);
        updatesPage.add(updates);
        const checkGroup = new Adw.PreferencesGroup();
        checkGroup.add(check);
        checkGroup.add(progressOnUpdates);
        updatesPage.add(checkGroup);

        pages.push(updatesPage);
        widgets.push(updatesPage, updates, checkGroup);
        leftToRight.push(repository);

        const saveRepository = () => {
            const name = repository.text.trim();
            if (name && !validRepository(name)) {
                toast(translate('badRepository'));
                return false;
            }
            settings.set_string('update-repository', name);
            repository.text = releaseRepository(settings, this.metadata);
            return true;
        };
        repository.connect('apply', saveRepository);
        const runUpdate = async () => {
            if (!saveRepository())
                return;
            checking = true;
            progress = { phase: 'checking' };
            refreshProgress();
            refreshUpdateButtons();
            repository.sensitive = false;
            try {
                const status = await checkForUpdates(this.dir, repository.text, Config.PACKAGE_VERSION.split('.')[0], event => {
                    if (!closed) {
                        progress = event;
                        refreshProgress();
                    }
                });
                if (!closed) {
                    progress = status === 'updateInstalled' ? { phase: 'installed' } : null;
                    refreshProgress();
                    toast(translate(status));
                }
            } finally {
                checking = false;
                if (!closed) {
                    refreshUpdateButtons();
                    repository.sensitive = true;
                }
            }
        };
        for (const button of updateButtons)
            button.connect('clicked', runUpdate);
    }
}
