import GLib from 'gi://GLib';
import Gst from 'gi://Gst?version=1.0';

import { LocalizedError } from './i18n.js';

export function beginRecording() {
    if (!Gst.is_initialized())
        Gst.init(null);

    const directory = GLib.dir_make_tmp('moassistant-XXXXXX');
    const path = GLib.build_filenamev([directory, 'recording.pcm']);
    const activity = {lastSpeechAt: 0, level: -90};
    let noiseFloor = -64;
    let loudFrames = 0;
    const clean = () => {
        GLib.unlink(path);
        GLib.rmdir(directory);
    };
    const { promise: finished, resolve, reject } = Promise.withResolvers();
    let pipeline;
    let bus;
    let signal = 0;
    let timeout = 0;
    let closed = false;

    const close = () => {
        if (closed)
            return;
        closed = true;
        if (timeout) {
            GLib.Source.remove(timeout);
            timeout = 0;
        }
        if (signal) {
            bus.disconnect(signal);
            bus.remove_signal_watch();
            signal = 0;
        }
        pipeline?.set_state(Gst.State.NULL);
    };
    const finish = error => {
        if (closed)
            return;
        close();
        if (error)
            reject(error);
        else
            resolve();
    };

    try {
        pipeline = Gst.parse_launch('autoaudiosrc ! audioconvert ! audioresample ! ' +
            'audio/x-raw,format=S16LE,rate=16000,channels=1 ! ' +
            'level name=voice interval=100000000 ! filesink name=output buffer-mode=unbuffered');
        pipeline.get_by_name('output').location = path;
        bus = pipeline.get_bus();
        // A signal watch dispatches messages on the main context, not the streaming thread.
        bus.add_signal_watch();
        signal = bus.connect('message', (_bus, message) => {
            if (message.type === Gst.MessageType.EOS)
                finish();
            else if (message.type === Gst.MessageType.ERROR)
                finish(new LocalizedError('recorderFailed'));
            else if (message.type === Gst.MessageType.ELEMENT) {
                const level = message.get_structure();
                if (level?.get_name() !== 'level')
                    return;
                const rms = level.get_value('rms')?.get_nth(0);
                const db = Number.isFinite(rms) ? Math.max(-90, rms) : -90;
                activity.level = db;
                const threshold = Math.max(-52, Math.min(-28, noiseFloor + 11));
                if (db >= threshold - (loudFrames >= 3 ? 4 : 0)) {
                    if (++loudFrames >= 3)
                        activity.lastSpeechAt = GLib.get_monotonic_time();
                } else {
                    loudFrames = 0;
                    noiseFloor = noiseFloor * 0.94 + db * 0.06;
                }
            }
        });
        if (pipeline.set_state(Gst.State.PLAYING) === Gst.StateChangeReturn.FAILURE)
            throw new LocalizedError('recorderFailed');
    } catch {
        close();
        clean();
        throw new LocalizedError('recorderFailed');
    }

    const stop = () => {
        if (closed || timeout)
            return;
        if (!pipeline.send_event(Gst.Event.new_eos())) {
            finish(new LocalizedError('recorderFailed'));
            return;
        }
        timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
            timeout = 0;
            finish(new LocalizedError('recorderFailed'));
            return GLib.SOURCE_REMOVE;
        });
    };
    return { path, activity, finished, stop, cancel: () => finish(), clean };
}
