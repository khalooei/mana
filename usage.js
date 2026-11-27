import GLib from 'gi://GLib';

export function todayUsage(settings) {
    const today = GLib.DateTime.new_now_local().format('%Y-%m-%d');
    const [date, ...stored] = settings.get_value('daily-usage').deepUnpack();
    return { today, numbers: date === today ? stored : [0, 0, 0, 0] };
}

export function recordUsage(settings, type, amount) {
    const { today, numbers } = todayUsage(settings);
    if (type === 'transcription') {
        numbers[0]++;
        numbers[2] += amount;
    } else {
        numbers[1]++;
        numbers[3] += amount;
    }
    settings.set_value('daily-usage', new GLib.Variant('(stttt)', [today, ...numbers]));
}
