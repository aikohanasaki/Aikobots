import os from 'node:os';
import process from 'node:process';
import { setConfigFilePath } from './util.js';

// The parent may exit without running its shutdown hook. Do not leave an orphan scan.
process.once('disconnect', () => process.exit(1));
process.once('message', async ({ dataRoot, configPath, handle, options, leaseUntil }) => {
    let deadline;
    // Stop scanning independently if the parent stalls or loses the lease.
    const keepLease = expiresAt => {
        clearTimeout(deadline);
        deadline = setTimeout(() => process.exit(1), Math.max(0, expiresAt - Date.now() - 250)).unref();
    };
    keepLease(leaseUntil);
    process.on('message', update => keepLease(update.leaseUntil));
    try {
        os.setPriority(os.constants.priority.PRIORITY_LOW);
    } catch { /* The process is still isolated and holds only a single scan slot. */ }
    try {
        globalThis.DATA_ROOT = dataRoot;
        setConfigFilePath(configPath);
        const [{ getUserDirectories }, { buildAccountStatsReport }] = await Promise.all([
            import('./users.js'),
            import('./account-stats-report.js'),
        ]);
        const directories = getUserDirectories(handle);
        const report = await buildAccountStatsReport({ profile: { handle }, directories }, options, {
            onUnreadableRecord: diagnostic => process.send({ diagnostic }, () => {}),
        });
        process.send({ report }, error => process.exit(error ? 1 : 0));
    } catch {
        process.exit(1);
    }
});
