// Три взаємно перпендикулярні золоті прямокутники дають 12 вершин d20.
// Вісь z проходить через центр однієї грані, щоб на ній читалося число.
const phi = (1 + Math.sqrt(5)) / 2
const vertices: number[][] = []
for (const a of [-1, 1]) {
  for (const b of [-phi, phi]) {
    for (const [x, y, z] of [
      [0, a, b],
      [a, b, 0],
      [b, 0, a],
    ]) {
      const depth = (x + y + z) / Math.sqrt(3)
      vertices.push([
        ((phi - 1) * x - phi * y + z) / 2,
        ((((phi + 1) * depth) / Math.sqrt(3) - y - phi * z) * Math.sqrt(3)) / 2,
        depth,
      ])
    }
  }
}

function edge(a: number, b: number) {
  return vertices[a].reduce((sum, v, i) => sum + (v - vertices[b][i]) ** 2, 0) < 4.01
}
const faces: number[][] = []
for (let i = 0; i < vertices.length; i++) {
  for (let j = i + 1; j < vertices.length; j++) {
    if (!edge(i, j)) continue
    for (let k = j + 1; k < vertices.length; k++) {
      if (edge(i, k) && edge(j, k)) faces.push([i, j, k])
    }
  }
}

export function dieFaces(progress: number) {
  const spin = (1 - progress) ** 2
  const ax = spin * Math.PI * 2.6,
    ay = spin * Math.PI * 3.4
  const sx = Math.sin(ax),
    cx = Math.cos(ax),
    sy = Math.sin(ay),
    cy = Math.cos(ay)
  const points = vertices.map(([x, y, z]) => {
    const depth = y * sx + z * cx
    return [x * cy + depth * sy, y * cx - z * sx, depth * cy - x * sy]
  })
  const camera = 6
  const project = ([x, y, z]: number[]) => {
    const k = (23 * camera) / (camera - z)
    return (x * k).toFixed(2) + ',' + (y * k).toFixed(2)
  }
  const polygons = []
  for (const [i, j, k] of faces) {
    const a = points[i],
      b = points[j],
      c = points[k]
    const x = (a[0] + b[0] + c[0]) / 3,
      y = (a[1] + b[1] + c[1]) / 3,
      z = (a[2] + b[2] + c[2]) / 3
    // Нормаль кожної грані паралельна вектору від центру до її середини.
    if (z * camera <= x * x + y * y + z * z) continue
    const light = Math.round(22 - 6 * x - 10 * y + 5 * z)
    polygons.push(
      `<polygon points="${project(a)} ${project(b)} ${project(c)}" fill="hsl(var(--die-hue) 47% ${light}%)"/>`,
    )
  }
  return polygons.join('')
}
