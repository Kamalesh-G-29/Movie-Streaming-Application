const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Update profile
router.put('/profile', auth, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!name || !email) {
      return res.status(400).json({ success: false, message: 'Name and email required' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: 'Valid email required' });
    }
    if (name.length > 100) {
      return res.status(400).json({ success: false, message: 'Name must be 100 characters or fewer' });
    }
    const existing = await User.findOne({ email, _id: { $ne: req.user._id } });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email already in use' });
    }
    req.user.name = name;
    req.user.email = email;
    await req.user.save();
    return res.json({
      success: true,
      user: { id: req.user._id, email: req.user.email, name: req.user.name },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
