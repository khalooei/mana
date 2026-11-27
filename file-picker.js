import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { LocalizedError } from './i18n.js';

const PORTAL = 'org.freedesktop.portal.Desktop';
const DESKTOP = '/org/freedesktop/portal/desktop';
const REQUEST = 'org.freedesktop.portal.Request';
export const audioFormats = Object.freeze({
    flac: 'audio/flac', mp3: 'audio/mpeg', mp4: 'video/mp4', mpeg: 'audio/mpeg',
    mpga: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', webm: 'video/webm',
});

export function pickAudioFile(t) {
    const bus = Gio.DBus.session;
    const { promise, resolve, reject } = Promise.withResolvers();
    const handle = `moassistant_${GLib.uuid_string_random().replaceAll('-', '')}`;
    const sender = bus.get_unique_name().slice(1).replaceAll('.', '_');
    const expectedPath = `${DESKTOP}/request/${sender}/${handle}`;
    let requestPath = expectedPath;
    let done = false;
    let cancelled = false;
    const close = path => bus.call(PORTAL, path, REQUEST, 'Close', null, null,
        Gio.DBusCallFlags.NONE, 1000, null, null);
    const finish = (uri, error = null) => {
        if (done)
            return;
        done = true;
        bus.signal_unsubscribe(subscription);
        if (error)
            reject(error);
        else
            resolve(uri);
    };
    const subscription = bus.signal_subscribe(PORTAL, REQUEST, 'Response', null, null,
        Gio.DBusSignalFlags.NONE, (_bus, _sender, path, _iface, _signal, reply) => {
            if (path !== requestPath)
                return;
            const [code, results] = reply.recursiveUnpack();
            if (code === 0)
                return finish(results.uris?.[0] ?? null);
            finish(null, code === 1 ? null : new LocalizedError('pickerFailed'));
        });
    const filters = Object.entries(audioFormats).flatMap(([ext, mime]) =>
        [[0, `*.${ext}`], [0, `*.${ext.toUpperCase()}`], [1, mime]]);
    const variants = {
        handle_token: new GLib.Variant('s', handle),
        accept_label: new GLib.Variant('s', t('uploadAudio')),
        filters: new GLib.Variant('a(sa(us))', [[t('audioFiles'), filters]]),
    };
    bus.call(PORTAL, DESKTOP, 'org.freedesktop.portal.FileChooser', 'OpenFile',
        new GLib.Variant('(ssa{sv})', ['', t('selectFile'), variants]), new GLib.VariantType('(o)'),
        Gio.DBusCallFlags.NONE, 15_000, null, (connection, result) => {
            try {
                [requestPath] = connection.call_finish(result).deepUnpack();
                if (cancelled)
                    close(requestPath);
            } catch {
                finish(null, new LocalizedError('pickerFailed'));
            }
        });

    return {
        finished: promise,
        cancel() {
            if (!done) {
                cancelled = true;
                close(requestPath);
                finish(null);
            }
        },
    };
}
