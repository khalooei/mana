import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gst from 'gi://Gst?version=1.0';

import { LocalizedError } from './i18n.js';

Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

export async function createPlayback(bytes, extension, cancellable, onEnd) {
    const dir = GLib.dir_make_tmp('mana-speech-XXXXXX');
    const path = GLib.build_filenamev([dir, `speech.${extension}`]);
    const clean = () => {
        GLib.unlink(path);
        GLib.rmdir(dir);
    };
    const file = Gio.File.new_for_path(path);
    let pipeline;
    try {
        await file.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.PRIVATE, cancellable);
        if (!Gst.is_initialized())
            Gst.init(null);
        pipeline = Gst.ElementFactory.make('playbin', null);
        if (!pipeline)
            throw new LocalizedError('playbackFailed');
        pipeline.uri = file.get_uri();
    } catch (error) {
        clean();
        throw error;
    }
    let signal = 0;
    const bus = pipeline.get_bus();
    const stop = () => {
        if (signal) {
            bus.disconnect(signal);
            bus.remove_signal_watch();
            signal = 0;
        }
        pipeline.set_state(Gst.State.NULL);
    };
    return {
        play() {
            stop();
            bus.add_signal_watch();
            signal = bus.connect('message', (_bus, message) => {
                if (message.type === Gst.MessageType.EOS || message.type === Gst.MessageType.ERROR) {
                    stop();
                    onEnd(message.type === Gst.MessageType.ERROR);
                }
            });
            if (pipeline.set_state(Gst.State.PLAYING) === Gst.StateChangeReturn.FAILURE) {
                stop();
                throw new LocalizedError('playbackFailed');
            }
        },
        stop,
        destroy() {
            stop();
            clean();
        },
    };
}
