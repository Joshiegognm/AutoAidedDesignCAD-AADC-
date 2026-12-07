import type { CadEntity, CadLayer, Point } from '../../../shared/cad';

export const uid = () => crypto.randomUUID();
export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const angleBetween = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
export const rotatePoint = (point: Point, origin: Point, angle: number): Point => {
  const x = point.x - origin.x; const y = point.y - origin.y;
  return { x: origin.x + x * Math.cos(angle) - y * Math.sin(angle), y: origin.y + x * Math.sin(angle) + y * Math.cos(angle) };
};
export const snapPoint = (point: Point, step: number): Point => ({ x: Math.round(point.x / step) * step, y: Math.round(point.y / step) * step });

export function entityPoints(entity: CadEntity): Point[] {
  if (entity.points?.length) return entity.points;
  if (entity.kind === 'line') return [{ x: entity.x ?? 0, y: entity.y ?? 0 }, { x: (entity.x ?? 0) + (entity.width ?? 0), y: (entity.y ?? 0) + (entity.height ?? 0) }];
  if (entity.kind === 'rect' || entity.kind === 'hatch') {
    const x = entity.x ?? 0; const y = entity.y ?? 0; const w = entity.width ?? 0; const h = entity.height ?? 0;
    return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  }
  if (['circle', 'arc', 'ellipse'].includes(entity.kind)) {
    const cx = entity.cx ?? 0; const cy = entity.cy ?? 0; const rx = entity.rx ?? entity.r ?? 0; const ry = entity.ry ?? entity.r ?? 0;
    return [{ x: cx - rx, y: cy - ry }, { x: cx + rx, y: cy + ry }];
  }
  if (entity.kind === 'point' || entity.kind === 'text') return [{ x: entity.x ?? 0, y: entity.y ?? 0 }];
  return [];
}

export function entityBounds(entity: CadEntity) {
  const points = entityPoints(entity);
  if (!points.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return {
    minX: Math.min(...points.map((point) => point.x)), minY: Math.min(...points.map((point) => point.y)),
    maxX: Math.max(...points.map((point) => point.x)), maxY: Math.max(...points.map((point) => point.y))
  };
}

export function transformEntity(entity: CadEntity, transform: { type: 'move' | 'rotate' | 'scale' | 'mirror'; origin: Point; target?: Point; angle?: number; factor?: number; mirrorEnd?: Point }): CadEntity {
  const next: CadEntity = structuredClone(entity);
  const mapPoint = (point: Point): Point => {
    if (transform.type === 'move') {
      const target = transform.target ?? transform.origin;
      return { x: point.x + target.x - transform.origin.x, y: point.y + target.y - transform.origin.y };
    }
    if (transform.type === 'rotate') return rotatePoint(point, transform.origin, transform.angle ?? 0);
    if (transform.type === 'scale') return { x: transform.origin.x + (point.x - transform.origin.x) * (transform.factor ?? 1), y: transform.origin.y + (point.y - transform.origin.y) * (transform.factor ?? 1) };
    if (transform.type === 'mirror') {
      const end = transform.mirrorEnd ?? { x: transform.origin.x + 1, y: transform.origin.y };
      const dx = end.x - transform.origin.x; const dy = end.y - transform.origin.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = ((point.x - transform.origin.x) * dx + (point.y - transform.origin.y) * dy) / len2;
      const projection = { x: transform.origin.x + t * dx, y: transform.origin.y + t * dy };
      return { x: 2 * projection.x - point.x, y: 2 * projection.y - point.y };
    }
    return point;
  };
  if (next.points) next.points = next.points.map(mapPoint);
  if (next.x !== undefined && next.y !== undefined) {
    const p = mapPoint({ x: next.x, y: next.y }); next.x = p.x; next.y = p.y;
    if (next.kind === 'line' || next.kind === 'rect' || next.kind === 'hatch') {
      if (transform.type === 'rotate' || transform.type === 'mirror') {
        const corners = entityPoints(entity).map(mapPoint);
        if (next.kind === 'line') {
          next.x = corners[0].x; next.y = corners[0].y;
          next.width = corners[1].x - corners[0].x; next.height = corners[1].y - corners[0].y;
        } else {
          next.kind = 'polyline'; next.points = [...corners, corners[0]];
          delete next.x; delete next.y; delete next.width; delete next.height; delete next.fill;
        }
      }
    }
  }
  if (next.cx !== undefined && next.cy !== undefined) {
    const center = mapPoint({ x: next.cx, y: next.cy }); next.cx = center.x; next.cy = center.y;
    if (transform.type === 'scale') { next.r = next.r === undefined ? undefined : next.r * (transform.factor ?? 1); next.rx = next.rx === undefined ? undefined : next.rx * (transform.factor ?? 1); next.ry = next.ry === undefined ? undefined : next.ry * (transform.factor ?? 1); }
    if (transform.type === 'rotate' && next.kind === 'arc') { next.startAngle = (next.startAngle ?? 0) + (transform.angle ?? 0); next.endAngle = (next.endAngle ?? 0) + (transform.angle ?? 0); }
  }
  if (next.kind === 'dimension' && next.points) next.points = next.points.map(mapPoint);
  if (next.kind === 'text' && next.fontSize && transform.type === 'scale') next.fontSize *= Math.abs(transform.factor ?? 1);
  return next;
}

export function lineIntersection(a1: Point, a2: Point, b1: Point, b2: Point): Point | null {
  const denominator = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(denominator) < 1e-9) return null;
  const determinantA = a1.x * a2.y - a1.y * a2.x;
  const determinantB = b1.x * b2.y - b1.y * b2.x;
  return {
    x: (determinantA * (b1.x - b2.x) - (a1.x - a2.x) * determinantB) / denominator,
    y: (determinantA * (b1.y - b2.y) - (a1.y - a2.y) * determinantB) / denominator
  };
}

