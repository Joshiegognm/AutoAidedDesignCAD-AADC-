import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as React from 'react';
import { Activity, Check, ChevronDown, Command, Crosshair, Download, Eye, EyeOff, FileDown, FileUp, FolderOpen, Grid2X2, Layers, Lock, Magnet, Maximize, Menu, MousePointer2, PanelRightClose, Plus, Redo2, Save, Trash2, Undo2, ZoomIn, ZoomOut, Box } from 'lucide-react';
import type { CadEntity, CadLayer, CadProject, Point } from '../../shared/cad';
import { defaultLayer, newProject } from '../../shared/cad';
import { angleBetween, distance, entityBounds, getLayer, lineIntersection, makeDxf, midpoint, parseDxf, polygonArea, snapPoint, transformEntity, uid } from './cad/engine';

type ToolId =
  | 'select' | 'line' | 'polyline' | 'rectangle' | 'circle' | 'arc' | 'ellipse' | 'polygon' | 'point' | 'text' | 'hatch' | 'spline'
  | 'erase' | 'move' | 'copy' | 'rotate' | 'scale' | 'mirror' | 'offset' | 'trim' | 'extend' | 'fillet' | 'chamfer' | 'stretch' | 'array' | 'align' | 'break' | 'join' | 'explode' | 'group' | 'ungroup'
  | 'dimensionLinear' | 'dimensionAligned' | 'dimensionRadius' | 'dimensionDiameter' | 'dimensionAngular' | 'measureDistance' | 'measureArea'
  | 'layerCreate' | 'layerCurrent' | 'layerVisibility' | 'layerLock' | 'layerProperties'
  | 'grid' | 'snap' | 'ortho' | 'pan' | 'zoomIn' | 'zoomOut' | 'zoomExtents';
type ToolCategory = 'Draw' | 'Modify' | 'Annotate' | 'Layers' | 'View';
type ToolDef = { id: ToolId; label: string; shortcut?: string; category: ToolCategory; hint: string; glyph: string };
type ViewBox = { x: number; y: number; w: number; h: number };

const tools: ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'V', category: 'Draw', hint: 'Select entities and build a selection set', glyph: '↖' },
  { id: 'line', label: 'Line', shortcut: 'L', category: 'Draw', hint: 'Draw a straight line between two points', glyph: '╱' },
  { id: 'polyline', label: 'Polyline', shortcut: 'PL', category: 'Draw', hint: 'Create a connected multi-segment line; press Enter to finish', glyph: '⌁' },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'REC', category: 'Draw', hint: 'Draw a rectangle from opposite corners', glyph: '▱' },
  { id: 'circle', label: 'Circle', shortcut: 'C', category: 'Draw', hint: 'Specify a center and radius point', glyph: '○' },
  { id: 'arc', label: 'Arc', shortcut: 'A', category: 'Draw', hint: 'Specify center, start point, and end point', glyph: '◔' },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'EL', category: 'Draw', hint: 'Specify center and two radii', glyph: '⬭' },
  { id: 'polygon', label: 'Polygon', shortcut: 'POL', category: 'Draw', hint: 'Create a regular six-sided polygon', glyph: '⬡' },
  { id: 'point', label: 'Point', shortcut: 'PO', category: 'Draw', hint: 'Place a point marker', glyph: '·' },
  { id: 'text', label: 'Text', shortcut: 'T', category: 'Draw', hint: 'Place a text annotation', glyph: 'T' },
  { id: 'hatch', label: 'Hatch', shortcut: 'H', category: 'Draw', hint: 'Create a hatched rectangular area', glyph: '▨' },
  { id: 'spline', label: 'Spline', shortcut: 'SPL', category: 'Draw', hint: 'Create a smooth curve through picked points; Enter to finish', glyph: '∿' },
  { id: 'erase', label: 'Erase', shortcut: 'E', category: 'Modify', hint: 'Remove an entity from the drawing', glyph: '⌫' },
  { id: 'move', label: 'Move', shortcut: 'M', category: 'Modify', hint: 'Pick a base point and destination for the selection', glyph: '✥' },
  { id: 'copy', label: 'Copy', shortcut: 'CO', category: 'Modify', hint: 'Duplicate the selection by a displacement', glyph: '▣' },
  { id: 'rotate', label: 'Rotate', shortcut: 'RO', category: 'Modify', hint: 'Pick a pivot, then set the rotation angle', glyph: '↻' },
  { id: 'scale', label: 'Scale', shortcut: 'SC', category: 'Modify', hint: 'Scale the selection around a base point', glyph: '⤢' },
  { id: 'mirror', label: 'Mirror', shortcut: 'MI', category: 'Modify', hint: 'Define a mirror axis with two points', glyph: '⇋' },
  { id: 'offset', label: 'Offset', shortcut: 'O', category: 'Modify', hint: 'Create a parallel copy of a selected line', glyph: '═' },
  { id: 'trim', label: 'Trim', shortcut: 'TR', category: 'Modify', hint: 'Trim a line at its intersection with another line', glyph: '✂' },
  { id: 'extend', label: 'Extend', shortcut: 'EX', category: 'Modify', hint: 'Extend a line to the intersection with a boundary', glyph: '↗' },
  { id: 'fillet', label: 'Fillet', shortcut: 'F', category: 'Modify', hint: 'Join two selected lines with a corner treatment', glyph: '⌒' },
  { id: 'chamfer', label: 'Chamfer', shortcut: 'CHA', category: 'Modify', hint: 'Bevel the intersection of two selected lines', glyph: '／' },
  { id: 'stretch', label: 'Stretch', shortcut: 'S', category: 'Modify', hint: 'Move selected geometry by a displacement', glyph: '↔' },
  { id: 'array', label: 'Array', shortcut: 'AR', category: 'Modify', hint: 'Create a row of copies at a chosen spacing', glyph: '▦' },
  { id: 'align', label: 'Align', shortcut: 'AL', category: 'Modify', hint: 'Move the selection between matching reference points', glyph: '⊞' },
  { id: 'break', label: 'Break', shortcut: 'BR', category: 'Modify', hint: 'Break/remove a selected entity', glyph: '⌁' },
  { id: 'join', label: 'Join', shortcut: 'J', category: 'Modify', hint: 'Join two selected line segments into a polyline', glyph: '⛓' },
  { id: 'explode', label: 'Explode', shortcut: 'X', category: 'Modify', hint: 'Split a polyline into individual line segments', glyph: '⤨' },
  { id: 'group', label: 'Group', shortcut: 'G', category: 'Modify', hint: 'Group the selected entities', glyph: '▧' },
  { id: 'ungroup', label: 'Ungroup', shortcut: 'UG', category: 'Modify', hint: 'Remove group membership from selected entities', glyph: '▤' },
  { id: 'dimensionLinear', label: 'Linear dim', shortcut: 'DLI', category: 'Annotate', hint: 'Dimension the horizontal or vertical distance between two points', glyph: '↔' },
  { id: 'dimensionAligned', label: 'Aligned dim', shortcut: 'DAL', category: 'Annotate', hint: 'Dimension the true distance between two points', glyph: '⟋' },
  { id: 'dimensionRadius', label: 'Radius dim', shortcut: 'DRA', category: 'Annotate', hint: 'Create a radius dimension from a circle center to its edge', glyph: 'R' },
  { id: 'dimensionDiameter', label: 'Diameter dim', shortcut: 'DDI', category: 'Annotate', hint: 'Create a diameter dimension on a circle', glyph: 'Ø' },
  { id: 'dimensionAngular', label: 'Angular dim', shortcut: 'DAN', category: 'Annotate', hint: 'Measure an angle between two rays', glyph: '∠' },
  { id: 'measureDistance', label: 'Distance', shortcut: 'ME', category: 'Annotate', hint: 'Measure the distance between two points', glyph: '↔' },
  { id: 'measureArea', label: 'Area', shortcut: 'AREA', category: 'Annotate', hint: 'Measure an area by picking polygon vertices; Enter to finish', glyph: '▱' },
  { id: 'layerCreate', label: 'New layer', shortcut: 'LA+', category: 'Layers', hint: 'Create a new drafting layer', glyph: '+' },
  { id: 'layerCurrent', label: 'Set current', shortcut: 'LA', category: 'Layers', hint: 'Choose the active drawing layer', glyph: '●' },
  { id: 'layerVisibility', label: 'Layer visibility', shortcut: 'LAYISO', category: 'Layers', hint: 'Toggle visibility of the active layer', glyph: '◉' },
  { id: 'layerLock', label: 'Lock layer', shortcut: 'LAYLOCK', category: 'Layers', hint: 'Lock or unlock the active layer', glyph: '▣' },
  { id: 'layerProperties', label: 'Layer properties', shortcut: 'LAYERP', category: 'Layers', hint: 'Edit active layer color, linetype, and lineweight', glyph: '⚙' },
  { id: 'grid', label: 'Grid', shortcut: 'F7', category: 'View', hint: 'Toggle the drafting grid', glyph: '#' },
  { id: 'snap', label: 'Snap', shortcut: 'F9', category: 'View', hint: 'Toggle 10-unit point snapping', glyph: '⌖' },
  { id: 'ortho', label: 'Ortho', shortcut: 'F8', category: 'View', hint: 'Constrain new segments to horizontal or vertical directions', glyph: '⊥' },
  { id: 'pan', label: 'Pan', shortcut: 'P', category: 'View', hint: 'Drag the canvas to move around the drawing', glyph: '✋' },
  { id: 'zoomIn', label: 'Zoom in', shortcut: '+', category: 'View', hint: 'Zoom in around the drawing center', glyph: '+' },
  { id: 'zoomOut', label: 'Zoom out', shortcut: '-', category: 'View', hint: 'Zoom out around the drawing center', glyph: '−' },
  { id: 'zoomExtents', label: 'Zoom extents', shortcut: 'ZE', category: 'View', hint: 'Fit all drawing geometry in the viewport', glyph: '⛶' }
];

