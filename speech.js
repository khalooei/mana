import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Secret from 'gi://Secret?version=1';
import Soup from 'gi://Soup?version=3.0';

import { LocalizedError } from './i18n.js';

Gio._promisify(Gio.Subprocess.prototype, 'wait_async');
Gio._promisify(Gio.File.prototype, 'load_bytes_async');
Gio._promisify(Soup.Session.prototype, 'send_and_read_async');

const legacySchema = new Secret.Schema(
    'org.gnome.shell.extensions.moassistant', Secret.SchemaFlags.NONE,
    { purpose: Secret.SchemaAttributeType.STRING });
const providerSchema = new Secret.Schema(
    'org.gnome.shell.extensions.moassistant.provider', Secret.SchemaFlags.NONE,
    { origin: Secret.SchemaAttributeType.STRING });
const legacyAttributes = { purpose: 'transcription' };

function lookupSecret(schema, attributes, cancellable) {
    return new Promise((resolve, reject) => {
        Secret.password_lookup(schema, attributes, cancellable, (_source, result) => {
            try {
                resolve(Secret.password_lookup_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

function changeSecret(schema, attributes, key) {
    return new Promise((resolve, reject) => {
        const finish = (_source, result) => {
            try {
                if (key)
                    Secret.password_store_finish(result);
                else
                    Secret.password_clear_finish(result);
                resolve();
            } catch (error) {
                reject(error);
            }
        };
        if (key) {
            Secret.password_store(schema, attributes, Secret.COLLECTION_DEFAULT,
                'MoAssistant API key', key, null, finish);
        } else {
            Secret.password_clear(schema, attributes, null, finish);
        }
    });
}

export async function lookupKey(origin, legacyOrigin, cancellable = null) {
    const key = await lookupSecret(providerSchema, { origin }, cancellable);
    if (key === null && origin === legacyOrigin)
        return (await lookupSecret(legacySchema, legacyAttributes, cancellable)) ?? '';
    return key ?? '';
}

export async function saveKey(origin, legacyOrigin, key) {
    if (key)
        await changeSecret(providerSchema, { origin }, key);
    if (origin === legacyOrigin)
        await changeSecret(legacySchema, legacyAttributes, '');
    if (!key)
        await changeSecret(providerSchema, { origin }, '');
}

export function bindLegacyKey(settings) {
    const binding = settings.get_string('legacy-key-origin');
    if (binding)
        return binding;
    let origin = '-';
    try {
        origin = validateConfiguration(settings.get_string('endpoint'), 'legacy', '').origin;
    } catch {
        // An invalid saved endpoint cannot be associated with the old key.
    }
    settings.set_string('legacy-key-origin', origin);
    return origin;
}

export function readConfiguration(settings) {
    const config = validateConfiguration(settings.get_string('endpoint'), settings.get_string('model'),
        settings.get_string('language'));
    return { ...config, legacyOrigin: bindLegacyKey(settings) };
}

export function validateConfiguration(endpoint, model, language) {
    endpoint = endpoint.trim();
    let uri;
    try {
        uri = GLib.Uri.parse(endpoint, GLib.UriFlags.ENCODED);
    } catch {
        throw new LocalizedError('invalidEndpoint');
    }
    if (!['http', 'https'].includes(uri.get_scheme()) || !uri.get_host() ||
        uri.get_userinfo() !== null || uri.get_fragment() !== null)
        throw new LocalizedError('invalidEndpoint');

    let path = uri.get_path().replace(/\/+$/, '');
    if (!path)
        path = '/v1';
    if (!path.endsWith('/audio/transcriptions'))
        path += '/audio/transcriptions';

    const port = uri.get_port() === -1 ? (uri.get_scheme() === 'https' ? 443 : 80) : uri.get_port();
    const origin = GLib.Uri.build(GLib.UriFlags.ENCODED, uri.get_scheme(), null,
        uri.get_host().toLowerCase(), port, '', null, null).to_string();
    const url = GLib.Uri.build(GLib.UriFlags.ENCODED, uri.get_scheme(), null,
        uri.get_host(), uri.get_port(), path, uri.get_query(), null).to_string();
    model = model.trim();
    if (!model)
        throw new LocalizedError('invalidModel');
    language = language.trim().toLowerCase();
    if (language && !/^[a-z]{2}$/.test(language))
        throw new LocalizedError('invalidLanguage');

    return { url, origin, model, language };
}

export function beginRecording() {
    const executable = GLib.find_program_in_path('gst-launch-1.0');
    if (!executable)
        throw new LocalizedError('missingRecorder');

    const directory = GLib.dir_make_tmp('moassistant-XXXXXX');
    const path = GLib.build_filenamev([directory, 'recording.wav']);
    const clean = () => {
        GLib.unlink(path);
        GLib.rmdir(directory);
    };

    try {
        const process = Gio.Subprocess.new([
            executable, '-q', '-e', 'autoaudiosrc', '!', 'audioconvert', '!',
            'audioresample', '!', 'audio/x-raw,format=S16LE,rate=16000,channels=1',
            '!', 'wavenc', '!', 'filesink', `location=${path}`,
        ], Gio.SubprocessFlags.STDERR_SILENCE | Gio.SubprocessFlags.STDOUT_SILENCE);
        const finished = process.wait_async(null).then(() => {
            if (!process.get_successful())
                throw new LocalizedError('recorderFailed');
        });
        return { process, finished, path, clean };
    } catch (error) {
        clean();
        throw error;
    }
}

function responseText(body, status) {
    const raw = new TextDecoder().decode(body.get_data()).trim();
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        if (status >= 200 && status < 300 && raw && !raw.startsWith('<'))
            return raw;
    }
    if (status < 200 || status >= 300) {
        const detail = parsed?.error?.message;
        if (typeof detail === 'string' && detail.trim())
            throw new LocalizedError('serviceFailed', `${status} · ${detail.trim().replace(/\s+/g, ' ').slice(0, 180)}`);
        throw new LocalizedError('serviceFailed', String(status));
    }
    if (typeof parsed?.text === 'string' && parsed.text.trim())
        return parsed.text.trim();
    throw new LocalizedError('noTranscript');
}

export async function transcribe(path, configuration, cancellable) {
    const [audio] = await Gio.File.new_for_path(path).load_bytes_async(cancellable);
    if (audio.get_size() < 3244)
        throw new LocalizedError('shortRecording');

    let key;
    try {
        key = await lookupKey(configuration.origin, configuration.legacyOrigin, cancellable);
    } catch (error) {
        if (cancellable.is_cancelled())
            throw error;
        if (!error.matches(Secret.Error, Secret.Error.NO_SUCH_OBJECT) &&
            !error.matches(Gio.DBusError, Gio.DBusError.SERVICE_UNKNOWN))
            throw new LocalizedError('keyReadFailed');
        key = '';
    }

    const multipart = new Soup.Multipart('multipart/form-data');
    multipart.append_form_string('model', configuration.model);
    if (configuration.language)
        multipart.append_form_string('language', configuration.language);
    multipart.append_form_file('file', 'recording.wav', 'audio/wav', audio);

    const message = Soup.Message.new_from_multipart(configuration.url, multipart);
    if (!message)
        throw new LocalizedError('invalidEndpoint');
    message.add_flags(Soup.MessageFlags.NO_REDIRECT);
    message.get_request_headers().append('Accept', 'application/json, text/plain');
    if (key)
        message.get_request_headers().append('Authorization', `Bearer ${key}`);

    const session = new Soup.Session({ timeout: 60 });
    let response;
    try {
        response = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
    } catch (error) {
        if (cancellable.is_cancelled())
            throw error;
        throw new LocalizedError('networkFailed');
    }
    return responseText(response, message.get_status());
}
