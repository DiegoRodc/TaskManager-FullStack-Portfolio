/*
 * Shared security helpers: rate limiting keyed on the real client IP, and a
 * same-origin check for state-changing requests (CSRF defence in depth).
 */
const net = require('net');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// When the API sits behind Cloudflare, every request reaches Express from a
// rotating set of proxy IPs, so req.ip is not the visitor. Cloudflare puts the
// visitor's IP in CF-Connecting-IP and rejects requests that try to set it
// themselves. Only enable this (CLIENT_IP_HEADER=cf-connecting-ip) when every
// request really passes through Cloudflare; otherwise anyone could spoof it.
const clientIpHeader = (process.env.CLIENT_IP_HEADER || '').toLowerCase();

function clientIp(req) {
	if (clientIpHeader) {
		const value = String(req.headers[clientIpHeader] || '').trim();
		if (net.isIP(value)) return value;
	}
	return req.ip;
}

/** A rate limiter whose key is the visitor's IP (IPv6 grouped by /56). */
const limit = (windowMinutes, max, message) => rateLimit({
	windowMs: windowMinutes * 60 * 1000,
	limit: max,
	standardHeaders: 'draft-8',
	legacyHeaders: false,
	keyGenerator: (req) => ipKeyGenerator(clientIp(req)),
	message
});

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Reject state-changing requests that a browser sent from another site.
 * SameSite=Lax cookies already stop most CSRF, but they do not stop:
 *  - login CSRF: another site auto-submitting a form to /auth/demo, which
 *    silently swaps the visitor's session for a demo one;
 *  - requests from sibling subdomains, which count as "same site".
 * Browsers always send Origin on cross-origin POST/PUT/DELETE, so requiring it
 * to match the frontend closes both. Requests with no Origin (curl, server to
 * server) carry no victim cookies and are allowed through.
 */
function requireSameOrigin(req, res, next) {
	if (SAFE_METHODS.has(req.method)) return next();

	const allowed = process.env.CORS_CLIENT_ORIGIN;
	const origin = req.get('origin');
	if (origin) {
		if (origin === allowed) return next();
		// Same-origin requests (no separate frontend configured) are fine too.
		if (!allowed && origin === `${req.protocol}://${req.get('host')}`) return next();
		return res.status(403).send('Cross-site request blocked.');
	}

	// No Origin header: fall back to Fetch Metadata where the browser sends it.
	const site = req.get('sec-fetch-site');
	if (site && site !== 'same-origin' && site !== 'same-site' && site !== 'none') {
		return res.status(403).send('Cross-site request blocked.');
	}
	return next();
}

module.exports = { limit, requireSameOrigin, clientIp };
