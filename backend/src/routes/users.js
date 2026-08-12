const express = require('express');
const bcrypt = require('bcryptjs');
const { mssql, getPool } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// All user-management operations require an authenticated Admin (per requirement:
// "On Login Admin User is allowed to create new users [CRUD operations]").
router.use(requireAuth, requireAdmin);

function toPublicUser(u) {
  const { password_hash, ...rest } = u;
  return rest;
}

// Explicit pre-check on the mobile/email combination, so a duplicate reports which
// field(s) collided and with whom — the DB's UNIQUE constraints remain as a defense-in-depth
// fallback (see catch blocks below) in case of a race between this check and the insert.
async function findDuplicate(pool, { mobile_number, email, excludeId }) {
  const request = pool.request();
  request.input('mobile_number', mssql.NVarChar(20), mobile_number);
  request.input('email', mssql.NVarChar(256), email);
  request.input('excludeId', mssql.Int, excludeId || 0);
  const result = await request.query(
    `SELECT id, user_name, mobile_number, email FROM dbo.Users
     WHERE (mobile_number = @mobile_number OR email = @email) AND id <> @excludeId`
  );
  if (result.recordset.length === 0) return null;

  const mobileMatch = result.recordset.find((u) => u.mobile_number === mobile_number);
  const emailMatch = result.recordset.find((u) => u.email === email);
  if (mobileMatch && emailMatch) {
    return `This mobile number and email are both already registered to ${mobileMatch.user_name === emailMatch.user_name ? mobileMatch.user_name : 'existing users'}.`;
  }
  if (mobileMatch) return `This mobile number is already registered to ${mobileMatch.user_name}.`;
  return `This email is already registered to ${emailMatch.user_name}.`;
}

router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT * FROM dbo.Users ORDER BY created_at DESC');
    res.json(result.recordset.map(toPublicUser));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().input('id', mssql.Int, req.params.id).query('SELECT * FROM dbo.Users WHERE id = @id');
    const user = result.recordset[0];
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(toPublicUser(user));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { user_name, mobile_number, email, password, is_active, role } = req.body;
  if (!user_name || !mobile_number || !email || !password) {
    return res.status(400).json({ error: 'user_name, mobile_number, email and password are required' });
  }
  try {
    const pool = await getPool();

    const duplicateMessage = await findDuplicate(pool, { mobile_number, email });
    if (duplicateMessage) return res.status(409).json({ error: duplicateMessage });

    const password_hash = await bcrypt.hash(password, 10);
    const request = pool.request();
    request.input('user_name', mssql.NVarChar(256), user_name);
    request.input('mobile_number', mssql.NVarChar(20), mobile_number);
    request.input('email', mssql.NVarChar(256), email);
    request.input('password_hash', mssql.NVarChar(256), password_hash);
    request.input('is_active', mssql.Bit, is_active === undefined ? 1 : !!is_active);
    request.input('role', mssql.NVarChar(50), role || 'User');
    const result = await request.query(
      `INSERT INTO dbo.Users (user_name, mobile_number, email, password_hash, is_active, role)
       OUTPUT INSERTED.* VALUES (@user_name, @mobile_number, @email, @password_hash, @is_active, @role)`
    );
    res.status(201).json(toPublicUser(result.recordset[0]));
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'A user with this email or mobile number already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  const { user_name, mobile_number, email, password, is_active, role } = req.body;
  try {
    const pool = await getPool();

    const duplicateMessage = await findDuplicate(pool, { mobile_number, email, excludeId: Number(req.params.id) });
    if (duplicateMessage) return res.status(409).json({ error: duplicateMessage });

    const request = pool.request();
    request.input('id', mssql.Int, req.params.id);
    request.input('user_name', mssql.NVarChar(256), user_name);
    request.input('mobile_number', mssql.NVarChar(20), mobile_number);
    request.input('email', mssql.NVarChar(256), email);
    request.input('is_active', mssql.Bit, !!is_active);
    request.input('role', mssql.NVarChar(50), role || 'User');

    let query = `UPDATE dbo.Users SET user_name=@user_name, mobile_number=@mobile_number, email=@email,
                 is_active=@is_active, role=@role`;
    if (password) {
      request.input('password_hash', mssql.NVarChar(256), await bcrypt.hash(password, 10));
      query += ', password_hash=@password_hash';
    }
    query += ' OUTPUT INSERTED.* WHERE id=@id';

    const result = await request.query(query);
    if (!result.recordset[0]) return res.status(404).json({ error: 'User not found' });
    res.json(toPublicUser(result.recordset[0]));
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'A user with this email or mobile number already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  if (Number(req.params.id) === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }
  try {
    const pool = await getPool();
    await pool.request().input('id', mssql.Int, req.params.id).query('DELETE FROM dbo.Users WHERE id = @id');
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
