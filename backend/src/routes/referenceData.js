const express = require('express');
const { mssql, getPool } = require('../db');

const router = express.Router();

router.get('/sources', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT * FROM dbo.SORSources ORDER BY name');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/sources', async (req, res) => {
  const { code, name, authority, region, effective_from, effective_to } = req.body;
  if (!code || !name) return res.status(400).json({ error: 'code and name are required' });
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('code', mssql.NVarChar(50), code);
    request.input('name', mssql.NVarChar(256), name);
    request.input('authority', mssql.NVarChar(128), authority || null);
    request.input('region', mssql.NVarChar(128), region || null);
    request.input('effective_from', mssql.Date, effective_from || null);
    request.input('effective_to', mssql.Date, effective_to || null);
    const result = await request.query(
      `INSERT INTO dbo.SORSources (code, name, authority, region, effective_from, effective_to)
       OUTPUT INSERTED.* VALUES (@code, @name, @authority, @region, @effective_from, @effective_to)`
    );
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'A source with this code already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

const sorColumns = ['source_id', 'chapter', 'item_no', 'analysis_ref', 'description', 'additional_spec_ref', 'unit', 'completed_rate', 'labour_rate', 'effective_year', 'is_active'];

router.get('/sor', async (req, res) => {
  const { source, chapter, q } = req.query;
  try {
    const pool = await getPool();
    const request = pool.request();
    // No TOP cap — consistent with every other reference table, and the frontend already
    // paginates client-side. A silent cap here would hide real data once a source grows
    // past it (as CPWD DSR 2023's 5,382 items did).
    let query = 'SELECT * FROM dbo.SOR_Items WHERE 1=1';
    if (source) { query += ' AND source_id = @source'; request.input('source', mssql.Int, source); }
    if (chapter) { query += ' AND chapter = @chapter'; request.input('chapter', mssql.NVarChar(128), chapter); }
    if (q) { query += ' AND (description LIKE @q OR item_no LIKE @q)'; request.input('q', mssql.NVarChar(256), `%${q}%`); }
    query += ' ORDER BY chapter, item_no';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/sor', async (req, res) => {
  const { source_id, chapter, item_no, analysis_ref, description, additional_spec_ref, unit, completed_rate, labour_rate, effective_year, is_active } = req.body;
  if (!source_id || !item_no || !description) {
    return res.status(400).json({ error: 'source_id, item_no and description are required' });
  }
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('source_id', mssql.Int, source_id);
    request.input('chapter', mssql.NVarChar(128), chapter || null);
    request.input('item_no', mssql.NVarChar(50), item_no);
    request.input('analysis_ref', mssql.NVarChar(50), analysis_ref || null);
    request.input('description', mssql.NVarChar(mssql.MAX), description);
    request.input('additional_spec_ref', mssql.NVarChar(256), additional_spec_ref || null);
    request.input('unit', mssql.NVarChar(50), unit || null);
    request.input('completed_rate', mssql.Decimal(18, 2), completed_rate || null);
    request.input('labour_rate', mssql.Decimal(18, 2), labour_rate || null);
    request.input('effective_year', mssql.NVarChar(20), effective_year || null);
    request.input('is_active', mssql.Bit, is_active === undefined ? 1 : !!is_active);
    request.input('created_by', mssql.Int, req.user.id);
    const result = await request.query(
      `INSERT INTO dbo.SOR_Items (source_id, chapter, item_no, analysis_ref, description, additional_spec_ref, unit, completed_rate, labour_rate, effective_year, is_active, created_by)
       OUTPUT INSERTED.*
       VALUES (@source_id, @chapter, @item_no, @analysis_ref, @description, @additional_spec_ref, @unit, @completed_rate, @labour_rate, @effective_year, @is_active, @created_by)`
    );
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/sor/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('id', mssql.Int, req.params.id);
    const present = sorColumns.filter((c) => req.body[c] !== undefined);
    if (present.length === 0) return res.status(400).json({ error: 'No valid fields supplied' });
    present.forEach((c) => {
      if (c === 'is_active') request.input(c, mssql.Bit, !!req.body[c]);
      else request.input(c, req.body[c]);
    });
    request.input('updated_by', mssql.Int, req.user.id);
    const setClause = present.map((c) => `${c}=@${c}`).join(', ') + ', updated_by=@updated_by, updated_at=GETDATE()';
    const result = await request.query(`UPDATE dbo.SOR_Items SET ${setClause} OUTPUT INSERTED.* WHERE id=@id`);
    if (!result.recordset[0]) return res.status(404).json({ error: 'SOR item not found' });
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/sor/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request().input('id', mssql.Int, req.params.id).query('DELETE FROM dbo.SOR_Items WHERE id = @id');
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generic CRUD for the simple lookup tables shown in the Reference Data screen.
// Every table carries is_active so inactive records can be excluded from computation
// (see rateEngine consumers) without losing the historical row.
const simpleTables = {
  materials: { table: 'Materials', columns: ['source_id', 'name', 'unit', 'basic_rate', 'excludes_gst', 'effective_year', 'is_active'] },
  labour: { table: 'LabourConstants', columns: ['source_id', 'category', 'unit_productivity', 'rate', 'is_active'] },
  equipment: { table: 'EquipmentConstants', columns: ['source_id', 'name', 'hourly_rate', 'productivity', 'is_active'] },
  'floor-lift': { table: 'FloorLiftRules', columns: ['source_id', 'floor_number', 'percent_increase', 'is_se_discretionary', 'is_active'] },
  'transport-bands': { table: 'TransportBands', columns: ['source_id', 'material_type', 'distance_km', 'rate', 'statement_ref', 'is_active'] },
  'area-premiums': { table: 'AreaCategoryPremiums', columns: ['source_id', 'category_name', 'percent_increase', 'is_active'] }
};

const bitColumns = new Set(['excludes_gst', 'is_se_discretionary', 'is_active']);

for (const [path, { table, columns }] of Object.entries(simpleTables)) {
  router.get(`/${path}`, async (req, res) => {
    try {
      const pool = await getPool();
      const source = req.query.source;
      const request = pool.request();
      let query = `SELECT * FROM dbo.${table}`;
      if (source) { query += ' WHERE source_id = @source'; request.input('source', mssql.Int, source); }
      const result = await request.query(query);
      res.json(result.recordset);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post(`/${path}`, async (req, res) => {
    try {
      const pool = await getPool();
      const request = pool.request();
      const present = columns.filter((c) => req.body[c] !== undefined);
      if (present.length === 0) return res.status(400).json({ error: 'No valid fields supplied' });
      present.forEach((c) => {
        if (bitColumns.has(c)) request.input(c, mssql.Bit, !!req.body[c]);
        else request.input(c, req.body[c]);
      });
      request.input('created_by', mssql.Int, req.user.id);
      const query = `INSERT INTO dbo.${table} (${present.join(', ')}, created_by) OUTPUT INSERTED.* VALUES (${present.map((c) => '@' + c).join(', ')}, @created_by)`;
      const result = await request.query(query);
      res.status(201).json(result.recordset[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put(`/${path}/:id`, async (req, res) => {
    try {
      const pool = await getPool();
      const request = pool.request();
      request.input('id', mssql.Int, req.params.id);
      const present = columns.filter((c) => req.body[c] !== undefined);
      if (present.length === 0) return res.status(400).json({ error: 'No valid fields supplied' });
      present.forEach((c) => {
        if (bitColumns.has(c)) request.input(c, mssql.Bit, !!req.body[c]);
        else request.input(c, req.body[c]);
      });
      request.input('updated_by', mssql.Int, req.user.id);
      const setClause = present.map((c) => `${c}=@${c}`).join(', ') + ', updated_by=@updated_by, updated_at=GETDATE()';
      const result = await request.query(`UPDATE dbo.${table} SET ${setClause} OUTPUT INSERTED.* WHERE id=@id`);
      if (!result.recordset[0]) return res.status(404).json({ error: 'Record not found' });
      res.json(result.recordset[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete(`/${path}/:id`, async (req, res) => {
    try {
      const pool = await getPool();
      await pool.request().input('id', mssql.Int, req.params.id).query(`DELETE FROM dbo.${table} WHERE id = @id`);
      res.status(204).send();
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}

module.exports = router;
