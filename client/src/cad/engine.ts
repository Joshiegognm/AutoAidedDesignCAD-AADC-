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

export function parseCoordinateInput(input: string, base: Point = { x: 0, y: 0 }): Point | null {
  const value = input.trim().replace(/\s+/g, '');
  const polar = value.match(/^@?([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)<([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i);
  if (polar) {
    const length = Number(polar[1]);
    const angle = Number(polar[2]) * Math.PI / 180;
    return Number.isFinite(length) && Number.isFinite(angle)
      ? { x: base.x + length * Math.cos(angle), y: base.y + length * Math.sin(angle) }
      : null;
  }
  const relative = value.startsWith('@');
  const coordinates = (relative ? value.slice(1) : value).split(',');
  if (coordinates.length !== 2 || !coordinates[0] || !coordinates[1]) return null;
  const x = Number(coordinates[0]);
  const y = Number(coordinates[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return relative ? { x: base.x + x, y: base.y + y } : { x, y };
}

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

export function entityGripPoints(entity: CadEntity): Point[] {
  if (entity.kind === 'line') {
    const points = entityPoints(entity);
    return [points[0], midpoint(points[0], points[1]), points[1]];
  }
  if (entity.kind === 'circle' || entity.kind === 'arc') {
    const cx = entity.cx ?? 0; const cy = entity.cy ?? 0; const radius = entity.r ?? 0;
    return [{ x: cx, y: cy }, ...[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((angle) => ({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius }))];
  }
  if (entity.kind === 'ellipse') {
    const cx = entity.cx ?? 0; const cy = entity.cy ?? 0;
    return [{ x: cx, y: cy }, { x: cx + (entity.rx ?? 0), y: cy }, { x: cx, y: cy + (entity.ry ?? 0) }, { x: cx - (entity.rx ?? 0), y: cy }, { x: cx, y: cy - (entity.ry ?? 0) }];
  }
  const points = entityPoints(entity);
  if (entity.kind === 'rect' || entity.kind === 'hatch') return [...points, midpoint(points[0], points[2])];
  if (entity.kind === 'polygon' || entity.kind === 'polyline') {
    return points.flatMap((point, index) => {
      const next = points[(index + 1) % points.length];
      return entity.kind === 'polygon' || index < points.length - 1 ? [point, midpoint(point, next)] : [point];
    });
  }
  return points;
}

export function entitySegments(entity: CadEntity): Array<[Point, Point]> {
  if (entity.kind === 'arc') {
    const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 }; const radius = entity.r ?? 0;
    const start = entity.startAngle ?? 0; let span = (entity.endAngle ?? Math.PI) - start;
    while (span < 0) span += Math.PI * 2;
    const count = Math.max(2, Math.ceil(span / (Math.PI * 2) * 64));
    const points = Array.from({ length: count + 1 }, (_, index) => {
      const angle = start + span * index / count;
      return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    });
    return points.slice(1).map((point, index) => [points[index], point]);
  }
  if (entity.kind === 'line') {
    const points = entityPoints(entity);
    return [[points[0], points[1]]];
  }
  if (entity.kind === 'rect' || entity.kind === 'hatch' || entity.kind === 'polyline' || entity.kind === 'polygon') {
    const points = entityPoints(entity);
    const segments: Array<[Point, Point]> = points.slice(1).map((point, index) => [points[index], point]);
    if ((entity.kind === 'rect' || entity.kind === 'hatch' || entity.kind === 'polygon') && points.length > 2) segments.push([points[points.length - 1], points[0]]);
    return segments;
  }
  return [];
}

function pointOnArc(point: Point, arc: CadEntity) {
  const start = arc.startAngle ?? 0; let span = (arc.endAngle ?? Math.PI) - start;
  while (span < 0) span += Math.PI * 2;
  let delta = Math.atan2(point.y - (arc.cy ?? 0), point.x - (arc.cx ?? 0)) - start;
  while (delta < 0) delta += Math.PI * 2;
  return delta <= span + 1e-9;
}

export function segmentIntersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const denominator = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(denominator) < 1e-12) return null;
  const dx = c.x - a.x; const dy = c.y - a.y;
  const t = (dx * (d.y - c.y) - dy * (d.x - c.x)) / denominator;
  const u = (dx * (b.y - a.y) - dy * (b.x - a.x)) / denominator;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

export function circleLineIntersections(center: Point, radius: number, a: Point, b: Point): Point[] {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const fx = a.x - center.x; const fy = a.y - center.y;
  const qa = dx * dx + dy * dy;
  if (!qa) return [];
  const qb = 2 * (fx * dx + fy * dy);
  const qc = fx * fx + fy * fy - radius * radius;
  const discriminant = qb * qb - 4 * qa * qc;
  if (discriminant < -1e-10) return [];
  const root = Math.sqrt(Math.max(0, discriminant));
  return [...new Set([(-qb - root) / (2 * qa), (-qb + root) / (2 * qa)])]
    .filter((t) => t >= -1e-9 && t <= 1 + 1e-9)
    .map((t) => ({ x: a.x + t * dx, y: a.y + t * dy }));
}

export function circleCircleIntersections(centerA: Point, radiusA: number, centerB: Point, radiusB: number): Point[] {
  const dx = centerB.x - centerA.x; const dy = centerB.y - centerA.y;
  const centers = Math.hypot(dx, dy);
  if (!centers || centers > radiusA + radiusB || centers < Math.abs(radiusA - radiusB)) return [];
  const along = (radiusA * radiusA - radiusB * radiusB + centers * centers) / (2 * centers);
  const height = Math.sqrt(Math.max(0, radiusA * radiusA - along * along));
  const base = { x: centerA.x + along * dx / centers, y: centerA.y + along * dy / centers };
  const offset = { x: -dy * height / centers, y: dx * height / centers };
  const first = { x: base.x + offset.x, y: base.y + offset.y };
  const second = { x: base.x - offset.x, y: base.y - offset.y };
  return distance(first, second) < 1e-9 ? [first] : [first, second];
}

export function entityIntersectsRectangle(entity: CadEntity, rectangle: { minX: number; minY: number; maxX: number; maxY: number }): boolean {
  const bounds = entityBounds(entity);
  if (bounds.maxX < rectangle.minX || bounds.minX > rectangle.maxX || bounds.maxY < rectangle.minY || bounds.minY > rectangle.maxY) return false;
  const inside = (point: Point) => point.x >= rectangle.minX && point.x <= rectangle.maxX && point.y >= rectangle.minY && point.y <= rectangle.maxY;
  const corners: Point[] = [
    { x: rectangle.minX, y: rectangle.minY }, { x: rectangle.maxX, y: rectangle.minY },
    { x: rectangle.maxX, y: rectangle.maxY }, { x: rectangle.minX, y: rectangle.maxY }
  ];
  const edges = corners.map((corner, index): [Point, Point] => [corner, corners[(index + 1) % corners.length]]);
  if (entitySegments(entity).some(([a, b]) => edges.some(([c, d]) => segmentIntersection(a, b, c, d)))) return true;
  if (entity.kind === 'circle' || entity.kind === 'arc') {
    const cx = entity.cx ?? 0; const cy = entity.cy ?? 0; const r = entity.r ?? 0;
    const nearest = { x: Math.max(rectangle.minX, Math.min(cx, rectangle.maxX)), y: Math.max(rectangle.minY, Math.min(cy, rectangle.maxY)) };
    const farthest = corners.reduce((maximum, corner) => Math.max(maximum, distance({ x: cx, y: cy }, corner)), 0);
    if (entity.kind === 'circle') return distance({ x: cx, y: cy }, nearest) <= r && farthest >= r;
    return entitySegments(entity).some(([a, b]) => edges.some(([c, d]) => segmentIntersection(a, b, c, d)));
  }
  if (entity.kind === 'ellipse') {
    const cx = entity.cx ?? 0; const cy = entity.cy ?? 0; const rx = entity.rx ?? 0; const ry = entity.ry ?? 0;
    const nearest = { x: Math.max(rectangle.minX, Math.min(cx, rectangle.maxX)), y: Math.max(rectangle.minY, Math.min(cy, rectangle.maxY)) };
    const maxValue = corners.reduce((maximum, corner) => Math.max(maximum, ((corner.x - cx) / rx) ** 2 + ((corner.y - cy) / ry) ** 2), 0);
    return rx > 0 && ry > 0 && ((nearest.x - cx) / rx) ** 2 + ((nearest.y - cy) / ry) ** 2 <= 1 && maxValue >= 1;
  }
  if (entityPoints(entity).some(inside)) return true;
  return false;
}

export function entityIntersectsPolygon(entity: CadEntity, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  const contains = (point: Point) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i]; const b = polygon[j];
      if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  const segments = entitySegments(entity);
  const perimeter: Array<[Point, Point]> = polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
  if (segments.some(([a, b]) => perimeter.some(([c, d]) => segmentIntersection(a, b, c, d)))) return true;
  if (entity.kind === 'circle' || entity.kind === 'arc' || entity.kind === 'ellipse') {
    const rx = entity.kind === 'ellipse' ? entity.rx ?? 0 : entity.r ?? 0;
    const ry = entity.kind === 'ellipse' ? entity.ry ?? 0 : entity.r ?? 0;
    const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 };
    const samples = Array.from({ length: 64 }, (_, index) => {
      const angle = index * Math.PI * 2 / 64;
      return { x: center.x + Math.cos(angle) * rx, y: center.y + Math.sin(angle) * ry };
    });
    if (samples.some(contains)) return true;
    return samples.some((point, index) => perimeter.some(([a, b]) => segmentIntersection(point, samples[(index + 1) % samples.length], a, b)));
  }
  return entityPoints(entity).some(contains) || polygon.some((point) => entityBounds(entity).minX <= point.x && entityBounds(entity).maxX >= point.x && entityBounds(entity).minY <= point.y && entityBounds(entity).maxY >= point.y && segments.some(([a, b]) => {
    const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
    return Math.abs(cross) < 1e-8 && point.x >= Math.min(a.x, b.x) && point.x <= Math.max(a.x, b.x) && point.y >= Math.min(a.y, b.y) && point.y <= Math.max(a.y, b.y);
  }));
}

export function entityContainedByPolygon(entity: CadEntity, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  const bounds = entityBounds(entity);
  const corners: Point[] = [
    { x: bounds.minX, y: bounds.minY }, { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY }, { x: bounds.minX, y: bounds.maxY }
  ];
  return corners.every((point) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i]; const b = polygon[j];
      if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  });
}

