import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import { DEVELOPER, PRODUCT, WEBSITE } from './brand.js';
import { errorMessage, interfaceLanguages, localization, LocalizedError } from './i18n.js';
import { bindLegacyKey, lookupKey, saveKey, testConnection, validateConfiguration } from './speech.js';

const positions = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
const positionLabels = ['bottomRight', 'bottomLeft', 'topRight', 'topLeft'];
const languageNames = ['English', 'فارسی', 'العربية', '简体中文'];

export default class ManaPreferences extends ExtensionPreferences {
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
        window.set_title(PRODUCT);
        window.set_default_size(650, 670);
        window.set_search_enabled(false);

        const servicePage = translated(new Adw.PreferencesPage({ icon_name: 'audio-input-microphone-symbolic' }), { title: 'speechToText' });
        const overview = new Adw.PreferencesGroup();
        overview.add(translated(new Adw.StatusPage({
            icon_name: 'audio-input-microphone-symbolic', title: PRODUCT, css_classes: ['compact'],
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

        const diagnostics = new Adw.PreferencesGroup();
        const testRow = translated(new Adw.ActionRow(), { title: 'connectionTest' });
        const testIcon = new Gtk.Image({ icon_name: 'network-transmit-receive-symbolic', valign: Gtk.Align.CENTER });
        const testButton = translated(new Gtk.Button({ css_classes: ['pill'], valign: Gtk.Align.CENTER,
            sensitive: false }), { label: 'testConnection' });
        testRow.add_prefix(testIcon);
        testRow.add_suffix(testButton);
        diagnostics.add(testRow);
        servicePage.add(diagnostics);

        const speechSettings = translated(new Adw.PreferencesGroup(), { title: 'radialSpeech' });
        const speechEntries = [];
        for (const [name, title] of [['speech-model', 'speechModel'], ['speech-voice', 'speechVoice']]) {
            const row = translated(new Adw.EntryRow(), { title });
            settings.bind(name, row, 'text', Gio.SettingsBindFlags.DEFAULT);
            speechEntries.push(row);
            speechSettings.add(row);
        }
        servicePage.add(speechSettings);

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
        for (const [name, title] of [['show-orb', 'showOrb'], ['show-panel', 'showPanel']]) {
            const row = translated(new Adw.SwitchRow(), { title });
            settings.bind(name, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            desktop.add(row);
        }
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
        about.add(translated(new Adw.ActionRow({ subtitle: `${PRODUCT} ${this.metadata['version-name']}` }), { title: 'author' }));
        for (const [href, title] of [[WEBSITE, 'officialWebsite'], [DEVELOPER, 'developerWebsite']]) {
            const row = translated(new Adw.ActionRow(), { title });
            const link = new Gtk.LinkButton({ uri: href, label: '↗', valign: Gtk.Align.CENTER });
            translations.push(() => link.set_tooltip_text(locale.t(title)));
            row.add_suffix(link);
            row.activatable_widget = link;
            about.add(row);
        }
        servicePage.add(about);

        const pages = [servicePage, desktopPage];
        const widgets = [window, servicePage, overview, service, saveGroup, diagnostics, speechSettings, desktopPage, desktop, resetGroup, about];
        const leftToRight = [endpoint, model, language, key, ...speechEntries];
        this.addChannelPreferences?.({
            window, settings, pages, widgets, leftToRight, about, translated, translations,
            translate: key => locale.t(key), toast,
        });

        for (const page of pages)
            window.add(page);
        const localize = () => {
            localizing = true;
            locale = localization(settings.get_string('interface-language'));
            const direction = locale.rtl ? Gtk.TextDirection.RTL : Gtk.TextDirection.LTR;
            for (const widget of widgets)
                widget.set_direction(direction);
            for (const row of leftToRight)
                row.set_direction(Gtk.TextDirection.LTR);
            for (const update of translations)
                update();
            position.model = Gtk.StringList.new(positionLabels.map(locale.t));
            position.selected = Math.max(0, positions.indexOf(settings.get_string('position')));
            interfaceLanguage.model = Gtk.StringList.new([locale.t('systemLanguage'), ...languageNames]);
            interfaceLanguage.selected = Math.max(0, interfaceLanguages.indexOf(settings.get_string('interface-language')));
            localizing = false;
        };
        let connectionState = 'connectionHint';
        let connectionError = null;
        let connectionRequest = null;
        let closed = false;
        const refreshConnection = () => {
            const success = connectionState === 'connectionSuccess';
            const failure = connectionState === 'connectionFailed';
            testIcon.icon_name = success ? 'emblem-ok-symbolic' : failure ? 'dialog-error-symbolic' :
                'network-transmit-receive-symbolic';
            testIcon.remove_css_class('success');
            testIcon.remove_css_class('error');
            if (success || failure)
                testIcon.add_css_class(success ? 'success' : 'error');
            testRow.subtitle = failure ? errorMessage(connectionError, locale.t, connectionState) : locale.t(connectionState);
        };
        translations.push(refreshConnection);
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
            closed = true;
            connectionRequest?.cancel();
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
        loadKey(initialOrigin).finally(() => { save.sensitive = testButton.sensitive = !closed; });
        key.connect('changed', () => {
            if (key.sensitive)
                keyChanged = true;
        });
        for (const row of [endpoint, model, language, key]) {
            row.connect('changed', () => {
                connectionRequest?.cancel();
                connectionRequest = null;
                connectionState = 'connectionHint';
                refreshConnection();
                testButton.sensitive = key.sensitive && save.sensitive;
            });
        }
        testButton.connect('clicked', async () => {
            const request = new Gio.Cancellable();
            connectionRequest = request;
            connectionState = 'connectionTesting';
            testButton.sensitive = false;
            refreshConnection();
            try {
                const configuration = validateConfiguration(endpoint.text, model.text, language.text);
                const providedKey = keyChanged || keyOrigin === configuration.origin
                    ? key.text.trim() : await lookupKey(configuration.origin, legacyOrigin, request);
                if (/\s/.test(providedKey))
                    throw new LocalizedError('invalidKey');
                await testConnection(configuration, providedKey, request);
                if (connectionRequest === request)
                    connectionState = 'connectionSuccess';
            } catch (error) {
                if (connectionRequest === request && !request.is_cancelled()) {
                    connectionState = 'connectionFailed';
                    connectionError = error;
                }
            } finally {
                if (connectionRequest === request && !closed) {
                    connectionRequest = null;
                    refreshConnection();
                    testButton.sensitive = key.sensitive && save.sensitive;
                }
            }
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
            save.sensitive = testButton.sensitive = false;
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
                testButton.sensitive = wasSensitive && !connectionRequest;
            }
        });
    }
}
