const express = require('express');
const { mssql, getPool } = require('../db');

const router = express.Router();

const PROJECT_STATUSES = ['active', 'inactive', 'deleted'];

function toStatusFlags(status) {
  if (status === 'deleted') return { is_active: false, is_deleted: true };
  if (status === 'inactive') return { is_active: false, is_deleted: false };
  return { is_active: true, is_deleted: false };
}

function toStatusLabel(row) {
  if (row.is_deleted) return 'deleted';
  return row.is_active ? 'active' : 'inactive';
}

// Every create/update/status-change on a project is logged here with a before/after
// snapshot, independent of the transaction's success being reflected elsewhere —
// Projects itself only ever shows current state, this table answers "who changed what, when".
async function insertHistory(transaction, { projectId, action, changedBy, oldValues, newValues }) {
  const request = new mssql.Request(transaction);
  request.input('project_id', mssql.Int, projectId);
  request.input('action', mssql.NVarChar(20), action);
  request.input('changed_by', mssql.Int, changedBy || null);
  request.input('old_values', mssql.NVarChar(mssql.MAX), oldValues ? JSON.stringify(oldValues) : null);
  request.input('new_values', mssql.NVarChar(mssql.MAX), newValues ? JSON.stringify(newValues) : null);
  await request.query(
    `INSERT INTO dbo.ProjectsHistory (project_id, action, changed_by, old_values, new_values)
     VALUES (@project_id, @action, @changed_by, @old_values, @new_values)`
  );
}

