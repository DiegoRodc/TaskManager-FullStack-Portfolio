/**
 * Task Manager API server (Node.js + Express).
 *
 * Runs behind a hosting provider's HTTPS proxy in production (e.g. Render), or
 * serves HTTPS itself with Let's Encrypt certificates when PROTOCOL=https.
 */

// Load variables from .env into process.env (local development only; hosting
// providers inject environment variables directly).
require('dotenv').config();

process.env.COOKIE_NAME = process.env.COOKIE_NAME || 'tm_session';

const use_https = process.env.PROTOCOL == 'https';
if (!use_https && process.env.PROTOCOL != 'http') {
	console.error(`Invalid PROTOCOL value: ${process.env.PROTOCOL}`);
	process.exit(-1);
}

const port = parseInt(process.env.PORT, 10);
if (!port) {
	console.error(`Invalid PORT value: ${process.env.PORT}`);
	process.exit(-1);
}

// Session cookies are signed with this secret. A short or guessable secret
// would let anyone forge a session, so refuse to start without a strong one.
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
	console.error('SESSION_SECRET must be set and at least 32 characters long.');
	console.error("Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"");
	process.exit(-1);
}

/* === Connect to MongoDB === */

const mongoose = require('mongoose');
const connectString = process.env.MONGODB_CONNECTION_STRING;
if (connectString) {
	mongoose.connect(connectString)
		.then(() => console.log(`MongoDB connected (database: ${mongoose.connection.name}).`))
		.catch((err) => console.error(`MongoDB error: ${err.message}. Check your connection string.`));
}
else {
	console.error('MONGODB_CONNECTION_STRING is not set. Database not connected.');
}

/* === Create and configure the Express application === */

const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');

const app = express();

// Behind a hosting proxy (Render, Cloudflare, etc.) the TLS connection ends at
// the proxy. Trusting the proxy hops lets Express see the real protocol (needed
// for Secure cookies) and the real client IP (needed for rate limiting).
if (process.env.TRUST_PROXY) {
	app.set('trust proxy', parseInt(process.env.TRUST_PROXY, 10) || 1);
}

app.disable('x-powered-by');

// Security headers. This server only returns JSON and redirects, so it can use
// a very strict Content-Security-Policy.
app.use(helmet({
	contentSecurityPolicy: {
		useDefaults: false,
		directives: {
			defaultSrc: ["'none'"],
			frameAncestors: ["'none'"],
			baseUri: ["'none'"],
			formAction: ["'none'"]
		}
	},
	crossOriginResourcePolicy: { policy: 'same-site' }
}));

app.use(cookieParser());
app.use(express.json({ limit: '10kb' })); // Tasks are tiny; reject oversized bodies.

/* === Passport authentication === */

const passport = require('passport');

// The whole user object lives in the signed session cookie.
passport.serializeUser((user, cb) => cb(null, user));
passport.deserializeUser((user, cb) => cb(null, user));

app.use(passport.initialize());

/* === CORS for the separately hosted Vue frontend === */

const corsOrigin = process.env.CORS_CLIENT_ORIGIN;
if (corsOrigin) {
	const cors = require('cors');
	app.use(cors({
		origin: corsOrigin,
		credentials: true
	}));
	console.log('Accepting cross-origin requests from: ' + corsOrigin);
}

/* === Session cookie === */

// SameSite=Lax blocks cross-site request forgery: the cookie is only sent on
// requests from the same site (e.g. tasks.diego-orozco.com -> api.diego-orozco.com)
// and on top-level navigations such as the Google OAuth callback.
// Only use COOKIE_SAMESITE=none if the frontend and API are on unrelated domains.
const sameSite = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
const secureCookies = use_https || process.env.COOKIE_SECURE === 'true' || sameSite === 'none';
const cookieOptions = { sameSite, secure: secureCookies, httpOnly: true };

const session = require('session-cookie');
app.use(session({
	name: process.env.COOKIE_NAME,
	secret: process.env.SESSION_SECRET,
	maxAge: 1000 * 60 * 60 * 24 * 7, // One week
	cookie: cookieOptions
}));

app.use(passport.session());

/* === Routes === */

app.use(require('./app'));

// Last-resort error handler: log details server-side, never leak them.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
	if (err.type === 'entity.too.large') return res.status(413).send('Request body too large.');
	if (err.type === 'entity.parse.failed') return res.status(400).send('Invalid JSON.');
	console.error('Unhandled error:', err);
	res.status(500).send('Something went wrong.');
});

/* === Start the HTTP(S) server === */

let server;
if (use_https) {
	const https = require('https');
	const fs = require('fs');
	const prefix = `/etc/letsencrypt/live/${process.env.DOMAIN}/`;
	if (!fs.existsSync(prefix + 'privkey.pem') || !fs.existsSync(prefix + 'fullchain.pem')) {
		console.error(`HTTPS PROTOCOL specified but no certificate found in '${prefix}'.`);
		process.exit(-1);
	}

	const options = {
		key: fs.readFileSync(prefix + 'privkey.pem'),
		cert: fs.readFileSync(prefix + 'fullchain.pem')
	};
	server = https.createServer(options, app);
}
else {
	const http = require('http');
	server = http.createServer(app);
}

server.on('listening', () => {
	console.log(`Listening on port ${server.address().port}`);
});

server.on('error', (error) => {
	if (error.syscall !== 'listen') {
		throw error;
	}

	switch (error.code) {
		case 'EACCES':
			console.error(`Port ${port} requires elevated privileges`);
			process.exit(1);
		case 'EADDRINUSE':
			console.error(`Port ${port} is already in use`);
			process.exit(1);
		default:
			throw error;
	}
});

server.listen(port);