const toolCategories: ToolCategory[] = ['Draw', 'Modify', 'Annotate', 'Layers', 'View'];
const commandAliases: Record<string, ToolId> = Object.fromEntries(tools.flatMap((tool) => [[tool.label.toLowerCase(), tool.id], [tool.shortcut?.toLowerCase() ?? '', tool.id], [tool.id.toLowerCase(), tool.id]]).filter(([key]) => key)) as Record<string, ToolId>;
const lineDash = (lineType: string) => lineType === 'dashed' ? '9 6' : lineType === 'dotted' ? '2 5' : undefined;
const fmt = (number: number) => Number(number.toFixed(2)).toString();
function pointerToWorld(clientX: number, clientY: number, rect: DOMRect, view: ViewBox): Point {
  const scale = Math.min(rect.width / view.w, rect.height / view.h);
  const drawnWidth = view.w * scale; const drawnHeight = view.h * scale;
  const offsetX = (rect.width - drawnWidth) / 2; const offsetY = (rect.height - drawnHeight) / 2;
  return { x: view.x + (clientX - rect.left - offsetX) / drawnWidth * view.w, y: view.y + (clientY - rect.top - offsetY) / drawnHeight * view.h };
}

function arcPath(entity: CadEntity) {
  const cx = entity.cx ?? 0; const cy = entity.cy ?? 0; const r = entity.r ?? 1;
  const start = entity.startAngle ?? 0; const end = entity.endAngle ?? Math.PI;
  const a = { x: cx + Math.cos(start) * r, y: cy + Math.sin(start) * r };
  const b = { x: cx + Math.cos(end) * r, y: cy + Math.sin(end) * r };
  let span = end - start; while (span < 0) span += Math.PI * 2;
  const large = span > Math.PI ? 1 : 0;
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`;
}

function smoothPath(points: Point[]) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const m = midpoint(points[i], points[i + 1]);
    d += ` Q ${points[i].x} ${points[i].y} ${m.x} ${m.y}`;
  }
  const last = points[points.length - 1]; d += ` T ${last.x} ${last.y}`;
  return d;
}

function EntityShape({ entity, layer, selected }: { entity: CadEntity; layer: CadLayer; selected: boolean }) {
  if (!layer.visible) return null;
  const stroke = selected ? '#5aa9ff' : entity.stroke ?? layer.color;
  const strokeWidth = selected ? 2.5 : entity.strokeWidth ?? layer.lineWeight;
  const dash = entity.dash ?? lineDash(layer.lineType);
  const common = { stroke, strokeWidth, strokeDasharray: dash, fill: 'none', vectorEffect: 'non-scaling-stroke' as const, 'data-entity-id': entity.id, className: 'cad-entity' };
  switch (entity.kind) {
    case 'line': return <line {...common} x1={entity.x ?? 0} y1={entity.y ?? 0} x2={(entity.x ?? 0) + (entity.width ?? 0)} y2={(entity.y ?? 0) + (entity.height ?? 0)} />;
    case 'polyline': return <polyline {...common} points={(entity.points ?? []).map((p) => `${p.x},${p.y}`).join(' ')} />;
    case 'polygon': return <polygon {...common} points={(entity.points ?? []).map((p) => `${p.x},${p.y}`).join(' ')} />;
    case 'rect': return <rect {...common} x={entity.x ?? 0} y={entity.y ?? 0} width={entity.width ?? 0} height={entity.height ?? 0} />;
    case 'hatch': return <rect {...common} x={entity.x ?? 0} y={entity.y ?? 0} width={entity.width ?? 0} height={entity.height ?? 0} fill="url(#hatchPattern)" />;
    case 'circle': return <circle {...common} cx={entity.cx ?? 0} cy={entity.cy ?? 0} r={entity.r ?? 0} />;
    case 'arc': return <path {...common} d={arcPath(entity)} />;
    case 'ellipse': return <ellipse {...common} cx={entity.cx ?? 0} cy={entity.cy ?? 0} rx={entity.rx ?? 0} ry={entity.ry ?? 0} />;
    case 'point': return <g {...common}><circle cx={entity.x ?? 0} cy={entity.y ?? 0} r="3" fill={stroke} /><path d={`M ${(entity.x ?? 0) - 7} ${entity.y ?? 0} H ${(entity.x ?? 0) + 7} M ${entity.x ?? 0} ${(entity.y ?? 0) - 7} V ${(entity.y ?? 0) + 7}`} /></g>;
    case 'text': return <text {...common} x={entity.x ?? 0} y={entity.y ?? 0} fontSize={entity.fontSize ?? 14} fill={stroke} stroke="none" className="cad-text">{entity.text}</text>;
    case 'spline': return <path {...common} d={smoothPath(entity.points ?? [])} />;
    case 'dimension': {
      const pts = entity.points ?? []; if (pts.length < 2) return null;
      const a = pts[0]; const b = pts[1]; const mid = midpoint(a, b); const len = distance(a, b);
      const angle = pts.length >= 3 ? Math.abs((angleBetween(a, pts[2]) - angleBetween(a, b)) * 180 / Math.PI) : 0;
      const label = entity.dimensionType === 'radius' ? `R${fmt(len)}` : entity.dimensionType === 'diameter' ? `Ø${fmt(len * 2)}` : entity.dimensionType === 'angular' ? `${fmt(Math.min(angle, 360 - angle))}°` : fmt(len);
      const offset = entity.meta?.offset === 'y' ? { x: 0, y: -16 } : { x: 0, y: 16 };
      return <g {...common}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />{pts.length >= 3 && <line x1={a.x} y1={a.y} x2={pts[2].x} y2={pts[2].y} />}<line x1={a.x - 3} y1={a.y - 6} x2={a.x + 3} y2={a.y + 6} /><line x1={b.x - 3} y1={b.y - 6} x2={b.x + 3} y2={b.y + 6} /><text x={mid.x + offset.x} y={mid.y + offset.y} fill={stroke} stroke="none" fontSize="10" textAnchor="middle" className="cad-text">{label}</text></g>;
    }
    default: return null;
  }
}

function App() {
  const [project, setProject] = useState<CadProject | null>(null);
  const [projectList, setProjectList] = useState<CadProject[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tool, setTool] = useState<ToolId>('select');
  const [query, setQuery] = useState('');
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [previewPoint, setPreviewPoint] = useState<Point | null>(null);
  const [view, setView] = useState<ViewBox>({ x: -420, y: -280, w: 840, h: 560 });
  const [gridOn, setGridOn] = useState(true);
  const [snapOn, setSnapOn] = useState(true);
  const [orthoOn, setOrthoOn] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [activeCategory, setActiveCategory] = useState<ToolCategory>('Draw');
  const [activeLayerId, setActiveLayerId] = useState('layer-0');
  const [status, setStatus] = useState('Ready. Choose a tool or type a command.');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [mouseWorld, setMouseWorld] = useState<Point>({ x: 0, y: 0 });
  const [undoStack, setUndoStack] = useState<CadEntity[][]>([]);
  const [redoStack, setRedoStack] = useState<CadEntity[][]>([]);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showLayers, setShowLayers] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const panRef = useRef<{ point: Point; view: ViewBox } | null>(null);
  const projectRef = useRef<CadProject | null>(null);

  const entities = project?.entities ?? [];
  const layers = project?.layers ?? [defaultLayer()];
  const activeLayer = getLayer(layers, activeLayerId);
  const selectedEntities = entities.filter((entity) => selectedIds.includes(entity.id));
  const selectedTool = tools.find((item) => item.id === tool)!;

  useEffect(() => { projectRef.current = project; }, [project]);

  const updateProject = useCallback((updater: (current: CadProject) => CadProject) => {
    setProject((current) => current ? { ...updater(current), updatedAt: new Date().toISOString() } : current);
    setSaveState('unsaved');
  }, []);

  const commitEntities = useCallback((next: CadEntity[]) => {
    setUndoStack((stack) => [...stack.slice(-39), entities.map((item) => structuredClone(item))]);
    setRedoStack([]);
    updateProject((current) => ({ ...current, entities: next }));
  }, [entities, updateProject]);

  const chooseTool = (id: ToolId) => {
    if (id === 'grid') { setGridOn((v) => !v); setStatus(`Grid ${gridOn ? 'off' : 'on'}`); return; }
    if (id === 'snap') { setSnapOn((v) => !v); setStatus(`Snap ${snapOn ? 'off' : 'on'}`); return; }
    if (id === 'ortho') { setOrthoOn((v) => !v); setStatus(`Ortho ${orthoOn ? 'off' : 'on'}`); return; }
    if (id === 'zoomIn' || id === 'zoomOut') {
      const factor = id === 'zoomIn' ? 0.78 : 1.28;
      setView((v) => { const w = v.w * factor; const h = v.h * factor; return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h }; });
      return;
    }
    if (id === 'zoomExtents') { zoomExtents(); return; }
    if (id === 'layerCreate') { createLayer(); return; }
    if (id === 'layerCurrent') { setShowLayers(true); setStatus('Choose the active layer in the Layers panel.'); return; }
    if (id === 'layerVisibility') { toggleLayerVisibility(); return; }
    if (id === 'layerLock') { toggleLayerLock(); return; }
    if (id === 'layerProperties') { editLayerProperties(); return; }
    if (id === 'group' || id === 'ungroup') { setGrouping(id); return; }
    setTool(id); setDraftPoints([]); setPreviewPoint(null);
    setStatus(`${tools.find((item) => item.id === id)?.label}: ${tools.find((item) => item.id === id)?.hint ?? ''}`);
  };

  const zoomExtents = useCallback(() => {
    if (!entities.length) { setView({ x: -420, y: -280, w: 840, h: 560 }); return; }
    const bounds = entities.map(entityBounds);
    const minX = Math.min(...bounds.map((b) => b.minX)); const minY = Math.min(...bounds.map((b) => b.minY));
    const maxX = Math.max(...bounds.map((b) => b.maxX)); const maxY = Math.max(...bounds.map((b) => b.maxY));
    const width = Math.max(maxX - minX, 120); const height = Math.max(maxY - minY, 80);
    const padding = 1.25; const ratio = 1.4;
    const w = Math.max(width * padding, height * ratio * padding); const h = w / ratio;
    setView({ x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h });
  }, [entities]);

  const createLayer = useCallback(() => {
    if (!project) return;
    const name = window.prompt('New layer name', `Layer ${layers.length}`)?.trim();
    if (!name) return;
    if (layers.some((layer) => layer.name.toLowerCase() === name.toLowerCase())) { setStatus('A layer with that name already exists.'); return; }
    const layer: CadLayer = { id: uid(), name, color: '#7bb7ff', visible: true, locked: false, lineType: 'solid', lineWeight: 1.6 };
    updateProject((current) => ({ ...current, layers: [...current.layers, layer] }));
    setActiveLayerId(layer.id); setStatus(`Created layer ${name}.`);
  }, [project, layers, updateProject]);

  const toggleLayerVisibility = useCallback(() => {
    if (!project) return;
    updateProject((current) => ({ ...current, layers: current.layers.map((layer) => layer.id === activeLayerId ? { ...layer, visible: !layer.visible } : layer) }));
    setStatus(`${activeLayer.name} visibility toggled.`);
  }, [project, activeLayerId, activeLayer.name, updateProject]);

  const toggleLayerLock = useCallback(() => {
    if (!project) return;
    updateProject((current) => ({ ...current, layers: current.layers.map((layer) => layer.id === activeLayerId ? { ...layer, locked: !layer.locked } : layer) }));
    setStatus(`${activeLayer.name} lock toggled.`);
  }, [project, activeLayerId, activeLayer.name, updateProject]);

  const editLayerProperties = useCallback(() => {
    if (!project) return;
    const color = window.prompt('Layer color (CSS hex)', activeLayer.color);
    if (!color) return;
    const lineType = window.prompt('Linetype: solid, dashed, or dotted', activeLayer.lineType) as CadLayer['lineType'] | null;
    const lineWeight = Number(window.prompt('Lineweight in pixels', String(activeLayer.lineWeight)) ?? activeLayer.lineWeight);
    updateProject((current) => ({ ...current, layers: current.layers.map((layer) => layer.id === activeLayerId ? { ...layer, color, lineType: ['solid', 'dashed', 'dotted'].includes(lineType ?? '') ? lineType! : layer.lineType, lineWeight: Number.isFinite(lineWeight) ? Math.max(0.5, Math.min(8, lineWeight)) : layer.lineWeight } : layer) }));
    setStatus(`Updated ${activeLayer.name} properties.`);
  }, [project, activeLayer, activeLayerId, updateProject]);

  const setGrouping = useCallback((mode: 'group' | 'ungroup') => {
    if (!selectedIds.length) { setStatus('Select one or more entities first.'); return; }
    const groupId = mode === 'group' ? uid() : undefined;
    commitEntities(entities.map((entity) => selectedIds.includes(entity.id) ? { ...entity, groupId } : entity));
    setStatus(mode === 'group' ? `Grouped ${selectedIds.length} entities.` : 'Ungrouped selected entities.');
    setTool('select');
  }, [selectedIds, entities, commitEntities]);

  const pointFromEvent = useCallback((event: React.PointerEvent<SVGSVGElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    const point = pointerToWorld(event.clientX, event.clientY, rect, view);
    let adjusted = snapOn ? snapPoint(point, 10) : point;
    if (orthoOn && draftPoints.length) {
      const start = draftPoints[draftPoints.length - 1];
      adjusted = Math.abs(adjusted.x - start.x) >= Math.abs(adjusted.y - start.y) ? { ...adjusted, y: start.y } : { ...adjusted, x: start.x };
    }
    return adjusted;
  }, [view, snapOn, orthoOn, draftPoints]);

  const makeEntity = useCallback((kind: CadEntity['kind'], extra: Partial<CadEntity>): CadEntity => ({ id: uid(), kind, layerId: activeLayerId, ...extra }), [activeLayerId]);

  const completeDrawing = useCallback((id: ToolId, points: Point[]) => {
    if (!project) return;
    const a = points[0]; const b = points[1] ?? a; const c = points[2] ?? b;
    let nextEntity: CadEntity | null = null;
    if (id === 'line') nextEntity = makeEntity('line', { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y });
    else if (id === 'rectangle' || id === 'hatch') nextEntity = makeEntity(id === 'hatch' ? 'hatch' : 'rect', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });
    else if (id === 'circle') nextEntity = makeEntity('circle', { cx: a.x, cy: a.y, r: distance(a, b) });
    else if (id === 'arc') nextEntity = makeEntity('arc', { cx: a.x, cy: a.y, r: distance(a, b), startAngle: angleBetween(a, b), endAngle: angleBetween(a, c) });
    else if (id === 'ellipse') nextEntity = makeEntity('ellipse', { cx: a.x, cy: a.y, rx: Math.abs(b.x - a.x), ry: Math.abs(b.y - a.y) });
    else if (id === 'polygon') {
      const radius = distance(a, b); const count = 6;
      const vertices = Array.from({ length: count }, (_, i) => ({ x: a.x + Math.cos(i * Math.PI * 2 / count) * radius, y: a.y + Math.sin(i * Math.PI * 2 / count) * radius }));
      nextEntity = makeEntity('polygon', { points: vertices });
    } else if (id === 'dimensionLinear' || id === 'dimensionAligned' || id === 'dimensionRadius' || id === 'dimensionDiameter' || id === 'dimensionAngular') {
      const dimensionType = id === 'dimensionLinear' ? 'linear' : id === 'dimensionAligned' ? 'aligned' : id === 'dimensionRadius' ? 'radius' : id === 'dimensionDiameter' ? 'diameter' : 'angular';
      nextEntity = makeEntity('dimension', { points: id === 'dimensionAngular' ? [a, b, c] : [a, b], dimensionType, meta: { offset: 'y' } });
    }
    if (nextEntity) { commitEntities([...entities, nextEntity]); setStatus(`${tools.find((item) => item.id === id)?.label} created.`); }
  }, [project, makeEntity, commitEntities, entities]);

  const applyTransform = useCallback((id: ToolId, points: Point[], affectedIds: string[]) => {
    if (!affectedIds.length) { setStatus('Select geometry first, then repeat the command.'); return; }
    const origin = points[0]; const target = points[1];
    let next = entities;
    if (id === 'move' || id === 'stretch' || id === 'align') {
      if (!target) return;
      next = entities.map((entity) => affectedIds.includes(entity.id) ? transformEntity(entity, { type: 'move', origin, target }) : entity);
    } else if (id === 'copy') {
      if (!target) return;
      const copies = entities.filter((entity) => affectedIds.includes(entity.id)).map((entity) => ({ ...transformEntity(entity, { type: 'move', origin, target }), id: uid(), groupId: undefined }));
      next = [...entities, ...copies]; setSelectedIds(copies.map((entity) => entity.id));
    } else if (id === 'rotate') {
      if (!target) return;
      const angle = angleBetween(origin, target);
      next = entities.map((entity) => affectedIds.includes(entity.id) ? transformEntity(entity, { type: 'rotate', origin, angle }) : entity);
    } else if (id === 'scale') {
      if (!target) return;
      const factor = Math.max(0.05, distance(origin, target) / 100);
      next = entities.map((entity) => affectedIds.includes(entity.id) ? transformEntity(entity, { type: 'scale', origin, factor }) : entity);
      setStatus(`Scaled selection by ${fmt(factor)}×.`);
    } else if (id === 'mirror') {
      if (!target) return;
      const copies = entities.filter((entity) => affectedIds.includes(entity.id)).map((entity) => ({ ...transformEntity(entity, { type: 'mirror', origin, mirrorEnd: target }), id: uid(), groupId: undefined }));
      next = [...entities, ...copies]; setSelectedIds(copies.map((entity) => entity.id));
    } else if (id === 'array') {
      if (!target) return;
      const count = Math.max(2, Math.min(20, Number(window.prompt('Number of columns (2–20)', '4')) || 4));
      const dx = target.x - origin.x; const dy = target.y - origin.y;
      const originals = entities.filter((entity) => affectedIds.includes(entity.id));
      const copies = Array.from({ length: count - 1 }, (_, index) => originals.map((entity) => ({ ...transformEntity(entity, { type: 'move', origin, target: { x: origin.x + dx * (index + 1), y: origin.y + dy * (index + 1) } }), id: uid(), groupId: undefined }))).flat();
      next = [...entities, ...copies]; setSelectedIds(copies.map((entity) => entity.id));
    }
    commitEntities(next); setStatus(`${tools.find((item) => item.id === id)?.label} applied.`);
  }, [entities, commitEntities]);

  const handleCanvasPointerDown = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const point = pointFromEvent(event);
    setMouseWorld(point);
    if (tool === 'pan' || event.button === 1 || event.button === 2) {
      panRef.current = { point: { x: event.clientX, y: event.clientY }, view };
      event.currentTarget.setPointerCapture(event.pointerId); return;
    }
    const targetElement = (event.target as Element).closest?.('[data-entity-id]');
    const hitId = targetElement?.getAttribute('data-entity-id') ?? undefined;
    const hitEntity = entities.find((entity) => entity.id === hitId);
    if (hitEntity && getLayer(layers, hitEntity.layerId)?.locked && tool !== 'select') { setStatus('That entity is on a locked layer. Unlock the layer to edit it.'); return; }
    const creationTools: ToolId[] = ['line', 'polyline', 'rectangle', 'circle', 'arc', 'ellipse', 'polygon', 'point', 'text', 'hatch', 'spline', 'dimensionLinear', 'dimensionAligned', 'dimensionAngular'];
    if (!hitId && creationTools.includes(tool) && activeLayer.locked) { setStatus(`Layer ${activeLayer.name} is locked. Unlock it before drawing.`); return; }

    if (tool === 'select') {
      if (hitId) setSelectedIds((current) => event.shiftKey ? current.includes(hitId) ? current.filter((id) => id !== hitId) : [...current, hitId] : [hitId]);
      else if (!event.shiftKey) setSelectedIds([]);
      return;
    }
    if (tool === 'point') { commitEntities([...entities, makeEntity('point', { x: point.x, y: point.y })]); return; }
    if (tool === 'text') {
      const text = window.prompt('Text to place', 'Text annotation');
      if (text) commitEntities([...entities, makeEntity('text', { x: point.x, y: point.y, text, fontSize: 14 })]);
      setTool('select'); return;
    }
    if (tool === 'erase' || tool === 'break') {
      if (hitId) { commitEntities(entities.filter((entity) => entity.id !== hitId)); setSelectedIds((current) => current.filter((id) => id !== hitId)); setStatus('Entity erased.'); }
      else setStatus('Click an entity to erase it.');
      return;
    }
    if (tool === 'explode') {
      const target = entities.find((entity) => entity.id === hitId);
      if (target && ['polyline', 'polygon'].includes(target.kind) && target.points && target.points.length > 1) {
        const segments = target.points.slice(0, -1).map((p, index) => makeEntity('line', { x: p.x, y: p.y, width: target.points![index + 1].x - p.x, height: target.points![index + 1].y - p.y }));
        commitEntities([...entities.filter((entity) => entity.id !== hitId), ...segments]); setStatus('Polyline exploded into line segments.');
      } else setStatus('Select a polyline or polygon to explode.');
      return;
    }
    if (tool === 'offset') {
      const entity = entities.find((item) => item.id === hitId);
      if (entity?.kind === 'line') {
        const a = { x: entity.x ?? 0, y: entity.y ?? 0 }; const b = { x: a.x + (entity.width ?? 0), y: a.y + (entity.height ?? 0) };
        const length = distance(a, b) || 1; const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
        const side = Math.sign((point.x - a.x) * normal.x + (point.y - a.y) * normal.y) || 1;
        const amount = Math.max(1, Number(window.prompt('Offset distance', '20')) || 20) * side;
        const copy = makeEntity('line', { x: a.x + normal.x * amount, y: a.y + normal.y * amount, width: b.x - a.x, height: b.y - a.y });
        commitEntities([...entities, copy]); setStatus('Parallel line created.');
      } else setStatus('Click a line entity to offset it.');
      return;
    }
    if (tool === 'trim' || tool === 'extend') {
      const entity = entities.find((item) => item.id === hitId);
      if (entity?.kind !== 'line') { setStatus('Choose a line entity.'); return; }
      if (!draftPoints.length) { setDraftPoints([{ x: entity.x ?? 0, y: entity.y ?? 0 }, { x: (entity.x ?? 0) + (entity.width ?? 0), y: (entity.y ?? 0) + (entity.height ?? 0) }]); setStatus('Now click a crossing/boundary line.'); return; }
      const first = draftPoints[0]; const second = draftPoints[1];
      const boundaryA = { x: entity.x ?? 0, y: entity.y ?? 0 }; const boundaryB = { x: boundaryA.x + (entity.width ?? 0), y: boundaryA.y + (entity.height ?? 0) };
      const intersection = lineIntersection(first, second, boundaryA, boundaryB);
      if (!intersection) { setStatus('These two lines do not intersect.'); setDraftPoints([]); return; }
      const old = entities.find((item) => item.id !== hitId && item.kind === 'line' && Math.abs((item.x ?? 0) - first.x) < 1e-6 && Math.abs((item.y ?? 0) - first.y) < 1e-6);
      const target = old ?? entities.find((item) => item.kind === 'line' && Math.abs((item.x ?? 0) - first.x) < 1e-6 && Math.abs((item.y ?? 0) - first.y) < 1e-6);
      if (target) {
        const start = { x: target.x ?? 0, y: target.y ?? 0 }; const end = { x: start.x + (target.width ?? 0), y: start.y + (target.height ?? 0) };
        const keepStart = distance(start, point) < distance(end, point);
        const chosen = tool === 'trim' ? (keepStart ? intersection : start) : (keepStart ? start : intersection);
        const other = tool === 'trim' ? (keepStart ? end : intersection) : (keepStart ? intersection : end);
        commitEntities(entities.map((item) => item.id === target.id ? { ...item, x: chosen.x, y: chosen.y, width: other.x - chosen.x, height: other.y - chosen.y } : item));
      } else setStatus('Could not resolve the target line.');
      setDraftPoints([]); return;
    }
    if (tool === 'fillet' || tool === 'chamfer') {
      if (!hitId) { setStatus(`Click a line to ${tool}.`); return; }
      const currentIds = selectedIds.includes(hitId) ? selectedIds : [...selectedIds, hitId];
      setSelectedIds(currentIds);
      if (currentIds.length >= 2) {
        const lineEntities = entities.filter((item) => currentIds.includes(item.id) && item.kind === 'line');
        if (lineEntities.length >= 2) {
          const first = lineEntities[0]; const second = lineEntities[1];
          const a1 = { x: first.x ?? 0, y: first.y ?? 0 }; const a2 = { x: a1.x + (first.width ?? 0), y: a1.y + (first.height ?? 0) };
          const b1 = { x: second.x ?? 0, y: second.y ?? 0 }; const b2 = { x: b1.x + (second.width ?? 0), y: b1.y + (second.height ?? 0) };
          const intersection = lineIntersection(a1, a2, b1, b2);
          if (intersection) {
            const d = tool === 'fillet' ? 14 : 12;
            const p1 = distance(a1, intersection) < distance(a2, intersection) ? a2 : a1;
            const p2 = distance(b1, intersection) < distance(b2, intersection) ? b2 : b1;
            const unit = (p: Point) => { const len = distance(p, intersection) || 1; return { x: intersection.x + (p.x - intersection.x) * Math.min(d, len) / len, y: intersection.y + (p.y - intersection.y) * Math.min(d, len) / len }; };
            const q1 = unit(p1); const q2 = unit(p2);
            const replacement = makeEntity('polyline', { points: [q1, q2] });
            commitEntities([...entities.filter((item) => !currentIds.includes(item.id)), replacement]); setSelectedIds([replacement.id]); setStatus(`${tool === 'fillet' ? 'Fillet' : 'Chamfer'} corner created (straight approximation).`);
          } else setStatus('Selected lines do not intersect.');
        } else setStatus('Choose two line segments.');
      }
      return;
    }
    if (tool === 'join') {
      const entity = entities.find((item) => item.id === hitId);
      if (entity?.kind !== 'line') { setStatus('Click a line segment to join.'); return; }
      if (!draftPoints.length) { setDraftPoints([{ x: entity.x ?? 0, y: entity.y ?? 0 }, { x: (entity.x ?? 0) + (entity.width ?? 0), y: (entity.y ?? 0) + (entity.height ?? 0) }]); (window as any).__aadcJoinId = hitId; setStatus('Click the second line segment.'); }
      else {
        const firstId = (window as any).__aadcJoinId as string;
        const first = entities.find((item) => item.id === firstId); const second = entity;
        if (first && second.id !== first.id && second.kind === 'line') {
          const a = draftPoints[0]; const b = draftPoints[1]; const c = { x: second.x ?? 0, y: second.y ?? 0 }; const d = { x: c.x + (second.width ?? 0), y: c.y + (second.height ?? 0) };
          const candidates = [[a, c, b, d], [a, d, b, c], [b, c, a, d], [b, d, a, c]] as Point[][];
          const best = candidates.sort((p, q) => distance(p[0], p[1]) + distance(p[2], p[3]) - distance(q[0], q[1]) - distance(q[2], q[3]))[0];
          const joined = makeEntity('polyline', { points: [best[0], best[1], best[3]] });
          commitEntities([...entities.filter((item) => item.id !== first.id && item.id !== second.id), joined]); setSelectedIds([joined.id]); setStatus('Line segments joined.');
        }
        setDraftPoints([]);
      }
      return;
    }
    if (['move', 'copy', 'rotate', 'scale', 'mirror', 'stretch', 'align', 'array'].includes(tool)) {
      let affected = selectedIds;
      if (hitId && !affected.includes(hitId)) { affected = [hitId]; setSelectedIds(affected); }
      if (!draftPoints.length) { setDraftPoints([point]); (window as any).__aadcAffectedIds = affected; setStatus('Pick the destination point.'); }
      else { applyTransform(tool, [draftPoints[0], point], (window as any).__aadcAffectedIds as string[] || affected); setDraftPoints([]); }
      return;
    }
    if (['line', 'rectangle', 'circle', 'arc', 'ellipse', 'polygon', 'hatch'].includes(tool)) {
      if (tool === 'arc' && draftPoints.length === 2) { completeDrawing(tool, [draftPoints[0], draftPoints[1], point]); setDraftPoints([]); return; }
      if (draftPoints.length === 0) { setDraftPoints([point]); return; }
      if (tool === 'arc') { setDraftPoints([...draftPoints, point]); return; }
      completeDrawing(tool, [draftPoints[0], point]); setDraftPoints([]); return;
    }
    if (tool === 'polyline' || tool === 'spline' || tool === 'measureArea') {
      setDraftPoints((current) => [...current, point]); return;
    }
    if (tool === 'measureDistance') {
      if (!draftPoints.length) { setDraftPoints([point]); return; }
      setStatus(`Distance: ${fmt(distance(draftPoints[0], point))} ${project?.units ?? 'mm'}`); setDraftPoints([]); return;
    }
    if (tool === 'dimensionLinear' || tool === 'dimensionAligned' || tool === 'dimensionAngular') {
      if (!draftPoints.length) { setDraftPoints([point]); return; }
      if (tool === 'dimensionAngular' && draftPoints.length < 2) { setDraftPoints([...draftPoints, point]); return; }
      completeDrawing(tool, tool === 'dimensionAngular' ? [draftPoints[0], draftPoints[1], point] : [draftPoints[0], point]); setDraftPoints([]); return;
    }
    if (tool === 'dimensionRadius' || tool === 'dimensionDiameter') {
      const entity = entities.find((item) => item.id === hitId);
      if (entity?.kind === 'circle') {
        const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 }; const edge = { x: center.x + (entity.r ?? 0), y: center.y };
        const dim = makeEntity('dimension', { points: [center, edge], dimensionType: tool === 'dimensionRadius' ? 'radius' : 'diameter' });
        commitEntities([...entities, dim]); setStatus(`${tool === 'dimensionRadius' ? 'Radius' : 'Diameter'} dimension created.`);
      } else setStatus('Click a circle to dimension it.');
      return;
    }
  }, [tool, pointFromEvent, view, snapOn, orthoOn, draftPoints, selectedIds, entities, layers, project, activeLayerId, makeEntity, commitEntities, completeDrawing, applyTransform]);

  const handleCanvasPointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = pointerToWorld(event.clientX, event.clientY, rect, view);
    setMouseWorld(raw);
    if (panRef.current) {
      const dx = (event.clientX - panRef.current.point.x) / rect.width * panRef.current.view.w;
      const dy = (event.clientY - panRef.current.point.y) / rect.height * panRef.current.view.h;
      setView({ ...panRef.current.view, x: panRef.current.view.x - dx, y: panRef.current.view.y - dy });
      return;
    }
    setPreviewPoint(snapOn ? snapPoint(raw, 10) : raw);
  }, [view, snapOn]);

  const handleCanvasPointerUp = useCallback(() => { panRef.current = null; }, []);

  const finishMultiPoint = useCallback(() => {
    if (tool === 'polyline' && draftPoints.length >= 2) {
      commitEntities([...entities, makeEntity('polyline', { points: draftPoints })]); setStatus('Polyline created.'); setDraftPoints([]); setTool('select');
    } else if (tool === 'spline' && draftPoints.length >= 3) {
      commitEntities([...entities, makeEntity('spline', { points: draftPoints })]); setStatus('Spline created.'); setDraftPoints([]); setTool('select');
    } else if (tool === 'measureArea' && draftPoints.length >= 3) {
      setStatus(`Area: ${fmt(polygonArea(draftPoints))} ${project?.units === 'in' ? 'in²' : 'mm²'}`); setDraftPoints([]); setTool('select');
    }
  }, [tool, draftPoints, entities, commitEntities, makeEntity, project]);

  const undo = useCallback(() => {
    if (!undoStack.length || !project) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((stack) => [...stack, entities.map((item) => structuredClone(item))]);
    setUndoStack((stack) => stack.slice(0, -1)); updateProject((current) => ({ ...current, entities: previous })); setStatus('Undo.');
  }, [undoStack, project, entities, updateProject]);
  const redo = useCallback(() => {
    if (!redoStack.length || !project) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((stack) => [...stack, entities.map((item) => structuredClone(item))]);
    setRedoStack((stack) => stack.slice(0, -1)); updateProject((current) => ({ ...current, entities: next })); setStatus('Redo.');
  }, [redoStack, project, entities, updateProject]);

  const saveProject = useCallback(async () => {
    if (!project) return;
    setSaveState('saving');
    try {
      const snapshot = project;
      const response = await fetch(`/api/projects/${snapshot.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot) });
      if (!response.ok) throw new Error('Save request failed');
      const saved = await response.json() as CadProject;
      if (projectRef.current?.updatedAt === snapshot.updatedAt) { setProject(saved); setSaveState('saved'); setStatus('Drawing saved to this workspace.'); }
      else { setSaveState('unsaved'); setStatus('Newer edits detected. Saving the latest changes next.'); }
      setProjectList((list) => [saved, ...list.filter((item) => item.id !== saved.id)]);
    } catch { setSaveState('unsaved'); setStatus('Save failed. Check that the AADC API server is running.'); }
  }, [project]);

  const createNewProject = useCallback(async () => {
    const fresh = newProject('Untitled drawing');
    try {
      const response = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fresh) });
      if (!response.ok) throw new Error('Could not create project');
      const created = await response.json() as CadProject;
      setProject(created); setProjectList((list) => [created, ...list]); setActiveLayerId(created.layers[0]?.id ?? 'layer-0'); setSelectedIds([]); setUndoStack([]); setRedoStack([]); setView({ x: -420, y: -280, w: 840, h: 560 }); setShowProjectMenu(false); setStatus('New drawing created.');
    } catch { setStatus('Could not create a drawing. Check the API server.'); }
  }, []);

  const openProject = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/projects/${id}`); if (!response.ok) throw new Error('Project not found');
      const opened = await response.json() as CadProject; setProject(opened); setActiveLayerId(opened.layers[0]?.id ?? 'layer-0'); setSelectedIds([]); setUndoStack([]); setRedoStack([]); setShowProjectMenu(false); setStatus(`Opened ${opened.name}.`); setTimeout(zoomExtents, 20);
    } catch { setStatus('Could not open that project.'); }
  }, [zoomExtents]);

  const exportDxf = useCallback(() => {
    const blob = new Blob([makeDxf(entities)], { type: 'application/dxf' });
    downloadBlob(blob, `${safeName(project?.name ?? 'drawing')}.dxf`); setStatus('DXF file exported.');
  }, [entities, project]);

  const exportSvg = useCallback(() => {
    const visible = entities.filter((entity) => getLayer(layers, entity.layerId)?.visible);
    const boxes = visible.map(entityBounds); const minX = boxes.length ? Math.min(...boxes.map((b) => b.minX)) - 30 : -400; const minY = boxes.length ? Math.min(...boxes.map((b) => b.minY)) - 30 : -260;
    const maxX = boxes.length ? Math.max(...boxes.map((b) => b.maxX)) + 30 : 400; const maxY = boxes.length ? Math.max(...boxes.map((b) => b.maxY)) + 30 : 260;
    const width = maxX - minX; const height = maxY - minY;
    const lines = visible.map((entity) => {
      const layer = getLayer(layers, entity.layerId); const color = entity.stroke ?? layer.color; const dash = lineDash(layer.lineType) ?? '';
      const common = `fill="none" stroke="${color}" stroke-width="${entity.strokeWidth ?? layer.lineWeight}" ${dash ? `stroke-dasharray="${dash}"` : ''}`;
      if (entity.kind === 'line') return `<line ${common} x1="${entity.x}" y1="${entity.y}" x2="${(entity.x ?? 0) + (entity.width ?? 0)}" y2="${(entity.y ?? 0) + (entity.height ?? 0)}"/>`;
      if (entity.kind === 'circle') return `<circle ${common} cx="${entity.cx}" cy="${entity.cy}" r="${entity.r}"/>`;
      if (entity.kind === 'rect' || entity.kind === 'hatch') return `<rect ${common} x="${entity.x}" y="${entity.y}" width="${entity.width}" height="${entity.height}"/>`;
      if (entity.kind === 'ellipse') return `<ellipse ${common} cx="${entity.cx}" cy="${entity.cy}" rx="${entity.rx}" ry="${entity.ry}"/>`;
      if (entity.kind === 'polyline' || entity.kind === 'polygon') return `<${entity.kind} ${common} points="${(entity.points ?? []).map((p) => `${p.x},${p.y}`).join(' ')}"/>`;
      if (entity.kind === 'text') return `<text x="${entity.x}" y="${entity.y}" font-size="${entity.fontSize ?? 14}" fill="${color}">${escapeXml(entity.text ?? '')}</text>`;
      if (entity.kind === 'point') return `<circle cx="${entity.x}" cy="${entity.y}" r="2.5" fill="${color}"/>`;
      if (entity.kind === 'spline') return `<polyline ${common} points="${(entity.points ?? []).map((p) => `${p.x},${p.y}`).join(' ')}"/>`;
      return '';
    }).join('\n');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}">${lines}</svg>`;
    downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${safeName(project?.name ?? 'drawing')}.svg`); setStatus('SVG drawing exported.');
  }, [entities, layers, project]);

  const importDxfFile = useCallback(async (file: File) => {
    const content = await file.text(); const imported = parseDxf(content, activeLayerId);
    if (!imported.length) { setStatus('No supported DXF entities were found in that file.'); return; }
    commitEntities([...entities, ...imported]); setStatus(`Imported ${imported.length} DXF entities.`); setTimeout(zoomExtents, 50);
  }, [activeLayerId, entities, commitEntities, zoomExtents]);

  const runCommand = useCallback(() => {
    const command = query.trim().toLowerCase(); if (!command) return;
    if (command === 'undo' || command === 'u') { undo(); setQuery(''); return; }
    if (command === 'redo') { redo(); setQuery(''); return; }
    if (command === 'save' || command === 'qsave') { void saveProject(); setQuery(''); return; }
    if (command === 'new') { void createNewProject(); setQuery(''); return; }
    const resolved = commandAliases[command];
    if (resolved) { chooseTool(resolved); setQuery(''); return; }
    setStatus(`Unknown command: ${command}. Try LINE, CIRCLE, MOVE, ERASE, or type a tool name.`); setQuery('');
  }, [query, undo, redo, saveProject, createNewProject, chooseTool]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch('/api/projects'); if (!response.ok) throw new Error('API not responding');
        const list = await response.json() as CadProject[]; if (!alive) return;
        if (list.length) { setProjectList(list); setProject(list[0]); setActiveLayerId(list[0].layers[0]?.id ?? 'layer-0'); setStatus(`Welcome back. Opened ${list[0].name}.`); }
        else {
          const fresh = newProject('First drawing');
          const create = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fresh) });
          if (!create.ok) throw new Error('API did not create the first drawing');
          const created = await create.json() as CadProject; if (!alive) return; setProject(created); setProjectList([created]);
        }
      } catch { setStatus('API unavailable. Start both app services with npm run dev.'); }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (saveState !== 'unsaved' || !project) return;
    const timer = window.setTimeout(() => { void saveProject(); }, 1100);
    return () => window.clearTimeout(timer);
  }, [saveState, project, saveProject]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (['INPUT', 'TEXTAREA'].includes(target.tagName)) {
        if (event.key === 'Enter' && target.id === 'command-input') { event.preventDefault(); runCommand(); }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void saveProject(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if (event.key === 'Escape') { setDraftPoints([]); setTool('select'); setStatus('Command cancelled.'); }
      else if (event.key === 'Enter') finishMultiPoint();
      else if (event.key === 'F7') { event.preventDefault(); setGridOn((v) => !v); }
      else if (event.key === 'F8') { event.preventDefault(); setOrthoOn((v) => !v); }
      else if (event.key === 'F9') { event.preventDefault(); setSnapOn((v) => !v); }
      else if (event.key === 'Delete' || event.key === 'Backspace') { if (selectedIds.length) { event.preventDefault(); commitEntities(entities.filter((entity) => !selectedIds.includes(entity.id))); setSelectedIds([]); setStatus('Selection deleted.'); } }
      else {
        const shortcut = tools.find((item) => item.shortcut?.toLowerCase() === event.key.toLowerCase());
        if (shortcut && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) chooseTool(shortcut.id);
      }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [runCommand, saveProject, undo, redo, finishMultiPoint, chooseTool, selectedIds, entities, commitEntities]);

  const activeEntities = useMemo(() => entities.filter((entity) => layers.some((layer) => layer.id === entity.layerId && layer.visible)), [entities, layers]);
  const minorGrid = Math.max(10, Math.round(view.w / 48 / 10) * 10);
  const canFinish = ['polyline', 'spline', 'measureArea'].includes(tool) && draftPoints.length >= (tool === 'measureArea' ? 3 : tool === 'spline' ? 3 : 2);
  const visibleTools = tools.filter((item) => item.category === activeCategory);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><span>A</span><i /></div>
          <div><div className="brand-name">AADC <span>STUDIO</span></div><div className="brand-caption">2D drafting workspace</div></div>
        </div>
        <div className="top-divider" />
        <div className="project-switcher-wrap">
          <button className="project-switcher" onClick={() => setShowProjectMenu((value) => !value)}><FolderOpen size={15} /><span>{project?.name ?? 'Loading drawing…'}</span><ChevronDown size={14} /></button>
          {showProjectMenu && <div className="project-menu"><div className="menu-heading">DRAWINGS</div>{projectList.map((item) => <button key={item.id} className={item.id === project?.id ? 'menu-item active' : 'menu-item'} onClick={() => void openProject(item.id)}><span>{item.name}</span><small>{item.entities.length} objects</small></button>)}<div className="menu-separator"/><button className="menu-item create" onClick={() => void createNewProject()}><Plus size={14}/> New drawing</button></div>}
        </div>
        <div className="top-spacer" />
        <div className={`save-indicator ${saveState}`}><span className="save-dot" />{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'All changes saved' : 'Unsaved changes'}</div>
        <button className="top-icon-button" title="Undo (Ctrl+Z)" onClick={undo} disabled={!undoStack.length}><Undo2 size={17}/></button>
        <button className="top-icon-button" title="Redo (Ctrl+Y)" onClick={redo} disabled={!redoStack.length}><Redo2 size={17}/></button>
        <button className="top-button secondary" onClick={exportDxf}><FileDown size={15}/> DXF</button>
        <button className="top-button primary" onClick={() => void saveProject()}><Save size={15}/> Save</button>
        <button className="mobile-panel-toggle" onClick={() => setPanelOpen((value) => !value)}><Menu size={18}/></button>
      </header>

      <nav className="ribbon-tabs">
        {toolCategories.map((category) => <button key={category} className={activeCategory === category ? 'ribbon-tab active' : 'ribbon-tab'} onClick={() => setActiveCategory(category)}>{category}</button>)}
        <div className="ribbon-spacer" />
        <button className="ribbon-action" onClick={() => importRef.current?.click()}><FileUp size={14}/> Import DXF</button>
        <button className="ribbon-action" onClick={exportSvg}><Download size={14}/> Export SVG</button>
      </nav>

      <main className="workspace">
        <aside className={`tool-sidebar ${panelOpen ? '' : 'collapsed'}`}>
          <div className="sidebar-heading"><span>{activeCategory.toUpperCase()} TOOLS</span><span className="tool-count">{visibleTools.length}</span></div>
          <div className="tool-list">
            {visibleTools.map((item) => <button key={item.id} className={`tool-button ${tool === item.id ? 'active' : ''}`} title={`${item.label} · ${item.hint}`} onClick={() => chooseTool(item.id)}>
              <span className="tool-glyph">{item.glyph}</span><span className="tool-label">{item.label}</span>{item.shortcut && <kbd>{item.shortcut}</kbd>}
            </button>)}
          </div>
          <div className="sidebar-footer"><div className="sidebar-footer-title">PRECISION</div>
            <button className={`precision-toggle ${gridOn ? 'on' : ''}`} onClick={() => setGridOn((v) => !v)}><Grid2X2 size={15}/> Grid <span>{gridOn ? 'ON' : 'OFF'}</span></button>
            <button className={`precision-toggle ${snapOn ? 'on' : ''}`} onClick={() => setSnapOn((v) => !v)}><Magnet size={15}/> Snap <span>{snapOn ? 'ON' : 'OFF'}</span></button>
            <button className={`precision-toggle ${orthoOn ? 'on' : ''}`} onClick={() => setOrthoOn((v) => !v)}><Crosshair size={15}/> Ortho <span>{orthoOn ? 'ON' : 'OFF'}</span></button>
          </div>
        </aside>

        <section className="drawing-area">
          <div className="drawing-toolbar">
            <div className="breadcrumb"><span>MODEL</span><span className="crumb-divider">/</span><strong>{project?.name ?? 'New drawing'}</strong></div>
            <div className="toolbar-center"><span className="tool-active-icon">{selectedTool.glyph}</span><span>{selectedTool.label}</span><span className="tool-help">{selectedTool.hint}</span></div>
            <div className="toolbar-right"><button className="canvas-tool" title="Zoom in" onClick={() => chooseTool('zoomIn')}><ZoomIn size={16}/></button><button className="canvas-tool" title="Zoom out" onClick={() => chooseTool('zoomOut')}><ZoomOut size={16}/></button><button className="canvas-tool" title="Zoom extents" onClick={() => chooseTool('zoomExtents')}><Maximize size={15}/></button><div className="thin-divider"/><button className="canvas-tool" title="Toggle properties panel" onClick={() => setShowLayers((v) => !v)}><PanelRightClose size={16}/></button></div>
          </div>

          <div className="canvas-wrap">
            <svg ref={svgRef} className={`cad-canvas ${tool !== 'select' ? 'drawing-mode' : ''} ${tool === 'pan' ? 'pan-mode' : ''}`} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove} onPointerUp={handleCanvasPointerUp} onPointerLeave={() => { if (!panRef.current) setPreviewPoint(null); }} onContextMenu={(event) => event.preventDefault()} onWheel={(event) => { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); const anchor = pointerToWorld(event.clientX, event.clientY, rect, view); const factor = event.deltaY < 0 ? 0.88 : 1.14; setView((current) => { const w = current.w * factor; const h = current.h * factor; const px = (anchor.x - current.x) / current.w; const py = (anchor.y - current.y) / current.h; return { x: anchor.x - px * w, y: anchor.y - py * h, w, h }; }); }}>
              <defs>
                <pattern id="minorGrid" width={minorGrid} height={minorGrid} patternUnits="userSpaceOnUse" patternTransform="translate(0 0)"><path d={`M ${minorGrid} 0 L 0 0 0 ${minorGrid}`} fill="none" stroke="#202b3a" strokeWidth="0.7" vectorEffect="non-scaling-stroke"/></pattern>
                <pattern id="majorGrid" width={minorGrid * 5} height={minorGrid * 5} patternUnits="userSpaceOnUse"><path d={`M ${minorGrid * 5} 0 L 0 0 0 ${minorGrid * 5}`} fill="none" stroke="#29374a" strokeWidth="0.9" vectorEffect="non-scaling-stroke"/></pattern>
                <pattern id="hatchPattern" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M -2 2 L 2 -2 M 0 8 L 8 0 M 6 10 L 10 6" stroke="#7895b5" strokeWidth="0.7" opacity="0.8"/></pattern>
              </defs>
              <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#0d131d" />
              {gridOn && <><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#minorGrid)"/><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#majorGrid)"/></>}
              <line x1={view.x} y1={0} x2={view.x + view.w} y2={0} className="axis-x" vectorEffect="non-scaling-stroke"/><line x1={0} y1={view.y} x2={0} y2={view.y + view.h} className="axis-y" vectorEffect="non-scaling-stroke"/>
              {activeEntities.map((entity) => <EntityShape key={entity.id} entity={entity} layer={getLayer(layers, entity.layerId)} selected={selectedIds.includes(entity.id)} />) }
              {selectedEntities.length > 0 && selectedEntities.map((entity) => {
                const bounds = entityBounds(entity); return <rect key={`sel-${entity.id}`} x={bounds.minX - 4} y={bounds.minY - 4} width={Math.max(8, bounds.maxX - bounds.minX + 8)} height={Math.max(8, bounds.maxY - bounds.minY + 8)} className="selection-box" vectorEffect="non-scaling-stroke"/>;
              })}
              {draftPoints.length > 0 && <g className="draft-overlay">
                {draftPoints.length > 1 && <polyline points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#58b4ff" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/>}
                {draftPoints.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3.2" fill="#62b8ff" vectorEffect="non-scaling-stroke"/>)}
                {previewPoint && <line x1={draftPoints[draftPoints.length - 1].x} y1={draftPoints[draftPoints.length - 1].y} x2={previewPoint.x} y2={previewPoint.y} stroke="#58b4ff" strokeWidth="1.2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
              </g>}
              {tool === 'point' && previewPoint && <circle cx={previewPoint.x} cy={previewPoint.y} r="4" fill="#61bbff" opacity="0.65" vectorEffect="non-scaling-stroke"/>}
              {previewPoint && <g className="crosshair"><path d={`M ${previewPoint.x - 8} ${previewPoint.y} H ${previewPoint.x + 8} M ${previewPoint.x} ${previewPoint.y - 8} V ${previewPoint.y + 8}`} stroke="#65b8ff" strokeWidth="0.8" vectorEffect="non-scaling-stroke"/><circle cx={previewPoint.x} cy={previewPoint.y} r="2" fill="#65b8ff" vectorEffect="non-scaling-stroke"/></g>}
            </svg>
            {entities.length === 0 && <div className="canvas-empty"><div className="empty-cube"><Box size={27}/></div><h2>Start drafting</h2><p>Choose a drawing tool and click in the canvas to place your first geometry.</p><div className="empty-shortcuts"><span><kbd>L</kbd> Line</span><span><kbd>C</kbd> Circle</span><span><kbd>REC</kbd> Rectangle</span></div></div>}
            <div className="canvas-coordinates"><Crosshair size={12}/><span>X {fmt(mouseWorld.x)}</span><span>Y {fmt(mouseWorld.y)}</span></div>
            <div className="canvas-scale">MODEL SPACE <span>·</span> 1:{Math.max(1, Math.round(840 / view.w * 100))}</div>
          </div>

          <div className="command-area">
            <div className="command-label"><Command size={14}/><span>COMMAND</span></div>
            <input id="command-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Type a command…  (e.g. LINE, CIRCLE, MOVE, ERASE)" onKeyDown={(event) => { if (event.key === 'Enter') runCommand(); }} />
            {canFinish && <button className="finish-command" onClick={finishMultiPoint}><Check size={13}/> Finish</button>}
            <button className="command-run" onClick={runCommand}>Run <span>↵</span></button>
          </div>
          <div className="statusbar">
            <span className="status-message"><Activity size={12}/>{status}</span>
            <div className="status-controls"><span className="status-unit" onClick={() => updateProject((current) => ({ ...current, units: current.units === 'mm' ? 'in' : 'mm' }))}>{project?.units ?? 'mm'} <ChevronDown size={11}/></span><span className={gridOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setGridOn((v) => !v)}>GRID</span><span className={snapOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setSnapOn((v) => !v)}>SNAP</span><span className={orthoOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setOrthoOn((v) => !v)}>ORTHO</span><span className="status-zoom">{Math.round(840 / view.w * 100)}%</span></div>
          </div>
        </section>

        {showLayers && <aside className="inspector">
          <div className="inspector-tabs"><button className="active"><Layers size={14}/> Layers</button><button onClick={() => setStatus(selectedIds.length ? `${selectedIds.length} entities selected.` : 'No entities selected.')}>Properties</button></div>
          <div className="panel-section">
            <div className="panel-title">LAYER MANAGER <button title="Create layer" onClick={createLayer}><Plus size={14}/></button></div>
            <div className="layer-list">{layers.map((layer) => <div key={layer.id} className={`layer-row ${activeLayerId === layer.id ? 'current' : ''}`} onClick={() => setActiveLayerId(layer.id)}>
              <span className="layer-color" style={{ background: layer.color }}/><span className="layer-name">{layer.name}</span><button title={layer.visible ? 'Hide layer' : 'Show layer'} onClick={(event) => { event.stopPropagation(); updateProject((current) => ({ ...current, layers: current.layers.map((item) => item.id === layer.id ? { ...item, visible: !item.visible } : item) })); }}>{layer.visible ? <Eye size={13}/> : <EyeOff size={13}/>}</button><button title={layer.locked ? 'Unlock layer' : 'Lock layer'} onClick={(event) => { event.stopPropagation(); updateProject((current) => ({ ...current, layers: current.layers.map((item) => item.id === layer.id ? { ...item, locked: !item.locked } : item) })); }}>{layer.locked ? <Lock size={13}/> : <span className="unlock-icon">⌑</span>}</button>
              </div>)}</div>
            <div className="layer-info"><span>Current layer</span><strong>{activeLayer.name}</strong></div>
          </div>
          <div className="panel-section">
            <div className="panel-title">SELECTION <span className="selection-count">{selectedIds.length}</span></div>
            {selectedEntities.length ? <>
              <div className="property-row"><span>Entity type</span><strong>{selectedEntities.length === 1 ? selectedEntities[0].kind : 'Multiple'}</strong></div>
              <div className="property-row"><span>Layer</span><strong>{getLayer(layers, selectedEntities[0].layerId).name}</strong></div>
              <div className="property-row"><span>Group</span><strong>{selectedEntities[0].groupId ? 'Grouped' : 'None'}</strong></div>
              <button className="inspector-action" onClick={() => { commitEntities(entities.filter((entity) => !selectedIds.includes(entity.id))); setSelectedIds([]); }}> <Trash2 size={13}/> Delete selection</button>
            </> : <div className="empty-selection"><MousePointer2 size={17}/><span>Select an object to inspect its properties.</span></div>}
          </div>
          <div className="panel-section stats-section"><div className="panel-title">DRAWING INFO</div><div className="property-row"><span>Objects</span><strong>{entities.length}</strong></div><div className="property-row"><span>Layers</span><strong>{layers.length}</strong></div><div className="property-row"><span>Units</span><strong>{project?.units ?? 'mm'}</strong></div><div className="property-row"><span>Mode</span><strong>2D Model</strong></div></div>
          <div className="inspector-bottom"><span className="online-dot"/> Local workspace storage</div>
        </aside>}
      </main>
      <input ref={importRef} type="file" accept=".dxf,.txt" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void importDxfFile(file); event.currentTarget.value = ''; }}/>
    </div>
  );
}

function downloadBlob(blob: Blob, filename: string) { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url); }
function safeName(name: string) { return name.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'drawing'; }
function escapeXml(value: string) { return value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]!)); }

export default App;