router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      `SELECT id, name, project_type, location, area_category, sor_source_id, description,
              is_active, is_deleted, created_by, created_at
       FROM dbo.Projects ORDER BY created_at DESC`
    );
    res.json(result.recordset.map((p) => ({ ...p, status: toStatusLabel(p) })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const projectResult = await pool.request()
      .input('id', mssql.Int, req.params.id)
      .query('SELECT * FROM dbo.Projects WHERE id = @id');
    const project = projectResult.recordset[0];
    if (!project) return res.status(404).json({ error: 'Project not found' });
    project.status = toStatusLabel(project);

    const wingsResult = await pool.request()
      .input('projectId', mssql.Int, req.params.id)
      .query('SELECT * FROM dbo.ProjectWings WHERE project_id = @projectId');
    const wings = wingsResult.recordset;

    for (const wing of wings) {
      const floorsResult = await pool.request()
        .input('wingId', mssql.Int, wing.id)
        .query('SELECT * FROM dbo.ProjectFloors WHERE wing_id = @wingId ORDER BY floor_number');
      wing.floors = floorsResult.recordset;
    }

    res.json({ ...project, wings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/history', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', mssql.Int, req.params.id)
      .query(
        `SELECT h.*, u.user_name AS changed_by_name
         FROM dbo.ProjectsHistory h
         LEFT JOIN dbo.Users u ON u.id = h.changed_by
         WHERE h.project_id = @id
         ORDER BY h.changed_at DESC`
      );
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { name, project_type, location, area_category, sor_source_id, description, wings, is_active } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });

  const pool = await getPool();
  const transaction = new mssql.Transaction(pool);
  try {
    await transaction.begin();

    const projectRequest = new mssql.Request(transaction);
    projectRequest.input('name', mssql.NVarChar(256), name);
    projectRequest.input('project_type', mssql.NVarChar(50), project_type || null);
    projectRequest.input('location', mssql.NVarChar(256), location || null);
    projectRequest.input('area_category', mssql.NVarChar(100), area_category || null);
    projectRequest.input('sor_source_id', mssql.Int, sor_source_id || null);
    projectRequest.input('description', mssql.NVarChar(mssql.MAX), description || null);
    projectRequest.input('created_by', mssql.Int, req.user.id);
    projectRequest.input('is_active', mssql.Bit, is_active === undefined ? true : !!is_active);
    const projectResult = await projectRequest.query(
      `INSERT INTO dbo.Projects (name, project_type, location, area_category, sor_source_id, description, created_by, is_active)
       OUTPUT INSERTED.* VALUES (@name, @project_type, @location, @area_category, @sor_source_id, @description, @created_by, @is_active)`
    );
    const project = projectResult.recordset[0];
    project.status = toStatusLabel(project);
    project.wings = [];

    await insertHistory(transaction, {
      projectId: project.id,
      action: 'created',
      changedBy: req.user.id,
      oldValues: null,
      newValues: project
    });

    if (Array.isArray(wings)) {
      for (const wing of wings) {
        const wingRequest = new mssql.Request(transaction);
        wingRequest.input('project_id', mssql.Int, project.id);
        wingRequest.input('wing_name', mssql.NVarChar(128), wing.wing_name);
        const wingResult = await wingRequest.query(
          'INSERT INTO dbo.ProjectWings (project_id, wing_name) OUTPUT INSERTED.* VALUES (@project_id, @wing_name)'
        );
        const savedWing = wingResult.recordset[0];
        savedWing.floors = [];

        if (Array.isArray(wing.floors)) {
          for (const floor of wing.floors) {
            const floorRequest = new mssql.Request(transaction);
            floorRequest.input('wing_id', mssql.Int, savedWing.id);
            floorRequest.input('floor_number', mssql.Int, floor.floor_number);
            floorRequest.input('floor_label', mssql.NVarChar(64), floor.floor_label || null);
            floorRequest.input('built_up_area_sqm', mssql.Decimal(18, 2), floor.built_up_area_sqm || null);
            const floorResult = await floorRequest.query(
              `INSERT INTO dbo.ProjectFloors (wing_id, floor_number, floor_label, built_up_area_sqm)
               OUTPUT INSERTED.* VALUES (@wing_id, @floor_number, @floor_label, @built_up_area_sqm)`
            );
            savedWing.floors.push(floorResult.recordset[0]);
          }
        }
        project.wings.push(savedWing);
      }
    }

    await transaction.commit();
    res.status(201).json(project);
  } catch (err) {
    await transaction.rollback();
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  const { name, project_type, location, area_category, sor_source_id, description, wings, is_active } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  const projectId = Number(req.params.id);

  const pool = await getPool();
  const transaction = new mssql.Transaction(pool);
  try {
    await transaction.begin();

    const oldResult = await new mssql.Request(transaction)
      .input('id', mssql.Int, projectId)
      .query('SELECT * FROM dbo.Projects WHERE id = @id');
    const oldProject = oldResult.recordset[0];
    if (!oldProject) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Project not found' });
    }

    // is_deleted is intentionally not editable here — soft-delete stays a dedicated
    // action (PUT /:id/status or DELETE /:id), never a side effect of a form save.
    const projectRequest = new mssql.Request(transaction);
    projectRequest.input('id', mssql.Int, projectId);
    projectRequest.input('name', mssql.NVarChar(256), name);
    projectRequest.input('project_type', mssql.NVarChar(50), project_type || null);
    projectRequest.input('location', mssql.NVarChar(256), location || null);
    projectRequest.input('area_category', mssql.NVarChar(100), area_category || null);
    projectRequest.input('sor_source_id', mssql.Int, sor_source_id || null);
    projectRequest.input('description', mssql.NVarChar(mssql.MAX), description || null);
    projectRequest.input('is_active', mssql.Bit, is_active === undefined ? oldProject.is_active : !!is_active);
    const projectResult = await projectRequest.query(
      `UPDATE dbo.Projects SET name=@name, project_type=@project_type, location=@location,
       area_category=@area_category, sor_source_id=@sor_source_id, description=@description, is_active=@is_active
       OUTPUT INSERTED.* WHERE id=@id`
    );
    const project = projectResult.recordset[0];
    project.status = toStatusLabel(project);
    project.wings = [];

    await insertHistory(transaction, {
      projectId,
      action: 'updated',
      changedBy: req.user.id,
      oldValues: oldProject,
      newValues: project
    });

    if (Array.isArray(wings)) {
      const existingWingsResult = await new mssql.Request(transaction)
        .input('project_id', mssql.Int, projectId)
        .query('SELECT id FROM dbo.ProjectWings WHERE project_id = @project_id');
      const existingWingIds = new Set(existingWingsResult.recordset.map((w) => w.id));
      const keptWingIds = new Set();

      for (const wing of wings) {
        let wingId = wing.id;
        if (wingId && existingWingIds.has(wingId)) {
          await new mssql.Request(transaction)
            .input('id', mssql.Int, wingId)
            .input('wing_name', mssql.NVarChar(128), wing.wing_name)
            .query('UPDATE dbo.ProjectWings SET wing_name=@wing_name WHERE id=@id');
          keptWingIds.add(wingId);
        } else {
          const inserted = await new mssql.Request(transaction)
            .input('project_id', mssql.Int, projectId)
            .input('wing_name', mssql.NVarChar(128), wing.wing_name)
            .query('INSERT INTO dbo.ProjectWings (project_id, wing_name) OUTPUT INSERTED.* VALUES (@project_id, @wing_name)');
          wingId = inserted.recordset[0].id;
          keptWingIds.add(wingId);
        }

        const savedWing = { id: wingId, project_id: projectId, wing_name: wing.wing_name, floors: [] };

        const existingFloorsResult = await new mssql.Request(transaction)
          .input('wing_id', mssql.Int, wingId)
          .query('SELECT id FROM dbo.ProjectFloors WHERE wing_id = @wing_id');
        const existingFloorIds = new Set(existingFloorsResult.recordset.map((f) => f.id));
        const keptFloorIds = new Set();

        for (const floor of wing.floors || []) {
          let floorId = floor.id;
          if (floorId && existingFloorIds.has(floorId)) {
            const updated = await new mssql.Request(transaction)
              .input('id', mssql.Int, floorId)
              .input('floor_number', mssql.Int, floor.floor_number)
              .input('floor_label', mssql.NVarChar(64), floor.floor_label || null)
              .input('built_up_area_sqm', mssql.Decimal(18, 2), floor.built_up_area_sqm || null)
              .query(
                `UPDATE dbo.ProjectFloors SET floor_number=@floor_number, floor_label=@floor_label, built_up_area_sqm=@built_up_area_sqm
                 OUTPUT INSERTED.* WHERE id=@id`
              );
            savedWing.floors.push(updated.recordset[0]);
            keptFloorIds.add(floorId);
          } else {
            const inserted = await new mssql.Request(transaction)
              .input('wing_id', mssql.Int, wingId)
              .input('floor_number', mssql.Int, floor.floor_number)
              .input('floor_label', mssql.NVarChar(64), floor.floor_label || null)
              .input('built_up_area_sqm', mssql.Decimal(18, 2), floor.built_up_area_sqm || null)
              .query(
                `INSERT INTO dbo.ProjectFloors (wing_id, floor_number, floor_label, built_up_area_sqm)
                 OUTPUT INSERTED.* VALUES (@wing_id, @floor_number, @floor_label, @built_up_area_sqm)`
              );
            savedWing.floors.push(inserted.recordset[0]);
            keptFloorIds.add(inserted.recordset[0].id);
          }
        }

        const floorIdsToDelete = [...existingFloorIds].filter((id) => !keptFloorIds.has(id));
        if (floorIdsToDelete.length > 0) {
          await new mssql.Request(transaction).query(
            `DELETE FROM dbo.ProjectFloors WHERE id IN (${floorIdsToDelete.join(',')})`
          );
        }

        project.wings.push(savedWing);
      }

      const wingIdsToDelete = [...existingWingIds].filter((id) => !keptWingIds.has(id));
      if (wingIdsToDelete.length > 0) {
        await new mssql.Request(transaction).query(
          `DELETE FROM dbo.ProjectWings WHERE id IN (${wingIdsToDelete.join(',')})`
        );
      }
    }

    await transaction.commit();
    res.json(project);
  } catch (err) {
    await transaction.rollback();
    res.status(500).json({ error: err.message });
  }
});

