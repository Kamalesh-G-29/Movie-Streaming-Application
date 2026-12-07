const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Session = require('../models/Session');
const auth = require('../middleware/auth');

const router = express.Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ensureDatabase(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Authentication database is currently unavailable',
    });
    return false;
  }
  return true;
}

function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (!secret || secret === 'replace-with-a-long-random-secret') {
    throw new Error('JWT_SECRET is not configured');
  }
  return secret;
}

// ─── REGISTER ──────────────────────────────────────────────
router.post('/register', async (req, res, next) => {
  if (!ensureDatabase(res)) return;
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim();

    if (!email || !password || !name) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email, password, and name',
      });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }
    if (password.length < 5 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 5 and 128 characters',
      });
    }
    if (name.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Name must be 100 characters or fewer',
      });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'Email already registered',
      });
    }

    const user = new User({ email, password, name });
    await user.save();

    return res.status(201).json({
      success: true,
      message: 'User created successfully',
    });
  } catch (err) {
    return next(err);
  }
});

// ─── LOGIN ──────────────────────────────────────────────────
router.post('/login', async (req, res, next) => {
  if (!ensureDatabase(res)) return;
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password',
      });
    }

    const user = await User.findOne({ email });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
      });
    }

    const session = await Session.create({
      userId: user._id,
      device: (req.get('user-agent') || 'unknown').slice(0, 200),
    });
    user.lastLogin = session.loginTime;
    await user.save();

    const token = jwt.sign(
      { id: user._id, sessionId: session._id },
      getJwtSecret(),
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      token,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// ─── LOGOUT (Protected) ───────────────────────────────────
router.post('/logout', auth, async (req, res, next) => {
  try {
    const session = await Session.findOne({
      _id: req.sessionId,
      userId: req.user._id,
      active: true,
    });
    if (session) {
      const logoutTime = new Date();
      session.logoutTime = logoutTime;
      session.duration = Math.max(0, Math.floor((logoutTime - session.loginTime) / 1000));
      session.active = false;
      await session.save();
    }
    return res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    return next(err);
  }
});

// ─── GET CURRENT USER (Protected) ─────────────────────────
router.get('/me', auth, (req, res) => {
  res.json({
    success: true,
    user: req.user,
  });
});

module.exports = router;
