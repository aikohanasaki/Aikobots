import express from 'express';
import { normalizeStatsRequest } from '../account-stats-report.js';
import { getAccountStatsStore } from '../account-stats-store.js';
import { pollAccountStatsJobs } from '../account-stats-worker.js';

export const router = express.Router();

router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (!request.user?.profile?.handle) return response.sendStatus(401);
    next();
});

router.post('/', (request, response) => {
    const options = normalizeStatsRequest(request.body);
    if (!options) return response.status(400).json({ error: 'invalid_stats_range' });
    try {
        const result = getAccountStatsStore().accept(request.user.profile, options);
        if (result.accepted) {
            setImmediate(pollAccountStatsJobs);
            return response.status(202).json(result);
        }
        const retrySeconds = Math.max(1, Math.ceil((result.nextEligibleAt - Date.now()) / 1000));
        return response.set('Retry-After', String(retrySeconds)).status(429).json(result);
    } catch {
        return response.sendStatus(503);
    }
});

router.get('/status', (request, response) => {
    try {
        const store = getAccountStatsStore({ create: false });
        return response.json(store?.status(request.user.profile) ?? {
            jobId: null, state: 'idle', nextEligibleAt: null, reportId: null, reportGeneratedAt: null,
        });
    } catch {
        return response.sendStatus(503);
    }
});

router.get('/download', (request, response) => {
    try {
        const report = getAccountStatsStore({ create: false })?.report(request.user.profile);
        if (!report) return response.sendStatus(404);
        return response.attachment('aikobots-stats.json').type('application/json').send(report);
    } catch {
        return response.sendStatus(503);
    }
});