export function polygonArea(points: Point[]) {
  if (points.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) { const a = points[i]; const b = points[(i + 1) % points.length]; total += a.x * b.y - b.x * a.y; }
  return Math.abs(total / 2);
}

export function getLayer(layers: CadLayer[], layerId: string) { return layers.find((layer) => layer.id === layerId) ?? layers[0]; }

export function makeDxf(entities: CadEntity[]) {
  const rows: string[] = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const pair = (code: number, value: string | number) => rows.push(String(code), String(value));
  for (const entity of entities) {
    if (entity.kind === 'line') {
      const a = { x: entity.x ?? 0, y: entity.y ?? 0 }; const b = { x: a.x + (entity.width ?? 0), y: a.y + (entity.height ?? 0) };
      pair(0, 'LINE'); pair(8, entity.layerId); pair(10, a.x); pair(20, a.y); pair(30, 0); pair(11, b.x); pair(21, b.y); pair(31, 0);
    } else if (entity.kind === 'circle') {
      pair(0, 'CIRCLE'); pair(8, entity.layerId); pair(10, entity.cx ?? 0); pair(20, entity.cy ?? 0); pair(30, 0); pair(40, entity.r ?? 0);
    } else if (entity.kind === 'arc') {
      pair(0, 'ARC'); pair(8, entity.layerId); pair(10, entity.cx ?? 0); pair(20, entity.cy ?? 0); pair(30, 0); pair(40, entity.r ?? 0); pair(50, (entity.startAngle ?? 0) * 180 / Math.PI); pair(51, (entity.endAngle ?? Math.PI) * 180 / Math.PI);
    } else if (entity.kind === 'polyline' || entity.kind === 'polygon' || entity.kind === 'spline') {
      pair(0, 'LWPOLYLINE'); pair(8, entity.layerId); pair(90, entity.points?.length ?? 0); pair(70, entity.kind === 'polygon' ? 1 : 0);
      for (const point of entity.points ?? []) { pair(10, point.x); pair(20, point.y); }
    } else if (entity.kind === 'rect' || entity.kind === 'hatch') {
      const x = entity.x ?? 0; const y = entity.y ?? 0; const w = entity.width ?? 0; const h = entity.height ?? 0;
      pair(0, 'LWPOLYLINE'); pair(8, entity.layerId); pair(90, 4); pair(70, 1);
      for (const p of [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]) { pair(10, p.x); pair(20, p.y); }
    } else if (entity.kind === 'text') {
      pair(0, 'TEXT'); pair(8, entity.layerId); pair(10, entity.x ?? 0); pair(20, entity.y ?? 0); pair(30, 0); pair(40, entity.fontSize ?? 12); pair(1, entity.text ?? 'Text');
    }
  }
  rows.push('0', 'ENDSEC', '0', 'EOF');
  return rows.join('\n');
}

export function parseDxf(content: string, defaultLayerId = 'layer-0'): CadEntity[] {
  const lines = content.replace(/\r/g, '').split('\n');
  const pairs: Array<[number, string]> = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (Number.isFinite(code)) pairs.push([code, lines[i + 1].trim()]);
  }
  const result: CadEntity[] = [];
  for (let i = 0; i < pairs.length;) {
    if (pairs[i][0] !== 0) { i++; continue; }
    const type = pairs[i][1].toUpperCase(); i++;
    const data: Array<[number, string]> = [];
    while (i < pairs.length && pairs[i][0] !== 0) data.push(pairs[i++]);
    const find = (code: number, fallback = '0') => data.find((pair) => pair[0] === code)?.[1] ?? fallback;
    const layerId = find(8, defaultLayerId);
    if (type === 'LINE') result.push({ id: uid(), kind: 'line', layerId, x: Number(find(10)), y: Number(find(20)), width: Number(find(11)) - Number(find(10)), height: Number(find(21)) - Number(find(20)) });
    else if (type === 'CIRCLE') result.push({ id: uid(), kind: 'circle', layerId, cx: Number(find(10)), cy: Number(find(20)), r: Number(find(40)) });
    else if (type === 'ARC') result.push({ id: uid(), kind: 'arc', layerId, cx: Number(find(10)), cy: Number(find(20)), r: Number(find(40)), startAngle: Number(find(50)) * Math.PI / 180, endAngle: Number(find(51)) * Math.PI / 180 });
    else if (type === 'LWPOLYLINE') {
      const points: Point[] = [];
      for (let j = 0; j < data.length; j++) if (data[j][0] === 10) points.push({ x: Number(data[j][1]), y: Number(data[j + 1]?.[1] ?? 0) });
      if (points.length > 1) result.push({ id: uid(), kind: 'polyline', layerId, points });
    } else if (type === 'TEXT') result.push({ id: uid(), kind: 'text', layerId, x: Number(find(10)), y: Number(find(20)), fontSize: Number(find(40, '12')), text: find(1, 'Text') });
  }
  return result;
}
