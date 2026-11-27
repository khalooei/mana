import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { REPOSITORY } from './brand.js';

Gio._promisify(Gio.Subprocess.prototype, 'wait_async');
Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');

const repositoryPattern = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i;
const statuses = new Set(['upToDate', 'updateAvailable', 'updateInstalled', 'updateBusy', 'updatePackageMissing', 'incompatibleUpdate', 'updateError', 'badRepository']);

export function validRepository(repository) {
    return repositoryPattern.test(repository) && !/\/\.{1,2}$/.test(repository);
}

export function releaseRepository(settings, metadata) {
    const custom = settings.get_string('update-repository').trim();
    const repository = custom.toLowerCase() === 'khalooei/moassistant' ? '' : custom;
    return repository || /^https:\/\/github\.com\/([^/]+\/[^/]+)\/?$/.exec(metadata.url ?? REPOSITORY)?.[1] || '';
}

export async function checkForUpdates(directory, repository, shellMajor, onProgress = null, checkOnly = false) {
    if (!validRepository(repository))
        return 'badRepository';
    const python = GLib.find_program_in_path('python3');
    if (!python)
        return 'updateError';
    try {
        const args = [python, directory.get_child('update.py').get_path(), repository, shellMajor];
        if (checkOnly)
            args.push('--check-only');
        else if (onProgress)
            args.push('--progress');
        const command = Gio.Subprocess.new(args, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        const output = new Gio.DataInputStream({ base_stream: command.get_stdout_pipe() });
        let status = 'updateError';
        const decoder = new TextDecoder();
        for (;;) {
            const [data] = await output.read_line_async(GLib.PRIORITY_DEFAULT, null);
            if (data === null)
                break;
            const line = typeof data === 'string' ? data : decoder.decode(data);
            const progress = /^progress (downloading|verifying|installing) (\d+) (\d+)$/.exec(line);
            const version = /^version (\d+\.\d+\.\d+)$/.exec(line);
            if (version) {
                onProgress?.({ phase: 'available', version: version[1] });
            } else if (progress) {
                const [, phase, received, total] = progress;
                onProgress?.({ phase, received: Number(received), total: Number(total) });
            } else if (statuses.has(line)) {
                status = line;
            }
        }
        await command.wait_async(null);
        return command.get_successful() ? status : 'updateError';
    } catch {
        return 'updateError';
    }
}
