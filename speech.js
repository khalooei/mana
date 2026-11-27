import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Secret from 'gi://Secret?version=1';
import Soup from 'gi://Soup?version=3.0';

import { LocalizedError } from './i18n.js';
import { audioFormats } from './file-picker.js';

const MAX_FILE_SIZE = 25_000_000;
const SAMPLE_RATE = 16_000;

function legacySchema() {
    return new Secret.Schema('org.gnome.shell.extensions.moassistant', Secret.SchemaFlags.NONE,
        { purpose: Secret.SchemaAttributeType.STRING });
}

function providerSchema() {
    return new Secret.Schema('org.gnome.shell.extensions.moassistant.provider', Secret.SchemaFlags.NONE,
        { origin: Secret.SchemaAttributeType.STRING });
}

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
                'Mana API key', key, null, finish);
        } else {
            Secret.password_clear(schema, attributes, null, finish);
        }
    });
}

export async function lookupKey(origin, legacyOrigin, cancellable = null) {
    const key = await lookupSecret(providerSchema(), { origin }, cancellable);
    if (key === null && origin === legacyOrigin)
        return (await lookupSecret(legacySchema(), legacyAttributes, cancellable)) ?? '';
    return key ?? '';
}

export async function saveKey(origin, legacyOrigin, key) {
    if (key)
        await changeSecret(providerSchema(), { origin }, key);
    if (origin === legacyOrigin)
        await changeSecret(legacySchema(), legacyAttributes, '');
    if (!key)
        await changeSecret(providerSchema(), { origin }, '');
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

function asyncMethod(object, method, ...args) {
    return new Promise((resolve, reject) => {
        object[`${method}_async`](...args, (_object, result) => {
            try {
                resolve(object[`${method}_finish`](result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

export async function transcribeRecording(path, configuration, cancellable) {
    const file = Gio.File.new_for_path(path);
    const [raw] = await asyncMethod(file, 'load_bytes', cancellable);
    const pcm = raw.get_data();
    if (pcm.length < SAMPLE_RATE / 5)
        throw new LocalizedError('shortRecording');
    return transcribe(wavBytes(pcm), 'recording.wav', 'audio/wav', configuration, cancellable);
}

function wavBytes(pcm) {
    const size = pcm.length - pcm.length % 2;
    const wav = new Uint8Array(44 + size);
    const header = new DataView(wav.buffer);
    const writeTag = (offset, name) => wav.set(new TextEncoder().encode(name), offset);
    writeTag(0, 'RIFF');
    header.setUint32(4, 36 + size, true);
    writeTag(8, 'WAVEfmt ');
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, SAMPLE_RATE, true);
    header.setUint32(28, SAMPLE_RATE * 2, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    writeTag(36, 'data');
    header.setUint32(40, size, true);
    wav.set(pcm.subarray(0, size), 44);
    return new GLib.Bytes(wav);
}

export async function transcribeFile(uri, configuration, cancellable) {
    const file = Gio.File.new_for_uri(uri);
    const extension = file.get_basename()?.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
    const type = Object.hasOwn(audioFormats, extension) ? audioFormats[extension] : null;
    if (!file.is_native() || !type)
        throw new LocalizedError('unsupportedFile');

    const info = await asyncMethod(file, 'query_info', 'standard::type,standard::size',
        Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable);
    if (info.get_file_type() !== Gio.FileType.REGULAR || !info.get_size())
        throw new LocalizedError('unsupportedFile');
    if (info.get_size() > MAX_FILE_SIZE)
        throw new LocalizedError('fileTooLarge');

    const stream = await asyncMethod(file, 'read', GLib.PRIORITY_DEFAULT, cancellable);
    const chunks = [];
    let size = 0;
    try {
        while (size <= MAX_FILE_SIZE) {
            const bytes = await asyncMethod(stream, 'read_bytes', Math.min(256 * 1024, MAX_FILE_SIZE + 1 - size),
                GLib.PRIORITY_DEFAULT, cancellable);
            if (!bytes.get_size())
                break;
            chunks.push(bytes.get_data());
            size += bytes.get_size();
        }
    } finally {
        await asyncMethod(stream, 'close', GLib.PRIORITY_DEFAULT, null);
    }
    if (size > MAX_FILE_SIZE)
        throw new LocalizedError('fileTooLarge');
    if (!size)
        throw new LocalizedError('unsupportedFile');
    const audio = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        audio.set(chunk, offset);
        offset += chunk.length;
    }
    return transcribe(new GLib.Bytes(audio), `upload.${extension}`, type, configuration, cancellable);
}

async function transcribe(audio, name, type, configuration, cancellable) {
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

    const { response, status } = await requestTranscription(audio, name, type, configuration, key, cancellable, 60);
    return responseText(response, status);
}

export async function testConnection(configuration, key, cancellable) {
    const sample = new Uint8Array(SAMPLE_RATE * 2);
    const samples = new DataView(sample.buffer);
    for (let i = 0; i < SAMPLE_RATE; i++)
        samples.setInt16(i * 2, Math.round(2500 * Math.sin(2 * Math.PI * 330 * i / SAMPLE_RATE)), true);
    const { response, status, contentType } = await requestTranscription(wavBytes(sample), 'connection-test.wav',
        'audio/wav', configuration, key, cancellable, 20);
    if (status < 200 || status >= 300)
        throw new LocalizedError('testServiceRejected', `HTTP ${status}`);
    const text = new TextDecoder().decode(response.get_data()).trim();
    if (contentType === 'text/plain' && !text.startsWith('<'))
        return;
    try {
        if (typeof JSON.parse(text)?.text === 'string')
            return;
    } catch {
        // A proxy error or login page can return HTTP 200 with an unrelated body.
    }
    throw new LocalizedError('testUnexpectedResponse');
}

async function requestTranscription(audio, name, type, configuration, key, cancellable, timeout) {
    const multipart = new Soup.Multipart('multipart/form-data');
    multipart.append_form_string('model', configuration.model);
    if (configuration.language)
        multipart.append_form_string('language', configuration.language);
    multipart.append_form_file('file', name, type, audio);

    const message = Soup.Message.new_from_multipart(configuration.url, multipart);
    if (!message)
        throw new LocalizedError('invalidEndpoint');
    message.add_flags(Soup.MessageFlags.NO_REDIRECT);
    message.get_request_headers().append('Accept', 'application/json, text/plain');
    if (key)
        message.get_request_headers().append('Authorization', `Bearer ${key}`);

    const session = new Soup.Session({ timeout });
    let response;
    try {
        response = await asyncMethod(session, 'send_and_read', message, GLib.PRIORITY_DEFAULT, cancellable);
    } catch (error) {
        if (cancellable.is_cancelled())
            throw error;
        throw new LocalizedError('networkFailed');
    }
    const contentType = message.get_response_headers().get_one('Content-Type')?.split(';')[0].trim().toLowerCase();
    return { response, status: message.get_status(), contentType };
}
