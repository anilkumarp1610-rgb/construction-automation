const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { mssql, getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function toPublicUser(u) {
  const { password_hash, ...rest } = u;
  return rest;
}

// Login by email OR mobile number (client decides which they typed; we match either column).
router.post('/login', async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password) {
    return res.status(400).json({ error: 'identifier (email or mobile number) and password are required' });
  }
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('identifier', mssql.NVarChar(256), identifier)
      .query('SELECT * FROM dbo.Users WHERE email = @identifier OR mobile_number = @identifier');
    const user = result.recordset[0];
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    if (!user.is_active) return res.status(403).json({ error: 'Account is inactive' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, user_name: user.user_name },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );
    res.json({ token, user: toPublicUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', mssql.Int, req.user.id)
      .query('SELECT * FROM dbo.Users WHERE id = @id');
    const user = result.recordset[0];
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(toPublicUser(user));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
