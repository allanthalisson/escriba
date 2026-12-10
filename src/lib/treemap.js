// Treemap "squarified" (Bruls, Huizing, van Wijk). Retorna retângulos em coordenadas 0..W / 0..H.

function worst(row, side) {
  const s = row.reduce((a, n) => a + n.area, 0);
  const max = Math.max(...row.map((n) => n.area));
  const min = Math.min(...row.map((n) => n.area));
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

function layoutRow(row, rect, out) {
  const sum = row.reduce((a, n) => a + n.area, 0);
  if (rect.w >= rect.h) {
    const colW = sum / rect.h;
    let y = rect.y;
    for (const n of row) {
      const h = n.area / colW;
      out.push({ ...n.item, x: rect.x, y, w: colW, h });
      y += h;
    }
    return { x: rect.x + colW, y: rect.y, w: rect.w - colW, h: rect.h };
  }
  const rowH = sum / rect.w;
  let x = rect.x;
  for (const n of row) {
    const w = n.area / rowH;
    out.push({ ...n.item, x, y: rect.y, w, h: rowH });
    x += w;
  }
  return { x: rect.x, y: rect.y + rowH, w: rect.w, h: rect.h - rowH };
}

/** items: [{ value, ...qualquer coisa }] */
export function squarify(items, W, H) {
  const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = list.reduce((a, i) => a + i.value, 0);
  if (!total) return [];
  const nodes = list.map((item) => ({ item, area: (item.value / total) * W * H }));
  const out = [];
  let rect = { x: 0, y: 0, w: W, h: H };
  let row = [];
  for (const n of nodes) {
    const side = Math.min(rect.w, rect.h);
    const next = [...row, n];
    if (!row.length || worst(next, side) <= worst(row, side)) row = next;
    else {
      rect = layoutRow(row, rect, out);
      row = [n];
    }
  }
  if (row.length) layoutRow(row, rect, out);
  return out;
}
