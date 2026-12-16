/*
 * Sign-in routes: Google OAuth and a temporary demo account.
 * Redirect destinations are restricted to the configured frontend origin to
 * prevent open-redirect attacks.
 */
const crypto = require('crypto');
const router = require('express').Router();
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const Task = require('../models/taskModel');

const returnToCookieName = 'authReturnTo';
const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const demoEnabled = process.env.DEMO_ENABLED === 'true';
const DEMO_HOURS = 24;

if (googleEnabled) {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    // Absolute URL in production (must match Google Cloud Console exactly);
    // a relative path works for local development.
    callbackURL: process.env.GOOGLE_CALLBACK_URL || '/api/v1/auth/google/callback'
  }, (accessToken, refreshToken, profile, cb) => {
    const user = {
      id: profile.id,
      userName: profile.displayName || '',
      email: (profile.emails && profile.emails[0] && profile.emails[0].value) || '',
      PhotoURL: (profile.photos && profile.photos[0] && profile.photos[0].value) || ''
    };
    cb(null, user);
  }));
}
else {
  console.warn('Google sign-in disabled: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set.');
}

/**
 * Only allow absolute redirects to the configured frontend origin. If there
 * is no configured origin, allow same-site relative paths only.
 */
function safeReturnTo(candidate) {
  if (typeof candidate !== 'string' || !candidate.trim()) return null;

  const configuredOrigin = process.env.CORS_CLIENT_ORIGIN;
  if (!configuredOrigin) {
    return candidate.startsWith('/') && !candidate.startsWith('//')
      ? candidate
      : null;
  }

  try {
    const allowed = new URL(configuredOrigin);
    const target = new URL(candidate, allowed);
    if (target.origin !== allowed.origin) return null;
    return target.href;
  } catch {
    return null;
  }
}

/** Which sign-in methods this server offers (used by the login page). */
router.get('/methods', (req, res) => {
  res.json({ google: googleEnabled, demo: demoEnabled });
});

/**
 * Demo sign-in: every visitor gets their own private, temporary account
 * pre-filled with sample tasks. Nothing is shared between visitors, and
 * MongoDB deletes the tasks automatically after DEMO_HOURS.
 * POST (not GET) so link previews, crawlers and other sites can't trigger it.
 */
// Each demo sign-in writes 5 tasks, so cap how many one IP can create.
const { rateLimit } = require('express-rate-limit');
const demoLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Too many demo sessions from this network. Please try again later.'
});

router.post('/demo', demoLimiter, async (req, res, next) => {
  if (!demoEnabled) return res.sendStatus(404);

  try {
    const expiresAt = new Date(Date.now() + DEMO_HOURS * 60 * 60 * 1000);
    const user = {
      id: `demo-${crypto.randomUUID()}`,
      userName: 'Demo User',
      email: '',
      PhotoURL: '',
      demoExpiresAt: expiresAt.getTime()
    };

    const day = (offset) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return d.toISOString().slice(0, 10);
    };
    await Task.insertMany([
      { text: 'Review security headers on portfolio site', date: day(-1), done: true },
      { text: 'Prepare for networking interview', date: day(0), done: false },
      { text: 'Finish SOC dashboard demo video', date: day(1), done: false },
      { text: 'Study for Security+ exam', date: day(3), done: false },
      { text: 'Update resume with new projects', date: day(5), done: false }
    ].map((t) => ({ ...t, userId: user.id, expiresAt })));

    req.login(user, (err) => {
      if (err) return next(err);
      return res.status(201).json({ message: 'Demo session started.', expiresAt });
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/google', (req, res, next) => {
  if (!googleEnabled) return res.sendStatus(404);
  const returnTo = safeReturnTo(req.query.returnTo);
  if (returnTo) {
    res.cookie(returnToCookieName, returnTo, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: 10 * 60 * 1000
    });
  }
  else res.clearCookie(returnToCookieName);
  next();
}, passport.authenticate('google', {
  scope: [
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile'
  ]
}));

router.get('/google/callback',
  (req, res, next) => (googleEnabled ? next() : res.sendStatus(404)),
  passport.authenticate('google', {
    failureRedirect: process.env.CORS_CLIENT_ORIGIN
      ? `${process.env.CORS_CLIENT_ORIGIN}/login`
      : '/'
  }),
  (req, res) => {
    const returnTo = safeReturnTo(req.cookies[returnToCookieName]) ||
      process.env.CORS_CLIENT_ORIGIN || '/';
    res.clearCookie(returnToCookieName);
    res.redirect(returnTo);
  }
);

function logout(req, res) {
  req.logout((err) => {
    if (err) {
      console.error('Logout failed:', err);
      return res.status(500).json({ message: 'Could not log out.' });
    }

    return res.json({ message: 'Logged out.' });
  });
}

// POST only: a GET logout lets any other website log users out with a link
// or image tag (logout CSRF).
router.post('/logout', logout);

module.exports = router;