// Active / Inactive / Deleted — deleting a project only ever flips these flags,
// it never removes the row (see ProjectsHistory for the full trail).
router.put('/:id/status', async (req, res) => {
  const { status } = req.body;
  if (!PROJECT_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${PROJECT_STATUSES.join(', ')}` });
  }
  const projectId = Number(req.params.id);
  const pool = await getPool();
  const transaction = new mssql.Transaction(pool);
  try {
    await transaction.begin();

    const oldResult = await new mssql.Request(transaction)
      .input('id', mssql.Int, projectId)
      .query('SELECT * FROM dbo.Projects WHERE id = @id');
    const oldProject = oldResult.recordset[0];
    if (!oldProject) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Project not found' });
    }

    const { is_active, is_deleted } = toStatusFlags(status);
    const updateRequest = new mssql.Request(transaction);
    updateRequest.input('id', mssql.Int, projectId);
    updateRequest.input('is_active', mssql.Bit, is_active);
    updateRequest.input('is_deleted', mssql.Bit, is_deleted);
    const updateResult = await updateRequest.query(
      'UPDATE dbo.Projects SET is_active=@is_active, is_deleted=@is_deleted OUTPUT INSERTED.* WHERE id=@id'
    );
    const project = updateResult.recordset[0];
    project.status = toStatusLabel(project);

    const action = status === 'deleted' ? 'deleted' : (oldProject.is_deleted ? 'restored' : 'updated');
    await insertHistory(transaction, {
      projectId,
      action,
      changedBy: req.user.id,
      oldValues: oldProject,
      newValues: project
    });

    await transaction.commit();
    res.json(project);
  } catch (err) {
    await transaction.rollback();
    res.status(500).json({ error: err.message });
  }
});

// Soft delete: sets status to 'deleted' rather than removing the row. Kept as DELETE
// for API-conventional clients; equivalent to PUT /:id/status { status: 'deleted' }.
router.delete('/:id', async (req, res) => {
  const projectId = Number(req.params.id);
  const pool = await getPool();
  const transaction = new mssql.Transaction(pool);
  try {
    await transaction.begin();

    const oldResult = await new mssql.Request(transaction)
      .input('id', mssql.Int, projectId)
      .query('SELECT * FROM dbo.Projects WHERE id = @id');
    const oldProject = oldResult.recordset[0];
    if (!oldProject) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Project not found' });
    }

    const updateResult = await new mssql.Request(transaction)
      .input('id', mssql.Int, projectId)
      .query('UPDATE dbo.Projects SET is_active=0, is_deleted=1 OUTPUT INSERTED.* WHERE id=@id');
    const project = updateResult.recordset[0];
    project.status = toStatusLabel(project);

    await insertHistory(transaction, {
      projectId,
      action: 'deleted',
      changedBy: req.user.id,
      oldValues: oldProject,
      newValues: project
    });

    await transaction.commit();
    res.status(200).json(project);
  } catch (err) {
    await transaction.rollback();
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/wings', async (req, res) => {
  const { wing_name } = req.body;
  if (!wing_name) return res.status(400).json({ error: 'wing_name is required' });
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('project_id', mssql.Int, req.params.id);
    request.input('wing_name', mssql.NVarChar(128), wing_name);
    const result = await request.query(
      'INSERT INTO dbo.ProjectWings (project_id, wing_name) OUTPUT INSERTED.* VALUES (@project_id, @wing_name)'
    );
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/wings/:wingId/floors', async (req, res) => {
  const { floor_number, floor_label, built_up_area_sqm } = req.body;
  if (floor_number === undefined) return res.status(400).json({ error: 'floor_number is required' });
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('wing_id', mssql.Int, req.params.wingId);
    request.input('floor_number', mssql.Int, floor_number);
    request.input('floor_label', mssql.NVarChar(64), floor_label || null);
    request.input('built_up_area_sqm', mssql.Decimal(18, 2), built_up_area_sqm || null);
    const result = await request.query(
      `INSERT INTO dbo.ProjectFloors (wing_id, floor_number, floor_label, built_up_area_sqm)
       OUTPUT INSERTED.* VALUES (@wing_id, @floor_number, @floor_label, @built_up_area_sqm)`
    );
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
