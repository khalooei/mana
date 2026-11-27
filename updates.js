import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

const repositoryPattern = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i;
const statuses = new Set(['upToDate', 'updateInstalled', 'updateBusy', 'incompatibleUpdate', 'updateError', 'badRepository']);

export function validRepository(repository) {
    return repositoryPattern.test(repository) && !/\/\.{1,2}$/.test(repository);
}

export function releaseRepository(settings, metadata) {
    return settings.get_string('update-repository').trim() ||
        /^https:\/\/github\.com\/([^/]+\/[^/]+)\/?$/.exec(metadata.url ?? '')?.[1] || '';
}

export async function checkForUpdates(directory, repository, shellMajor) {
    if (!validRepository(repository))
        return 'badRepository';
    const python = GLib.find_program_in_path('python3');
    if (!python)
        return 'updateError';
    try {
        const command = Gio.Subprocess.new([python, directory.get_child('update.py').get_path(), repository, shellMajor],
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        const [stdout] = await command.communicate_utf8_async(null, null);
        const status = stdout.trim();
        return command.get_successful() && statuses.has(status) ? status : 'updateError';
    } catch {
        return 'updateError';
    }
}
