const express = require('express');
const { mssql, getPool } = require('../db');

const router = express.Router();

// Template-based drafting, grounded strictly in the retrieved SOR item.
// This is the "retrieval + template" approach recommended in Development_Plan.md section 2:
// no open-ended LLM call yet (no provider confirmed), but the shape (source_refs, status,
// versioning) matches what an LLM-backed generator would need to plug into later.
function draftFromSorItem(sorItem, type) {
  const specRef = sorItem.additional_spec_ref ? ` (ref: ${sorItem.additional_spec_ref})` : '';
  if (type === 'concise') {
    return `${sorItem.item_no} — ${sorItem.description.split('.')[0]}. Unit: ${sorItem.unit}. Rate: Rs.${sorItem.completed_rate}/${sorItem.unit}${specRef}.`;
  }
  if (type === 'semi_detailed') {
    return `## ${sorItem.chapter || 'Item'} — ${sorItem.item_no}\n\n${sorItem.description}\n\n**Unit:** ${sorItem.unit}  **Rate (excl. GST):** Rs.${sorItem.completed_rate}${specRef}`;
  }
  // detailed
  return `## 1. Scope\nItem ${sorItem.item_no} (${sorItem.chapter || 'General'})\n\n## 2. Description of Work\n${sorItem.description}\n\n## 3. Applicable Standard / Cross-reference\n${sorItem.additional_spec_ref || 'Not specified in source SOR item.'}\n\n## 4. Measurement\nUnit: ${sorItem.unit}\n\n## 5. Rate Basis\nCompleted rate (excl. GST): Rs.${sorItem.completed_rate}\nLabour component: Rs.${sorItem.labour_rate || 'N/A'}\nMaterial + Equipment component (derived): Rs.${sorItem.completed_rate && sorItem.labour_rate ? (sorItem.completed_rate - sorItem.labour_rate).toFixed(2) : 'N/A'}`;
}

router.get('/:projectId', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('projectId', mssql.Int, req.params.projectId)
      .query('SELECT * FROM dbo.Specifications WHERE project_id = @projectId ORDER BY created_at DESC');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/generate', async (req, res) => {
  const { project_id, sor_item_id, type } = req.body;
  if (!project_id || !sor_item_id || !type) {
    return res.status(400).json({ error: 'project_id, sor_item_id and type are required' });
  }
  if (!['concise', 'semi_detailed', 'detailed'].includes(type)) {
    return res.status(400).json({ error: 'type must be concise | semi_detailed | detailed' });
  }

  const pool = await getPool();
  try {
    const sorResult = await pool.request()
      .input('id', mssql.Int, sor_item_id)
      .query('SELECT * FROM dbo.SOR_Items WHERE id = @id');
    const sorItem = sorResult.recordset[0];
    if (!sorItem) return res.status(404).json({ error: 'SOR item not found' });

    const content = draftFromSorItem(sorItem, type);
    const sourceRefs = JSON.stringify([
      { sor_item_id: sorItem.id, item_no: sorItem.item_no, additional_spec_ref: sorItem.additional_spec_ref }
    ]);

    const insertRequest = pool.request();
    insertRequest.input('project_id', mssql.Int, project_id);
    insertRequest.input('sor_item_id', mssql.Int, sor_item_id);
    insertRequest.input('type', mssql.NVarChar(20), type);
    insertRequest.input('status', mssql.NVarChar(20), 'generated');
    insertRequest.input('content', mssql.NVarChar(mssql.MAX), content);
    insertRequest.input('source_refs', mssql.NVarChar(mssql.MAX), sourceRefs);
    const result = await insertRequest.query(
      `INSERT INTO dbo.Specifications (project_id, sor_item_id, type, status, content, source_refs, generated_at)
       OUTPUT INSERTED.* VALUES (@project_id, @sor_item_id, @type, @status, @content, @source_refs, GETDATE())`
    );
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    // Persist the failure as its own row with status='error' rather than a fake spec,
    // per the robustness gap noted in Development_Plan.md section 2.
    try {
      const errorRequest = pool.request();
      errorRequest.input('project_id', mssql.Int, project_id);
      errorRequest.input('sor_item_id', mssql.Int, sor_item_id || null);
      errorRequest.input('type', mssql.NVarChar(20), type);
      errorRequest.input('status', mssql.NVarChar(20), 'error');
      errorRequest.input('content', mssql.NVarChar(mssql.MAX), `Error generating specification: ${err.message}`);
      await errorRequest.query(
        `INSERT INTO dbo.Specifications (project_id, sor_item_id, type, status, content)
         VALUES (@project_id, @sor_item_id, @type, @status, @content)`
      );
    } catch (_) { /* best-effort error logging */ }
    res.status(500).json({ error: err.message });
  }
});

// Manual edits bump the version rather than overwriting in place, so the generation
// history (and what an LLM originally produced vs. what an engineer changed) stays visible.
router.put('/:id', async (req, res) => {
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'content is required' });
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', mssql.Int, req.params.id)
      .input('content', mssql.NVarChar(mssql.MAX), content)
      .query(
        `UPDATE dbo.Specifications SET content=@content, version=version+1, status='approved'
         OUTPUT INSERTED.* WHERE id=@id`
      );
    if (!result.recordset[0]) return res.status(404).json({ error: 'Specification not found' });
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