export function osnapPoint(point: Point, entities: CadEntity[], modes: Set<string>, tolerance: number): Point {
  const candidates: Array<{ point: Point; priority: number }> = [];
  const add = (candidate: Point, priority: number) => {
    if (distance(point, candidate) <= tolerance) candidates.push({ point: candidate, priority });
  };
  for (const entity of entities) {
    if (modes.has('Endpoint')) {
      if (entity.kind === 'arc') {
        const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 }; const radius = entity.r ?? 0;
        [entity.startAngle ?? 0, entity.endAngle ?? Math.PI].forEach((angle) => add({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }, 0));
      } else if (entity.kind !== 'circle' && entity.kind !== 'ellipse') entityPoints(entity).forEach((candidate) => add(candidate, 0));
    }
    if (modes.has('Midpoint')) entitySegments(entity).forEach(([a, b]) => add(midpoint(a, b), 1));
    if (modes.has('Center') && (entity.kind === 'circle' || entity.kind === 'arc' || entity.kind === 'ellipse')) add({ x: entity.cx ?? 0, y: entity.cy ?? 0 }, 2);
    if (modes.has('Quadrant') && (entity.kind === 'circle' || entity.kind === 'arc')) {
      const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 }; const radius = entity.r ?? 0;
      [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((angle) => {
        const candidate = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
        if (entity.kind !== 'arc' || pointOnArc(candidate, entity)) add(candidate, 3);
      });
    }
    if (modes.has('Perpendicular')) entitySegments(entity).forEach(([a, b]) => {
      const dx = b.x - a.x; const dy = b.y - a.y; const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) return;
      const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
      add({ x: a.x + t * dx, y: a.y + t * dy }, 4);
    });
    if (modes.has('Tangent') && (entity.kind === 'circle' || entity.kind === 'arc')) {
      const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 }; const radius = entity.r ?? 0;
      const dx = point.x - center.x; const dy = point.y - center.y; const fromCenter = Math.hypot(dx, dy);
      if (fromCenter >= radius && radius > 0) {
        const angle = Math.atan2(dy, dx); const offset = Math.acos(Math.min(1, radius / fromCenter));
        [angle - offset, angle + offset].forEach((tangentAngle) => {
          const candidate = { x: center.x + Math.cos(tangentAngle) * radius, y: center.y + Math.sin(tangentAngle) * radius };
          if (entity.kind !== 'arc' || pointOnArc(candidate, entity)) add(candidate, 5);
        });
      }
    }
  }
  if (modes.has('Intersection')) {
    const segments = entities.flatMap((entity) => entitySegments(entity));
    for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
      const intersection = segmentIntersection(...segments[i], ...segments[j]);
      if (intersection) add(intersection, 0);
    }
    const circles = entities.filter((entity) => entity.kind === 'circle' || entity.kind === 'arc');
    for (const [a, b] of segments) for (const circle of circles) {
      const center = { x: circle.cx ?? 0, y: circle.cy ?? 0 };
      circleLineIntersections(center, circle.r ?? 0, a, b).forEach((candidate) => {
        if (circle.kind !== 'arc' || pointOnArc(candidate, circle)) add(candidate, 0);
      });
    }
    for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) {
      const a = circles[i]; const b = circles[j];
      circleCircleIntersections({ x: a.cx ?? 0, y: a.cy ?? 0 }, a.r ?? 0, { x: b.cx ?? 0, y: b.cy ?? 0 }, b.r ?? 0).forEach((candidate) => {
        if ((a.kind !== 'arc' || pointOnArc(candidate, a)) && (b.kind !== 'arc' || pointOnArc(candidate, b))) add(candidate, 0);
      });
    }
  }
  return candidates.sort((a, b) => a.priority - b.priority || distance(point, a.point) - distance(point, b.point))[0]?.point ?? point;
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

export function entityPerimeter(entity: CadEntity): number {
  if (entity.kind === 'circle') return 2 * Math.PI * (entity.r ?? 0);
  if (entity.kind === 'ellipse') {
    const a = entity.rx ?? 0; const b = entity.ry ?? 0;
    return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  }
  const segments = entitySegments(entity);
  return segments.reduce((total, [a, b]) => total + distance(a, b), 0);
}

export function entityArea(entity: CadEntity): number {
  if (entity.kind === 'circle') return Math.PI * (entity.r ?? 0) ** 2;
  if (entity.kind === 'ellipse') return Math.PI * (entity.rx ?? 0) * (entity.ry ?? 0);
  if (entity.kind === 'rect' || entity.kind === 'hatch') return Math.abs((entity.width ?? 0) * (entity.height ?? 0));
  if (entity.kind === 'polygon') return polygonArea(entity.points ?? []);
  if (entity.kind === 'polyline') {
    const points = entity.points ?? [];
    if (points.length < 4 || distance(points[0], points[points.length - 1]) > 1e-8) return 0;
    return polygonArea(points.slice(0, -1));
  }
  return 0;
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
