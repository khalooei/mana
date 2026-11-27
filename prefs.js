import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import * as Config from 'resource:///org/gnome/Shell/Extensions/js/misc/config.js';
import { errorMessage, interfaceLanguages, localization, LocalizedError } from './i18n.js';
import { bindLegacyKey, lookupKey, saveKey, validateConfiguration } from './speech.js';
import { checkForUpdates, releaseRepository, validRepository } from './updates.js';

const positions = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
const positionLabels = ['bottomRight', 'bottomLeft', 'topRight', 'topLeft'];
const languageNames = ['English', 'فارسی', 'العربية', '简体中文'];

export default class MoAssistantPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const legacyOrigin = bindLegacyKey(settings);
        let locale = localization(settings.get_string('interface-language'));
        let localizing = false;
        const translations = [];
        const translated = (widget, properties) => {
            translations.push(() => {
                for (const [property, key] of Object.entries(properties))
                    widget[property] = locale.t(key);
            });
            return widget;
        };
        const toast = title => window.add_toast(new Adw.Toast({ title, use_markup: false }));
        window.set_title('MoAssistant');
        window.set_default_size(650, 670);
        window.set_search_enabled(false);

        const servicePage = translated(new Adw.PreferencesPage({ icon_name: 'audio-input-microphone-symbolic' }), { title: 'speechToText' });
        const overview = new Adw.PreferencesGroup();
        overview.add(translated(new Adw.StatusPage({
            icon_name: 'audio-input-microphone-symbolic', title: 'MoAssistant', css_classes: ['compact'],
        }), { description: 'tagline' }));
        servicePage.add(overview);

        const service = translated(new Adw.PreferencesGroup(), { title: 'provider', description: 'providerTip' });
        const endpoint = translated(new Adw.EntryRow({ text: settings.get_string('endpoint') }), { title: 'endpoint' });
        const model = translated(new Adw.EntryRow({ text: settings.get_string('model') }), { title: 'model' });
        const language = translated(new Adw.EntryRow({ text: settings.get_string('language') }), { title: 'speechLanguage' });
        const key = translated(new Adw.PasswordEntryRow({ sensitive: false }), { title: 'secret' });
        for (const row of [endpoint, model, language, key])
            service.add(row);
        servicePage.add(service);

        const save = translated(new Gtk.Button({
            css_classes: ['suggested-action', 'pill'], halign: Gtk.Align.START, sensitive: false,
        }), { label: 'save' });
        const saveGroup = new Adw.PreferencesGroup();
        saveGroup.add(save);
        servicePage.add(saveGroup);

        const desktopPage = translated(new Adw.PreferencesPage({ icon_name: 'preferences-desktop-symbolic' }), { title: 'desktop' });
        const desktop = new Adw.PreferencesGroup();
        const position = translated(new Adw.ComboRow(), { title: 'orbPosition', subtitle: 'orbPositionTip' });
        position.connect('notify::selected', () => {
            if (!localizing && positions[position.selected]) {
                settings.set_string('position', positions[position.selected]);
                settings.reset('floating-position');
            }
        });
        const autoCopy = translated(new Adw.SwitchRow(), { title: 'autoCopy', subtitle: 'autoCopyTip' });
        settings.bind('auto-copy', autoCopy, 'active', Gio.SettingsBindFlags.DEFAULT);
        const interfaceLanguage = translated(new Adw.ComboRow(), { title: 'interfaceLanguage' });
        desktop.add(interfaceLanguage);
        desktop.add(position);
        desktop.add(autoCopy);
        desktopPage.add(desktop);
        const resetGroup = new Adw.PreferencesGroup();
        const reset = translated(new Gtk.Button({ halign: Gtk.Align.START, css_classes: ['pill'] }),
            { label: 'resetOrbPosition' });
        reset.connect('clicked', () => settings.reset('floating-position'));
        resetGroup.add(reset);
        desktopPage.add(resetGroup);
        const about = translated(new Adw.PreferencesGroup(), { title: 'about' });
        about.add(translated(new Adw.ActionRow({ subtitle: `MoAssistant ${this.metadata['version-name']}` }), { title: 'author' }));
        servicePage.add(about);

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
        const updateButtons = [check, checkFromService];
        let checking = false;
        const refreshUpdateButtons = () => {
            for (const button of updateButtons) {
                button.label = locale.t(checking ? 'checking' : 'checkUpdates');
                button.sensitive = !checking;
            }
        };
        translations.push(refreshUpdateButtons);
        updates.add(repository);
        updates.add(automatic);
        updatesPage.add(updates);
        const checkGroup = new Adw.PreferencesGroup();
        checkGroup.add(check);
        updatesPage.add(checkGroup);

        for (const page of [servicePage, desktopPage, updatesPage])
            window.add(page);
        const localize = () => {
            localizing = true;
            locale = localization(settings.get_string('interface-language'));
            const direction = locale.rtl ? Gtk.TextDirection.RTL : Gtk.TextDirection.LTR;
            for (const widget of [window, servicePage, overview, service, saveGroup, desktopPage, desktop, resetGroup, about, updatesPage, updates, checkGroup])
                widget.set_direction(direction);
            for (const row of [endpoint, model, language, key, repository])
                row.set_direction(Gtk.TextDirection.LTR);
            for (const update of translations)
                update();
            position.model = Gtk.StringList.new(positionLabels.map(locale.t));
            position.selected = Math.max(0, positions.indexOf(settings.get_string('position')));
            interfaceLanguage.model = Gtk.StringList.new([locale.t('systemLanguage'), ...languageNames]);
            interfaceLanguage.selected = Math.max(0, interfaceLanguages.indexOf(settings.get_string('interface-language')));
            localizing = false;
        };
        localize();
        let localeRefresh = 0;
        interfaceLanguage.connect('notify::selected', () => {
            const selected = interfaceLanguages[interfaceLanguage.selected];
            if (localizing || !selected || selected === settings.get_string('interface-language'))
                return;
            settings.set_string('interface-language', selected);
            if (!localeRefresh) {
                localeRefresh = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    localeRefresh = 0;
                    localize();
                    return GLib.SOURCE_REMOVE;
                });
            }
        });
        window.connect('close-request', () => {
            if (localeRefresh) {
                GLib.source_remove(localeRefresh);
                localeRefresh = 0;
            }
            return false;
        });

        let keyChanged = false;
        let keyOrigin = '';
        const loadKey = async origin => {
            key.sensitive = false;
            key.text = '';
            keyOrigin = origin;
            try {
                if (origin)
                    key.text = await lookupKey(origin, legacyOrigin);
            } catch {
                toast(locale.t('keyReadFailed'));
            } finally {
                keyChanged = false;
                key.sensitive = true;
            }
        };
        let initialOrigin = '';
        try {
            initialOrigin = validateConfiguration(endpoint.text, 'default', '').origin;
        } catch {
            // The endpoint can be repaired before saving.
        }
        loadKey(initialOrigin).finally(() => { save.sensitive = true; });
        key.connect('changed', () => {
            if (key.sensitive)
                keyChanged = true;
        });
        save.connect('clicked', async () => {
            const values = [endpoint.text.trim(), model.text.trim(), language.text.trim().toLowerCase()];
            const secret = key.text.trim();
            const updateKey = keyChanged;
            let configuration;
            try {
                configuration = validateConfiguration(...values);
                if (updateKey && /\s/.test(secret))
                    throw new LocalizedError('invalidKey');
            } catch (error) {
                toast(errorMessage(error, locale.t, 'invalidEndpoint'));
                return;
            }
            save.sensitive = false;
            const wasSensitive = key.sensitive;
            key.sensitive = false;
            try {
                if (updateKey) {
                    await saveKey(configuration.origin, legacyOrigin, secret);
                    keyChanged = false;
                    keyOrigin = configuration.origin;
                }
                for (const [index, name] of ['endpoint', 'model', 'language'].entries())
                    settings.set_string(name, values[index]);
                if (keyOrigin !== configuration.origin)
                    await loadKey(configuration.origin);
                toast(locale.t('saved'));
            } catch {
                toast(locale.t('keySaveFailed'));
            } finally {
                save.sensitive = true;
                key.sensitive = wasSensitive;
            }
        });

        const saveRepository = () => {
            const name = repository.text.trim();
            if (name && !validRepository(name)) {
                toast(locale.t('badRepository'));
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
            refreshUpdateButtons();
            repository.sensitive = false;
            try {
                const status = await checkForUpdates(this.dir, repository.text, Config.PACKAGE_VERSION.split('.')[0]);
                toast(locale.t(status));
            } finally {
                checking = false;
                refreshUpdateButtons();
                repository.sensitive = true;
            }
        };
        for (const button of updateButtons)
            button.connect('clicked', runUpdate);
    }
}
