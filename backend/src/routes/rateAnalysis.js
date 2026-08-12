const express = require('express');
const { mssql, getPool } = require('../db');
const { computeLineItem } = require('../engine/rateEngine');

const router = express.Router();

router.post('/calculate', async (req, res) => {
  const { project_id, items, floor_number, area_category_id, distance_km, transport_material_type, specification_id } = req.body;
  if (!project_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'project_id and a non-empty items[] are required' });
  }

  const pool = await getPool();
  const transaction = new mssql.Transaction(pool);
  try {
    const sorIds = items.map((i) => i.sor_item_id);
    const sorResult = await pool.request().query(
      `SELECT * FROM dbo.SOR_Items WHERE id IN (${sorIds.map((id) => Number(id)).join(',')})`
    );
    const sorById = Object.fromEntries(sorResult.recordset.map((r) => [r.id, r]));

    // Inactive rules are excluded from computation — deactivating a record removes it
    // from the engine without deleting its history.
    const [floorLiftResult, transportResult, areaResult] = await Promise.all([
      pool.request().query('SELECT * FROM dbo.FloorLiftRules WHERE is_active = 1'),
      pool.request().query('SELECT * FROM dbo.TransportBands WHERE is_active = 1'),
      pool.request().query('SELECT * FROM dbo.AreaCategoryPremiums WHERE is_active = 1')
    ]);

    const computedItems = items.map((i) => {
      const sorItem = sorById[i.sor_item_id];
      if (!sorItem) throw new Error(`SOR item ${i.sor_item_id} not found`);
      return computeLineItem({
        sorItem,
        quantity: i.quantity,
        floorLiftRules: floorLiftResult.recordset,
        transportBands: transportResult.recordset,
        areaPremiums: areaResult.recordset,
        floorNumber: floor_number,
        areaCategoryId: area_category_id,
        distanceKm: distance_km,
        transportMaterialType: transport_material_type
      });
    });

    await transaction.begin();
    const raRequest = new mssql.Request(transaction);
    raRequest.input('project_id', mssql.Int, project_id);
    raRequest.input('specification_id', mssql.Int, specification_id || null);
    raRequest.input('floor_number', mssql.Int, floor_number ?? null);
    raRequest.input('area_category_id', mssql.Int, area_category_id || null);
    raRequest.input('distance_km', mssql.Decimal(10, 2), distance_km || null);
    const raResult = await raRequest.query(
      `INSERT INTO dbo.RateAnalyses (project_id, specification_id, floor_number, area_category_id, distance_km)
       OUTPUT INSERTED.* VALUES (@project_id, @specification_id, @floor_number, @area_category_id, @distance_km)`
    );
    const rateAnalysis = raResult.recordset[0];
    rateAnalysis.items = [];

    for (const item of computedItems) {
      const itemRequest = new mssql.Request(transaction);
      itemRequest.input('rate_analysis_id', mssql.Int, rateAnalysis.id);
      itemRequest.input('sor_item_id', mssql.Int, item.sor_item_id);
      itemRequest.input('quantity', mssql.Decimal(18, 4), item.quantity);
      itemRequest.input('base_rate', mssql.Decimal(18, 2), item.base_rate);
      itemRequest.input('floor_lift_pct', mssql.Decimal(5, 2), item.floor_lift_pct);
      itemRequest.input('transport_charge', mssql.Decimal(18, 2), item.transport_charge);
      itemRequest.input('area_premium_pct', mssql.Decimal(5, 2), item.area_premium_pct);
      itemRequest.input('computed_unit_rate', mssql.Decimal(18, 2), item.computed_unit_rate);
      itemRequest.input('computed_amount', mssql.Decimal(18, 2), item.computed_amount);
      const savedItem = await itemRequest.query(
        `INSERT INTO dbo.RateAnalysisItems (rate_analysis_id, sor_item_id, quantity, base_rate, floor_lift_pct, transport_charge, area_premium_pct, computed_unit_rate, computed_amount)
         OUTPUT INSERTED.*
         VALUES (@rate_analysis_id, @sor_item_id, @quantity, @base_rate, @floor_lift_pct, @transport_charge, @area_premium_pct, @computed_unit_rate, @computed_amount)`
      );
      rateAnalysis.items.push({ ...savedItem.recordset[0], floor_lift_discretionary: item.floor_lift_discretionary });
    }

    await transaction.commit();
    res.status(201).json(rateAnalysis);
  } catch (err) {
    if (transaction._aborted !== true) {
      try { await transaction.rollback(); } catch (_) { /* no-op */ }
    }
    res.status(500).json({ error: err.message });
  }
});

router.get('/:projectId', async (req, res) => {
  try {
    const pool = await getPool();
    const raResult = await pool.request()
      .input('projectId', mssql.Int, req.params.projectId)
      .query('SELECT * FROM dbo.RateAnalyses WHERE project_id = @projectId ORDER BY computed_at DESC');
    const analyses = raResult.recordset;
    for (const ra of analyses) {
      const itemsResult = await pool.request()
        .input('raId', mssql.Int, ra.id)
        .query('SELECT * FROM dbo.RateAnalysisItems WHERE rate_analysis_id = @raId');
      ra.items = itemsResult.recordset;
    }
    res.json(analyses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
