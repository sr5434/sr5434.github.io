// Marching tetrahedra: interpolate the learned density within each grid cell.
const CELL_CORNERS = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];
const CELL_TETRAHEDRA = [
  [0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6],
  [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6],
];

function interpolate(a, b, level) {
  const fraction = (level - a.value) / (b.value - a.value);
  return {
    x: a.x + fraction * (b.x - a.x),
    y: a.y + fraction * (b.y - a.y),
    z: a.z + fraction * (b.z - a.z),
  };
}

function surface(values, gridSize, level) {
  const triangles = [];
  const step = 6 / (gridSize - 1);

  for (let z = 0; z < gridSize - 1; z++) {
    for (let y = 0; y < gridSize - 1; y++) {
      for (let x = 0; x < gridSize - 1; x++) {
        const corners = CELL_CORNERS.map(([dx, dy, dz]) => ({
          x: -3 + (x + dx) * step,
          y: -3 + (y + dy) * step,
          z: -3 + (z + dz) * step,
          value: values[((z + dz) * gridSize + y + dy) * gridSize + x + dx],
        }));
        if (corners.every(point => point.value < level) ||
            corners.every(point => point.value >= level)) continue;

        for (const tetrahedron of CELL_TETRAHEDRA) {
          const inside = tetrahedron.filter(index => corners[index].value >= level);
          const outside = tetrahedron.filter(index => corners[index].value < level);
          if (!inside.length || !outside.length) continue;
          const cross = (i, j) => interpolate(corners[i], corners[j], level);

          if (inside.length === 1) {
            triangles.push(outside.map(index => cross(inside[0], index)));
          } else if (inside.length === 3) {
            triangles.push(inside.map(index => cross(index, outside[0])));
          } else {
            const a = cross(inside[0], outside[0]);
            const b = cross(inside[0], outside[1]);
            const c = cross(inside[1], outside[0]);
            const d = cross(inside[1], outside[1]);
            triangles.push([a, b, c], [b, c, d]);
          }
        }
      }
    }
  }
  return triangles;
}

window.H2Geometry = { surface };
