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
		demo: process.env.DEMO_ENABLED === 'true'
	});
});

module.exports = router;
