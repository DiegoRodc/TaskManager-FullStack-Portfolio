/*
 * Health check used by the hosting provider and the frontend's
 * "waking up the server" screen. Reveals nothing about users or sessions.
 */
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');

router.get('/', (req, res) => {
	const dbConnected = mongoose.connection.readyState === 1;
	res.status(dbConnected ? 200 : 503).json({
		status: dbConnected ? 'ok' : 'degraded',
		database: dbConnected ? 'connected' : 'not connected',
		demo: process.env.DEMO_ENABLED === 'true',
		// TEMPORARY diagnostic (yes/no only, no addresses); remove after checking.
		diag: {
			clientIpHeaderSet: Boolean(process.env.CLIENT_IP_HEADER),
			cfHeaderPresent: Boolean(req.headers['cf-connecting-ip']),
			proxyIsCloudflare: require('../security').fromCloudflare(req.ip),
			proxyIsPrivate: /^(::ffff:)?(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|127\.)|^(fc|fd)/i.test(String(req.ip)),
			xffHops: String(req.headers['x-forwarded-for'] || '').split(',').filter(Boolean).length,
			hopBeforeIsCloudflare: (() => {
				const hops = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
				return require('../security').fromCloudflare(hops[hops.length - 2]);
			})()
		}
	});
});

module.exports = router;
