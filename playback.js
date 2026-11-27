import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gst from 'gi://Gst?version=1.0';

import { LocalizedError } from './i18n.js';

export function createPlayback(bytes, extension, onEnd) {
    if (!Gst.is_initialized())
        Gst.init(null);
    const pipeline = Gst.ElementFactory.make('playbin', null);
    if (!pipeline)
        throw new LocalizedError('playbackFailed');
    const dir = GLib.dir_make_tmp('mana-speech-XXXXXX');
    const path = GLib.build_filenamev([dir, `speech.${extension}`]);
    const clean = () => {
        GLib.unlink(path);
        GLib.rmdir(dir);
    };
    try {
        GLib.file_set_contents(path, bytes.get_data());
        pipeline.uri = Gio.File.new_for_path(path).get_uri();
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
