// The line on which the first row of houses stands along Grand Road (Bada Danda), in metres from the edge of the carriageway,
// every 20 m along the mapped way: way/side, side 0 on the left of its direction. Taken from the mapped outlines of the houses;
// where none is mapped for a long way the line is MODELLED, drawn on between its neighbours. A tile alone cannot know it, because
// some gaps are longer than a tile.
//
// Written by pipeline/osm/build.mjs together with data/world, not by hand. It is part of that database, under the ODbL 1.0
// (credits and changes: data/world/LICENCE.txt), and was measured on the build whose index.json, before walls.json was entered, has the SHA-256
// 5fce36d882639d1b4f1f5d5d7fb21a181151bd674b042510fdb88144c2578793

export const FRONTAGE_STEP = 20;

/** @type {Readonly<Record<string, number[]>>} */
export const FRONTAGE = Object.freeze({
  '40014603/0': [6.5, 5.5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 6.5, 7, 7, 6.5, 5.5, 5, 5, 5.5, 5.5, 5, 5.5, 6.5, 8.5, 9.5, 10, 10, 10.5, 11, 11, 11, 11, 10.5, 10, 10.5, 10, 9, 7, 5.5, 5, 6, 7, 8, 9, 9, 9, 8.5, 8.5, 8, 7, 6, 5.5, 5.5, 5, 5, 5, 5.5, 6.5, 7, 7.5],
  '64737404/0': [16, 14.5, 12.5, 11.5, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11.5, 12.5, 15, 18, 18, 14.5, 8, 5, 5, 8, 14, 18, 19, 19, 17, 16, 15.5, 16, 14.5, 11, 8.5, 8, 9, 10.5],
  '869053401/0': [18, 19, 19, 19, 18.5, 17.5, 17, 17.5, 17, 14.5, 10.5, 10, 12.5, 16, 16.5, 12.5, 10, 10, 12.5, 14.5, 15, 14.5, 14, 14.5, 16, 17.5, 18, 17, 15.5, 15, 15, 16.5, 18, 19, 18.5, 17.5, 17.5, 17.5, 17.5, 17, 16, 15.5, 15, 15.5, 15.5, 16.5, 18, 19, 18.5, 17.5, 17.5, 19, 19, 19, 19, 18, 16.5, 15, 13.5, 13, 12, 12],
  '869053402/0': [8, 7.5, 6, 5, 5, 5, 5, 5.5, 8, 10, 12.5],
  '869053403/0': [15.5, 16, 16.5, 17.5, 18.5, 19, 19, 19, 19, 18.5, 19, 19, 19, 19, 16, 13.5, 12, 12, 12.5, 14.5, 17, 18.5, 17.5, 15, 12.5, 11.5, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11.5, 12.5, 14.5, 16],
  '869053404/0': [18, 17, 18, 19, 19, 19, 16.5, 13, 11, 10.5, 10, 8.5, 6.5, 6.5, 7.5, 9, 9.5, 9],
  '869053404/1': [12, 12.5, 13, 15, 17, 18.5, 17.5, 15, 12.5, 11.5, 11.5, 12.5, 12.5, 11.5, 9.5, 8.5, 8, 8],
  '1268353958/0': [19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 18.5],
  '1268353960/0': [5, 5, 5, 5, 5, 5, 5.5, 6, 6, 6, 6],
});
