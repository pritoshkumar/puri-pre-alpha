// In which part of the town something lies, and how closely it is built up.

const CELL = 20;
const REACH = 40; // m

export class Place {
  /** @param {any} world as plotsOf() gets it */
  constructor({ around, town }) {
    this.town = town;
    /** @type {Map<number, number[]>} */
    this.cells = new Map();
    this.known = new Map();
    for (const tile of around?.values() ?? []) {
      for (const b of tile.buildings) {
        const [x, z] = b.rings[0][0];
        const k = this.#cell(x, z);
        const list = this.cells.get(k);
        if (list) list.push(x, z);
        else this.cells.set(k, [x, z]);
      }
    }
  }

  #cell(x, z) {
    return (Math.floor(x / CELL) + 2048) * 4096 + Math.floor(z / CELL) + 2048;
  }

  /** Houses per hectare around a place. */
  density(x, z) {
    let count = 0;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const list = this.cells.get(this.#cell(x + i * CELL, z + j * CELL));
        if (list) for (let k = 0; k < list.length; k += 2) if ((list[k] - x) ** 2 + (list[k + 1] - z) ** 2 < REACH * REACH) count++;
      }
    }
    return count / ((Math.PI * REACH * REACH) / 10000);
  }

  /** @returns {{zone: 'grand_road' | 'beach' | 'old_town' | 'town' | 'edge', density: number}} */
  at(x, z) {
    const density = this.density(x, z);
    const zone = this.#zone(x, z);
    return { zone: zone === 'town' && density < 7 ? 'edge' : zone, density };
  }

  /** Part of the town, by squares of 40 m. */
  #zone(x, z) {
    const { town, known } = this;
    if (!town) return 'town';
    const [i, j] = [Math.floor(x / 40), Math.floor(z / 40)];
    const key = (i + 1024) * 2048 + j + 1024;
    let zone = known.get(key);
    if (zone === undefined) {
      const [cx, cz] = [i * 40 + 20, j * 40 + 20];
      zone = town.toTemple(cx, cz) < 900 ? 'old_town' : town.toSea(cx, cz) < 330 ? 'beach' : 'town';
      if (town.grandRoad(cx, cz)) zone = 'grand_road';
      known.set(key, zone);
    }
    return zone;
  }
}
