/*
 * Shared security helpers: rate limiting keyed on the real client IP, and a
 * same-origin check for state-changing requests (CSRF defence in depth).
 */
const net = require('net');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// When the API sits behind Cloudflare, every request reaches Express from a
// rotating set of proxy IPs, so req.ip is not the visitor. Cloudflare puts the
// visitor's IP in CF-Connecting-IP and rejects requests that try to set it
// themselves. Enable it with CLIENT_IP_HEADER=cf-connecting-ip.
//
// The API is also reachable directly on its onrender.com address, which skips
// Cloudflare, so a caller there could send a fake CF-Connecting-IP on every
// request to dodge the rate limits. The header is therefore only trusted when
// the request itself came from one of Cloudflare's published addresses
// (https://www.cloudflare.com/ips/); anything else is keyed on req.ip.
const clientIpHeader = (process.env.CLIENT_IP_HEADER || '').toLowerCase();

const CLOUDFLARE_RANGES = [
	'173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
	'141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
	'197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
	'104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
	'2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
	'2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32'
];
const cloudflare = new net.BlockList();
for (const range of CLOUDFLARE_RANGES) {
	const [address, prefix] = range.split('/');
	cloudflare.addSubnet(address, Number(prefix), net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

function fromCloudflare(ip) {
	const plain = String(ip || '').replace(/^::ffff:/i, '');
	const type = net.isIP(plain);
	return type !== 0 && cloudflare.check(plain, type === 6 ? 'ipv6' : 'ipv4');
}

function clientIp(req) {
	if (clientIpHeader && fromCloudflare(req.ip)) {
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

module.exports = { limit, requireSameOrigin, clientIp, fromCloudflare };
