// QA ONLY: one unverified aerial roofprint on the direct beachfront. The record is retained in world data.
// Do not interpret the held model as proof of empty land or absence of an actual fixture.
export const holdCoastalVolume = (b) => b.id === 'overture/906c83e5-6641-46a6-aaba-f78e2734a363'
  && b.src === 'overture:google_open_buildings' && b.use === null && b.name === null
  && b.height === null && b.levels === null && b.landmark === null
  && Object.keys(b.tags ?? {}).length === 0
  && JSON.stringify(b.rings) === '[[[-825.96,1599.12],[-822.33,1598.34],[-821.48,1602.19],[-825.01,1603.41]]]';


// Exact shoreline roofprint with unknown use, height or storeys. Visual interpretation ONLY:
// the existing generic two-storey house is unsupported; the mapped ring is not removed.
export const isCoastalUnknownLowRoof = (b) => b.id === 'overture/ef90d28e-4855-4576-8a2d-a00481a67bea'
  && b.src === 'overture:microsoft' && b.use === null && b.name === null
  && b.height === null && b.levels === null && b.landmark === null && b.confidence === null
  && !b.part && Object.keys(b.tags ?? {}).length === 0
  && JSON.stringify(b.rings) === '[[[1177.77,947.48],[1172.2,948.57],[1171.35,944.26],[1176.93,943.17]]]';

// A deliberately low opaque silhouette, not a claim of actual wall/roof material or facility use.
export const UNKNOWN_COASTAL_ROOF_HEIGHT = 2.35;
export const UNKNOWN_COASTAL_ROOF_NOTE = 'Mapped aerial roofprint; unknown identity, use and height. Low neutral visual placeholder only; not a surveyed building or proof of its existence.';
