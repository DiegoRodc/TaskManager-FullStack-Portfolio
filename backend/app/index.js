/*
 * Routes for the Task Manager API, with authentication and rate limiting.
 */
const express = require('express');
const router = express.Router();
const { rateLimit } = require('express-rate-limit');

/** Require a signed-in user (Google or unexpired demo) before calling the route. */
function authenticate(req, res, next) {
	if (!req.user) return res.sendStatus(401);
	if (req.user.demoExpiresAt && req.user.demoExpiresAt < Date.now()) {
		// Demo data has been deleted by now; end the demo session.
		return req.logout(() => res.sendStatus(401));
	}
	next();
}

const limit = (windowMinutes, max, message) => rateLimit({
	windowMs: windowMinutes * 60 * 1000,
	limit: max,
	standardHeaders: 'draft-8',
	legacyHeaders: false,
	message
});

// Generous overall limit per IP, so normal use is never affected.
const apiLimiter = limit(15, 600, 'Too many requests. Please try again later.');
// Sign-in endpoints: stop automated abuse of OAuth and demo-account creation.
const authLimiter = limit(15, 30, 'Too many sign-in attempts. Please try again later.');
// Writes: creating, editing and deleting tasks.
const writeLimiter = (req, res, next) =>
	req.method === 'GET' ? next() : writeLimiterInner(req, res, next);
const writeLimiterInner = limit(1, 60, 'You are making changes too quickly. Please slow down.');

router.use('/api', apiLimiter);

router.use('/api/v1/auth', authLimiter, require('./routes/auth'));
router.use('/api/v1/status', require('./routes/status'));
router.use('/api/v1/tasks', authenticate, writeLimiter, require('./routes/tasks'));
router.use('/api/v1/user', authenticate, require('./routes/user'));

module.exports = router;
