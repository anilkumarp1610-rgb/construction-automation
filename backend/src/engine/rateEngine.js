// Deterministic rate computation engine.
// Rules transcribed from SSR_2022-23.pdf p.11 (floor-lift, transportation) and p.1 (area premiums).
// No AI/LLM involved here by design — these are published formulas, not generated content.

/**
 * Floor-lift multiplier: SSR p.11 Section ii.
 * Ground=0%, +1% per floor through the 4th; beyond that the base document defers to the
 * Superintending Engineer's discretion, so rows flagged is_se_discretionary act as an
 * editable default rather than a hard rule.
 */
function resolveFloorLiftPct(floorLiftRules, floorNumber) {
  if (floorNumber == null) return 0;
  const exact = floorLiftRules.find((r) => r.floor_number === floorNumber);
  if (exact) return { pct: Number(exact.percent_increase), discretionary: !!exact.is_se_discretionary };

  const sorted = [...floorLiftRules].sort((a, b) => a.floor_number - b.floor_number);
  const last = sorted[sorted.length - 1];
  if (last && floorNumber > last.floor_number) {
    // Beyond the last defined row: extend at the same +1%/floor pattern, marked discretionary.
    const extra = floorNumber - last.floor_number;
    return { pct: Number(last.percent_increase) + extra, discretionary: true };
  }
  return { pct: 0, discretionary: false };
}

/**
 * Transportation/lead charge: SSR p.11 Section iii — banded by distance with linear
 * interpolation between the nearest defined points for a given material_type.
 */
function resolveTransportCharge(transportBands, materialType, distanceKm) {
  if (distanceKm == null) return 0;
  const points = transportBands
    .filter((b) => b.material_type === materialType)
    .map((b) => ({ distance: Number(b.distance_km), rate: Number(b.rate) }))
    .sort((a, b) => a.distance - b.distance);

  if (points.length === 0) return 0;
  if (points.length === 1) return points[0].rate;

  if (distanceKm <= points[0].distance) return points[0].rate;
  const lastPoint = points[points.length - 1];
  if (distanceKm >= lastPoint.distance) return lastPoint.rate;

  for (let i = 0; i < points.length - 1; i++) {
    const lo = points[i];
    const hi = points[i + 1];
    if (distanceKm >= lo.distance && distanceKm <= hi.distance) {
      const span = hi.distance - lo.distance;
      if (span === 0) return lo.rate;
      const frac = (distanceKm - lo.distance) / span;
      return lo.rate + frac * (hi.rate - lo.rate);
    }
  }
  return lastPoint.rate;
}

function resolveAreaPremiumPct(areaPremiums, areaCategoryId) {
  if (!areaCategoryId) return 0;
  const row = areaPremiums.find((p) => p.id === areaCategoryId);
  return row ? Number(row.percent_increase) : 0;
}

/**
 * Computes a single BOQ line's unit rate and amount.
 * sorItem.completed_rate is the SSR all-in base rate; floor-lift and area premiums are
 * applied multiplicatively on that base, transport is an additive per-unit charge.
 */
function computeLineItem({ sorItem, quantity, floorLiftRules, transportBands, areaPremiums, floorNumber, areaCategoryId, distanceKm, transportMaterialType }) {
  const baseRate = Number(sorItem.completed_rate) || 0;
  const floorLift = resolveFloorLiftPct(floorLiftRules, floorNumber);
  const areaPremiumPct = resolveAreaPremiumPct(areaPremiums, areaCategoryId);
  const transportCharge = resolveTransportCharge(transportBands, transportMaterialType, distanceKm);

  const liftedRate = baseRate * (1 + floorLift.pct / 100);
  const withAreaPremium = liftedRate * (1 + areaPremiumPct / 100);
  const computedUnitRate = withAreaPremium + transportCharge;
  const computedAmount = computedUnitRate * Number(quantity || 0);

  return {
    sor_item_id: sorItem.id,
    quantity: Number(quantity || 0),
    base_rate: baseRate,
    floor_lift_pct: floorLift.pct,
    floor_lift_discretionary: floorLift.discretionary,
    area_premium_pct: areaPremiumPct,
    transport_charge: transportCharge,
    computed_unit_rate: Math.round(computedUnitRate * 100) / 100,
    computed_amount: Math.round(computedAmount * 100) / 100
  };
}

module.exports = { resolveFloorLiftPct, resolveTransportCharge, resolveAreaPremiumPct, computeLineItem };
