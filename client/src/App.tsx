import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as React from 'react';
import { Activity, Check, ChevronDown, Command, Crosshair, Download, Eye, EyeOff, FileDown, FileUp, FolderOpen, Grid2X2, Laptop, Layers, Lock, Magnet, Maximize, Menu, MousePointer2, PanelRightClose, Plus, Redo2, Save, Trash2, Undo2, ZoomIn, ZoomOut, Box } from 'lucide-react';
import type { CadEntity, CadLayer, CadProject, Point } from '../../shared/cad';
import { defaultLayer, newProject } from '../../shared/cad';
import { angleBetween, distance, entityArea, entityBounds, entityContainedByPolygon, entityGripPoints, entityIntersectsPolygon, entityIntersectsRectangle, entityPerimeter, entityPoints, getLayer, lineIntersection, makeDxf, midpoint, osnapPoint, parseCoordinateInput, parseDxf, polygonArea, snapPoint, transformEntity, uid } from './cad/engine';

type ToolId =
  | 'select' | 'line' | 'polyline' | 'rectangle' | 'circle' | 'arc' | 'ellipse' | 'polygon' | 'point' | 'text' | 'hatch' | 'spline'
  | 'erase' | 'move' | 'copy' | 'rotate' | 'scale' | 'mirror' | 'offset' | 'trim' | 'extend' | 'fillet' | 'chamfer' | 'stretch' | 'array' | 'align' | 'break' | 'join' | 'explode' | 'group' | 'ungroup'
  | 'dimensionLinear' | 'dimensionAligned' | 'dimensionRadius' | 'dimensionDiameter' | 'dimensionAngular' | 'measureDistance' | 'measureArea'
  | 'layerCreate' | 'layerCurrent' | 'layerVisibility' | 'layerLock' | 'layerProperties'
  | 'grid' | 'snap' | 'ortho' | 'pan' | 'zoomIn' | 'zoomOut' | 'zoomExtents';
type ToolCategory = 'Draw' | 'Modify' | 'Annotate' | 'Layers' | 'View';
type RibbonTab = 'Home' | 'Insert' | 'Annotate' | 'Parametric' | 'View' | 'Manage';
type ToolDef = { id: ToolId; label: string; shortcut?: string; category: ToolCategory; hint: string; glyph: string };
type ViewBox = { x: number; y: number; w: number; h: number };
type SelectionGesture = { start: Point; startClient: Point; lasso: boolean; points: Point[] };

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
  { id: 'text', label: 'Text', shortcut: 'DT', category: 'Draw', hint: 'Place a text annotation', glyph: 'T' },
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
  { id: 'measureDistance', label: 'Distance', shortcut: 'DI', category: 'Annotate', hint: 'Measure the distance between two points', glyph: '↔' },
  { id: 'measureArea', label: 'Area', shortcut: 'AA', category: 'Annotate', hint: 'Measure an area by picking polygon vertices; Enter to finish', glyph: '▱' },
  { id: 'layerCreate', label: 'New layer', shortcut: '+', category: 'Layers', hint: 'Create a new drafting layer', glyph: '+' },
  { id: 'layerCurrent', label: 'Set current', shortcut: 'CLAYER', category: 'Layers', hint: 'Choose the active drawing layer', glyph: '●' },
  { id: 'layerVisibility', label: 'Layer visibility', shortcut: 'LAYOFF', category: 'Layers', hint: 'Toggle visibility of the active layer', glyph: '◉' },
  { id: 'layerLock', label: 'Lock layer', shortcut: 'LAYLCK', category: 'Layers', hint: 'Lock or unlock the active layer', glyph: '▣' },
  { id: 'layerProperties', label: 'Layer properties', shortcut: 'LAYERP', category: 'Layers', hint: 'Edit active layer color, linetype, and lineweight', glyph: '⚙' },
  { id: 'grid', label: 'Grid', shortcut: 'F7', category: 'View', hint: 'Toggle the drafting grid', glyph: '#' },
  { id: 'snap', label: 'Snap', shortcut: 'F9', category: 'View', hint: 'Toggle 10-unit point snapping', glyph: '⌖' },
  { id: 'ortho', label: 'Ortho', shortcut: 'F8', category: 'View', hint: 'Constrain new segments to horizontal or vertical directions', glyph: '⊥' },
  { id: 'pan', label: 'Pan', shortcut: 'P', category: 'View', hint: 'Drag the canvas to move around the drawing', glyph: '✋' },
  { id: 'zoomIn', label: 'Zoom in', shortcut: '+', category: 'View', hint: 'Zoom in around the drawing center', glyph: '+' },
  { id: 'zoomOut', label: 'Zoom out', shortcut: '-', category: 'View', hint: 'Zoom out around the drawing center', glyph: '−' },
  { id: 'zoomExtents', label: 'Zoom extents', shortcut: 'ZE', category: 'View', hint: 'Fit all drawing geometry in the viewport', glyph: '⛶' }
];

const ribbonTabs: RibbonTab[] = ['Home', 'Insert', 'Annotate', 'Parametric', 'View', 'Manage'];
type CommandCandidate = { command: string; label: string; alias: string; detail: string; keywords: string[]; toolId?: ToolId };
const extraAliases: Partial<Record<ToolId, string[]>> = {
  text: ['T', 'MT', 'MTEXT'], measureDistance: ['ME', 'DIST'], measureArea: ['AREA'],
  layerCreate: ['LAYER'], layerVisibility: ['LAYON', 'LAYISO'],
  zoomExtents: ['ZE']
};
const commandNames: Partial<Record<ToolId, string>> = {
  line: 'LINE', polyline: 'PLINE', rectangle: 'RECTANG', circle: 'CIRCLE', arc: 'ARC', ellipse: 'ELLIPSE',
  polygon: 'POLYGON', point: 'POINT', text: 'TEXT', hatch: 'HATCH', spline: 'SPLINE', select: 'SELECT',
  erase: 'ERASE', move: 'MOVE', copy: 'COPY', rotate: 'ROTATE', scale: 'SCALE', mirror: 'MIRROR',
  offset: 'OFFSET', trim: 'TRIM', extend: 'EXTEND', fillet: 'FILLET', chamfer: 'CHAMFER', stretch: 'STRETCH',
  array: 'ARRAY', align: 'ALIGN', break: 'BREAK', join: 'JOIN', explode: 'EXPLODE', group: 'GROUP', ungroup: 'UNGROUP',
  dimensionLinear: 'DIMLINEAR', dimensionAligned: 'DIMALIGNED', dimensionRadius: 'DIMRADIUS',
  dimensionDiameter: 'DIMDIAMETER', dimensionAngular: 'DIMANGULAR', measureDistance: 'DIST', measureArea: 'AREA',
  layerCreate: 'LAYER', layerCurrent: 'CLAYER', layerVisibility: 'LAYOFF', layerLock: 'LAYLCK', layerProperties: 'LA',
  zoomIn: 'ZOOMIN', zoomOut: 'ZOOMOUT', zoomExtents: 'ZOOM'
};
const commandAliases: Record<string, ToolId> = tools.reduce((aliases, tool) => {
  aliases[(commandNames[tool.id] ?? tool.label).toLowerCase()] = tool.id;
  aliases[tool.label.toLowerCase()] = tool.id;
  aliases[tool.id.toLowerCase()] = tool.id;
  if (tool.shortcut && !/^F\d+$/i.test(tool.shortcut)) aliases[tool.shortcut.toLowerCase()] = tool.id;
  for (const alias of extraAliases[tool.id] ?? []) aliases[alias.toLowerCase()] = tool.id;
  return aliases;
}, {} as Record<string, ToolId>);
commandAliases.measuregeom = 'measureArea';
commandAliases.ze = 'zoomExtents';
const commandCandidates: CommandCandidate[] = [
  ...tools.map((tool) => ({
    command: commandNames[tool.id] ?? tool.label.toUpperCase(),
    label: tool.label,
    alias: tool.shortcut ?? '',
    detail: `${tool.category} · ${tool.hint}`,
    keywords: [tool.label.toLowerCase(), tool.id.toLowerCase(), (commandNames[tool.id] ?? tool.label).toLowerCase(), tool.shortcut?.toLowerCase() ?? '', ...(extraAliases[tool.id] ?? []).map((alias) => alias.toLowerCase())].filter(Boolean),
    toolId: tool.id
  })),
  { command: 'UNDO', label: 'Undo', alias: 'U', detail: 'Edit command', keywords: ['undo', 'u'] },
  { command: 'REDO', label: 'Redo', alias: '', detail: 'Edit command', keywords: ['redo'] },
  { command: 'SAVE', label: 'Save drawing', alias: 'QSAVE', detail: 'File command', keywords: ['save', 'qsave'] },
  { command: 'NEW', label: 'New drawing', alias: '', detail: 'File command', keywords: ['new'] }
];
const lineDash = (lineType: string) => lineType === 'dashed' ? '9 6' : lineType === 'dotted' ? '2 5' : undefined;
const fmt = (number: number) => Number(number.toFixed(2)).toString();
function pointerToWorld(clientX: number, clientY: number, rect: DOMRect, view: ViewBox): Point {
  const scale = Math.min(rect.width / view.w, rect.height / view.h);
  const drawnWidth = view.w * scale; const drawnHeight = view.h * scale;
  const offsetX = (rect.width - drawnWidth) / 2; const offsetY = (rect.height - drawnHeight) / 2;
  return { x: view.x + (clientX - rect.left - offsetX) / drawnWidth * view.w, y: view.y + view.h - (clientY - rect.top - offsetY) / drawnHeight * view.h };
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

function signedPolygonArea(points: Point[]) {
  if (points.length < 3) return 0;
  return points.reduce((total, point, index) => {
    const next = points[(index + 1) % points.length];
    return total + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function highlightMatch(value: string, query: string) {
  const index = value.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0 || !query) return value;
  return <>{value.slice(0, index)}<b className="command-match">{value.slice(index, index + query.length)}</b>{value.slice(index + query.length)}</>;
}

function EntityShape({ entity, layer, selected, lineweightOn }: { entity: CadEntity; layer: CadLayer; selected: boolean; lineweightOn: boolean }) {
  if (!layer.visible) return null;
  const stroke = selected ? '#5aa9ff' : entity.stroke ?? layer.color;
  const strokeWidth = selected ? 2.5 : lineweightOn ? entity.strokeWidth ?? layer.lineWeight : 1;
  const dash = selected ? '6 4' : entity.dash ?? lineDash(layer.lineType);
  const common = { stroke, strokeWidth, strokeDasharray: dash, opacity: layer.locked ? 0.5 : 1, fill: 'none', vectorEffect: 'non-scaling-stroke' as const, 'data-entity-id': entity.id, className: 'cad-entity' };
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
    case 'text': return <text {...common} x={entity.x ?? 0} y={entity.y ?? 0} transform={`translate(0 ${(entity.y ?? 0) * 2}) scale(1 -1)`} fontSize={entity.fontSize ?? 14} fill={stroke} stroke="none" className="cad-text">{entity.text}</text>;
    case 'spline': return <path {...common} d={smoothPath(entity.points ?? [])} />;
    case 'dimension': {
      const pts = entity.points ?? []; if (pts.length < 2) return null;
      const a = pts[0]; const b = pts[1]; const mid = midpoint(a, b); const len = distance(a, b);
      const angle = pts.length >= 3 ? Math.abs((angleBetween(a, pts[2]) - angleBetween(a, b)) * 180 / Math.PI) : 0;
      const label = entity.dimensionType === 'radius' ? `R${fmt(len)}` : entity.dimensionType === 'diameter' ? `Ø${fmt(len * 2)}` : entity.dimensionType === 'angular' ? `${fmt(Math.min(angle, 360 - angle))}°` : fmt(len);
      const offset = entity.meta?.offset === 'y' ? { x: 0, y: -16 } : { x: 0, y: 16 };
      return <g {...common}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />{pts.length >= 3 && <line x1={a.x} y1={a.y} x2={pts[2].x} y2={pts[2].y} />}<line x1={a.x - 3} y1={a.y - 6} x2={a.x + 3} y2={a.y + 6} /><line x1={b.x - 3} y1={b.y - 6} x2={b.x + 3} y2={b.y + 6} /><text x={mid.x + offset.x} y={mid.y + offset.y} transform={`translate(0 ${(mid.y + offset.y) * 2}) scale(1 -1)`} fill={stroke} stroke="none" fontSize="10" textAnchor="middle" className="cad-text">{label}</text></g>;
    }
    default: return null;
  }
}

function App() {
  const [project, setProject] = useState<CadProject | null>(null);
  const [projectList, setProjectList] = useState<CadProject[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tool, setTool] = useState<ToolId>('select');
  const [activeRibbon, setActiveRibbon] = useState<RibbonTab>('Home');
  const [query, setQuery] = useState('');
  const [commandFocused, setCommandFocused] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [chromebookMode, setChromebookMode] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem('aadc-chromebook-mode') === 'true');
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [previewPoint, setPreviewPoint] = useState<Point | null>(null);
  const [view, setView] = useState<ViewBox>({ x: -420, y: -280, w: 840, h: 560 });
  const [gridOn, setGridOn] = useState(true);
  const [snapOn, setSnapOn] = useState(true);
  const [orthoOn, setOrthoOn] = useState(false);
  const [polarOn, setPolarOn] = useState(false);
  const [osnapOn, setOsnapOn] = useState(true);
  const [osnapModes, setOsnapModes] = useState<Set<string>>(new Set(['Endpoint', 'Midpoint', 'Center', 'Intersection']));
  const [lineweightOn, setLineweightOn] = useState(true);
  const [selectionBox, setSelectionBox] = useState<{ start: Point; end: Point; crossing: boolean } | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Point[]>([]);
  const [gripDrag, setGripDrag] = useState<{ entityId: string; index: number; hot: boolean } | null>(null);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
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
  const [showOsnapMenu, setShowOsnapMenu] = useState(false);
  const [breakTargetId, setBreakTargetId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const panRef = useRef<{ point: Point; view: ViewBox } | null>(null);
  const selectionGestureRef = useRef<SelectionGesture | null>(null);
  const lastCommandRef = useRef<string>('');
  const gripRef = useRef<{ entity: CadEntity; index: number; start: Point } | null>(null);
  const gripPreviewRef = useRef<CadEntity | null>(null);
  const gripMovedRef = useRef(false);
  const projectRef = useRef<CadProject | null>(null);

  const entities = project?.entities ?? [];
  const layers = project?.layers ?? [defaultLayer()];
  const activeEntities = entities.filter((entity) => layers.some((layer) => layer.id === entity.layerId && layer.visible && !layer.frozen));
  const activeLayer = getLayer(layers, activeLayerId);
  const selectedEntities = entities.filter((entity) => selectedIds.includes(entity.id));
  const selectedTool = tools.find((item) => item.id === tool)!;

  useEffect(() => { projectRef.current = project; }, [project]);
  useEffect(() => {
    window.localStorage.setItem('aadc-chromebook-mode', String(chromebookMode));
  }, [chromebookMode]);

  const commandSuggestions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return commandCandidates
      .map((candidate) => {
        const keywords = candidate.keywords.map((keyword) => keyword.toLowerCase());
        const exactAlias = (candidate.alias.toLowerCase() === term && candidate.alias.length > 0)
          || (candidate.toolId ? extraAliases[candidate.toolId]?.some((alias) => alias.toLowerCase() === term) ?? false : false);
        const exactCommand = candidate.command.toLowerCase() === term;
        const commandPrefix = candidate.command.toLowerCase().startsWith(term);
        const aliasPrefix = candidate.alias.toLowerCase().startsWith(term);
        const labelPrefix = candidate.label.toLowerCase().startsWith(term);
        const match = keywords.some((keyword) => keyword.includes(term));
        const rank = exactAlias ? 0 : exactCommand ? 1 : commandPrefix || aliasPrefix ? 2 : labelPrefix ? 3 : 4;
        return { candidate, rank, match };
      })
      .filter(({ match }) => match)
      .sort((a, b) => a.rank - b.rank || a.candidate.command.localeCompare(b.candidate.command))
      .map(({ candidate }) => candidate)
      .slice(0, 8);
  }, [query]);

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
    setTool(id); setDraftPoints([]); setPreviewPoint(null); setBreakTargetId(null);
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
    const tolerance = view.w / rect.width * 12;
    const objectSnap = osnapOn ? osnapPoint(point, activeEntities, osnapModes, tolerance) : point;
    let adjusted = osnapOn && distance(objectSnap, point) <= tolerance ? objectSnap : snapOn ? snapPoint(point, 10) : objectSnap;
    if (orthoOn && draftPoints.length) {
      const start = draftPoints[draftPoints.length - 1];
      adjusted = Math.abs(adjusted.x - start.x) >= Math.abs(adjusted.y - start.y) ? { ...adjusted, y: start.y } : { ...adjusted, x: start.x };
    } else if (polarOn && draftPoints.length) {
      const start = draftPoints[draftPoints.length - 1];
      const length = distance(start, adjusted);
      const angle = angleBetween(start, adjusted);
      const trackedAngle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
      adjusted = { x: start.x + Math.cos(trackedAngle) * length, y: start.y + Math.sin(trackedAngle) * length };
    }
    return adjusted;
  }, [view, snapOn, osnapOn, osnapModes, activeEntities, orthoOn, polarOn, draftPoints]);

  const makeEntity = useCallback((kind: CadEntity['kind'], extra: Partial<CadEntity>): CadEntity => ({ id: uid(), kind, layerId: activeLayerId, ...extra }), [activeLayerId]);

  const completeDrawing = useCallback((id: ToolId, points: Point[]) => {
    if (!project) return;
    const a = points[0]; const b = points[1] ?? a; const c = points[2] ?? b;
    let nextEntity: CadEntity | null = null;
    if (id === 'line') nextEntity = makeEntity('line', { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y });
    else if (id === 'rectangle' || id === 'hatch') nextEntity = makeEntity(id === 'hatch' ? 'hatch' : 'rect', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });
    else if (id === 'circle') nextEntity = makeEntity('circle', { cx: a.x, cy: a.y, r: distance(a, b) });
    else if (id === 'arc') {
      const determinant = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
      if (Math.abs(determinant) < 1e-9) { setStatus('Three collinear points do not define an arc.'); return; }
      const aa = a.x * a.x + a.y * a.y; const bb = b.x * b.x + b.y * b.y; const cc = c.x * c.x + c.y * c.y;
      const center = {
        x: (aa * (b.y - c.y) + bb * (c.y - a.y) + cc * (a.y - b.y)) / determinant,
        y: (aa * (c.x - b.x) + bb * (a.x - c.x) + cc * (b.x - a.x)) / determinant
      };
      let startAngle = angleBetween(center, a); let endAngle = angleBetween(center, c);
      const middleAngle = angleBetween(center, b);
      const ccwSpan = (endAngle - startAngle + Math.PI * 2) % (Math.PI * 2);
      const middleSpan = (middleAngle - startAngle + Math.PI * 2) % (Math.PI * 2);
      if (middleSpan > ccwSpan) [startAngle, endAngle] = [endAngle, startAngle];
      nextEntity = makeEntity('arc', { cx: center.x, cy: center.y, r: distance(center, a), startAngle, endAngle });
    }
    else if (id === 'ellipse') nextEntity = makeEntity('ellipse', { cx: a.x, cy: a.y, rx: Math.abs(b.x - a.x), ry: Math.abs(b.y - a.y) });
    else if (id === 'polygon') {
      const radius = distance(a, b); const countInput = window.prompt('Number of polygon sides (3–1024)', '6');
      if (countInput === null) return;
      const count = Number(countInput);
      if (!Number.isInteger(count) || count < 3 || count > 1024) { setStatus('Polygon sides must be an integer from 3 to 1024.'); return; }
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
    const gripElement = (event.target as Element).closest?.('[data-grip-index]');
    if (gripElement) {
      const entityId = gripElement.getAttribute('data-grip-id');
      const index = Number(gripElement.getAttribute('data-grip-index'));
      const entity = entities.find((item) => item.id === entityId);
      if (entity) {
        if (getLayer(layers, entity.layerId)?.locked) { setStatus('That entity is on a locked layer. Unlock it before editing.'); return; }
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        gripRef.current = { entity, index, start: point };
        gripMovedRef.current = false;
        gripPreviewRef.current = entity;
        setGripDrag({ entityId: entity.id, index, hot: true });
        return;
      }
    }
    if (gripDrag?.hot && tool === 'select') {
      const entity = entities.find((item) => item.id === gripDrag.entityId);
      const anchor = entity && entityGripPoints(entity)[gripDrag.index];
      if (entity && anchor) {
        if (getLayer(layers, entity.layerId)?.locked) { setStatus('That entity is on a locked layer. Unlock it before editing.'); return; }
        event.currentTarget.setPointerCapture(event.pointerId);
        gripRef.current = { entity, index: gripDrag.index, start: anchor };
        gripMovedRef.current = false;
        gripPreviewRef.current = entity;
        return;
      }
    }
    const targetElement = (event.target as Element).closest?.('[data-entity-id]');
    const hitId = targetElement?.getAttribute('data-entity-id') ?? undefined;
    const hitEntity = entities.find((entity) => entity.id === hitId);
    if (hitEntity && getLayer(layers, hitEntity.layerId)?.locked) { setStatus('That entity is on a locked layer. Unlock it before selecting or editing it.'); return; }
    const creationTools: ToolId[] = ['line', 'polyline', 'rectangle', 'circle', 'arc', 'ellipse', 'polygon', 'point', 'text', 'hatch', 'spline', 'dimensionLinear', 'dimensionAligned', 'dimensionAngular'];
    if (!hitId && creationTools.includes(tool) && activeLayer.locked) { setStatus(`Layer ${activeLayer.name} is locked. Unlock it before drawing.`); return; }

    if (tool === 'select') {
      if (hitId) setSelectedIds((current) => event.shiftKey
        ? current.includes(hitId) ? current.filter((id) => id !== hitId) : [...current, hitId]
        : current.includes(hitId) ? current : [...current, hitId]);
      else {
        event.currentTarget.setPointerCapture(event.pointerId);
        selectionGestureRef.current = { start: point, startClient: { x: event.clientX, y: event.clientY }, lasso: event.altKey, points: [point] };
        setSelectionBox(null);
        setLassoPoints([]);
      }
      return;
    }
    if (tool === 'line') {
      if (!draftPoints.length) { setDraftPoints([point]); return; }
      const start = draftPoints[draftPoints.length - 1];
      completeDrawing('line', [start, point]);
      setDraftPoints([point]);
      return;
    }
    if (tool === 'point') { commitEntities([...entities, makeEntity('point', { x: point.x, y: point.y })]); return; }
    if (tool === 'text') {
      const text = window.prompt('Text to place', 'Text annotation');
      if (text) commitEntities([...entities, makeEntity('text', { x: point.x, y: point.y, text, fontSize: 14 })]);
      setTool('select'); return;
    }
    if (tool === 'erase') {
      if (hitId) { commitEntities(entities.filter((entity) => entity.id !== hitId)); setSelectedIds((current) => current.filter((id) => id !== hitId)); setStatus('Entity erased.'); }
      else if (selectedIds.length) { commitEntities(entities.filter((entity) => !selectedIds.includes(entity.id))); setSelectedIds([]); setStatus('Selection erased.'); }
      else setStatus('Click an entity or select objects to erase.');
      return;
    }
    if (tool === 'break') {
      const target = entities.find((entity) => entity.id === (breakTargetId ?? hitId));
      if (!target || target.kind !== 'line') { setStatus('BREAK currently supports line segments. Select a line and specify two break points.'); return; }
      if (!breakTargetId) {
        setBreakTargetId(target.id); setDraftPoints([point]); setStatus('Specify second break point on the same line.');
        return;
      }
      if (hitId !== breakTargetId) { setStatus('Pick the second break point on the same line.'); return; }
      const a = { x: target.x ?? 0, y: target.y ?? 0 };
      const b = { x: a.x + (target.width ?? 0), y: a.y + (target.height ?? 0) };
      const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const parameter = (candidate: Point) => Math.max(0, Math.min(1, ((candidate.x - a.x) * (b.x - a.x) + (candidate.y - a.y) * (b.y - a.y)) / (lengthSquared || 1)));
      const t1 = parameter(draftPoints[0]); const t2 = parameter(point);
      const lower = Math.min(t1, t2); const upper = Math.max(t1, t2);
      const at = (t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const pieces: CadEntity[] = [];
      if (lower > 1e-8) { const end = at(lower); pieces.push({ ...target, id: uid(), x: a.x, y: a.y, width: end.x - a.x, height: end.y - a.y }); }
      if (upper < 1 - 1e-8) { const start = at(upper); pieces.push({ ...target, id: uid(), x: start.x, y: start.y, width: b.x - start.x, height: b.y - start.y }); }
      commitEntities([...entities.filter((entity) => entity.id !== target.id), ...pieces]);
      setBreakTargetId(null); setDraftPoints([]); setStatus(`Line broken into ${pieces.length} remaining segment${pieces.length === 1 ? '' : 's'}.`);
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
      if (entity && ['line', 'circle', 'arc', 'polyline', 'polygon'].includes(entity.kind)) {
        const distanceInput = Number(window.prompt('Offset distance', '20'));
        const requested = Number.isFinite(distanceInput) && distanceInput > 0 ? distanceInput : 20;
        if (entity.kind === 'circle' || entity.kind === 'arc') {
          const center = { x: entity.cx ?? 0, y: entity.cy ?? 0 };
          const side = Math.sign(distance(point, center) - (entity.r ?? 0)) || 1;
          const radius = (entity.r ?? 0) + side * requested;
          if (radius <= 0) { setStatus('Offset distance is larger than the circle radius.'); return; }
          commitEntities([...entities, { ...entity, id: uid(), r: radius }]); setStatus('Concentric offset created.');
          return;
        }
        if (entity.kind === 'polyline' || entity.kind === 'polygon') {
          const vertices = entity.points ?? [];
          const closed = entity.kind === 'polygon';
          if (vertices.length < 2) { setStatus('The selected path has too few vertices to offset.'); return; }
          const firstA = vertices[0]; const firstB = vertices[1];
          const firstLength = distance(firstA, firstB) || 1;
          const firstNormal = { x: -(firstB.y - firstA.y) / firstLength, y: (firstB.x - firstA.x) / firstLength };
          const side = Math.sign((point.x - firstA.x) * firstNormal.x + (point.y - firstA.y) * firstNormal.y) || 1;
          const amount = requested * side;
          const segmentCount = closed ? vertices.length : vertices.length - 1;
          const normals = Array.from({ length: segmentCount }, (_, index) => {
            const a = vertices[index]; const b = vertices[(index + 1) % vertices.length]; const length = distance(a, b) || 1;
            return { x: -(b.y - a.y) / length * amount, y: (b.x - a.x) / length * amount };
          });
          const shifted = vertices.map((vertex, index) => {
            if (!closed && index === 0) return { x: vertex.x + normals[0].x, y: vertex.y + normals[0].y };
            if (!closed && index === vertices.length - 1) return { x: vertex.x + normals[normals.length - 1].x, y: vertex.y + normals[normals.length - 1].y };
            const previous = (index - 1 + segmentCount) % segmentCount;
            const next = index % segmentCount;
            const a1 = { x: vertices[index - 1 < 0 ? vertices.length - 1 : index - 1].x + normals[previous].x, y: vertices[index - 1 < 0 ? vertices.length - 1 : index - 1].y + normals[previous].y };
            const a2 = { x: vertex.x + normals[previous].x, y: vertex.y + normals[previous].y };
            const b1 = { x: vertex.x + normals[next].x, y: vertex.y + normals[next].y };
            const b2 = { x: vertices[(index + 1) % vertices.length].x + normals[next].x, y: vertices[(index + 1) % vertices.length].y + normals[next].y };
            return lineIntersection(a1, a2, b1, b2) ?? { x: vertex.x + (normals[previous].x + normals[next].x) / 2, y: vertex.y + (normals[previous].y + normals[next].y) / 2 };
          });
          commitEntities([...entities, { ...entity, id: uid(), points: shifted }]); setStatus('Offset path created with mitred corners.');
          return;
        }
        const a = { x: entity.x ?? 0, y: entity.y ?? 0 }; const b = { x: a.x + (entity.width ?? 0), y: a.y + (entity.height ?? 0) };
        const length = distance(a, b) || 1; const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
        const side = Math.sign((point.x - a.x) * normal.x + (point.y - a.y) * normal.y) || 1;
        const amount = requested * side;
        const copy = makeEntity('line', { x: a.x + normal.x * amount, y: a.y + normal.y * amount, width: b.x - a.x, height: b.y - a.y });
        commitEntities([...entities, copy]); setStatus('Parallel line created.');
      } else setStatus('Click a line, circle, arc, or polyline to offset it.');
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
            const distanceValue = Number(window.prompt(tool === 'fillet' ? 'Fillet radius' : 'Chamfer distance', tool === 'fillet' ? '14' : '12'));
            const d = Number.isFinite(distanceValue) && distanceValue > 0 ? distanceValue : (tool === 'fillet' ? 14 : 12);
            const p1 = distance(a1, intersection) < distance(a2, intersection) ? a2 : a1;
            const p2 = distance(b1, intersection) < distance(b2, intersection) ? b2 : b1;
            const u1len = distance(p1, intersection) || 1; const u2len = distance(p2, intersection) || 1;
            const u1 = { x: (p1.x - intersection.x) / u1len, y: (p1.y - intersection.y) / u1len };
            const u2 = { x: (p2.x - intersection.x) / u2len, y: (p2.y - intersection.y) / u2len };
            const theta = Math.acos(Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y)));
            const tangentDistance = tool === 'fillet' ? d / Math.tan(theta / 2) : d;
            if (!Number.isFinite(tangentDistance) || tangentDistance <= 0 || tangentDistance >= u1len || tangentDistance >= u2len) { setStatus('Corner radius or chamfer distance does not fit the selected segments.'); return; }
            const q1 = { x: intersection.x + u1.x * tangentDistance, y: intersection.y + u1.y * tangentDistance };
            const q2 = { x: intersection.x + u2.x * tangentDistance, y: intersection.y + u2.y * tangentDistance };
            const shorten = (line: CadEntity, tangent: Point) => {
              const start = { x: line.x ?? 0, y: line.y ?? 0 }; const end = { x: start.x + (line.width ?? 0), y: start.y + (line.height ?? 0) };
              return distance(start, intersection) < distance(end, intersection)
                ? { ...line, x: tangent.x, y: tangent.y, width: end.x - tangent.x, height: end.y - tangent.y }
                : { ...line, x: start.x, y: start.y, width: tangent.x - start.x, height: tangent.y - start.y };
            };
            const shortenedFirst = shorten(first, q1); const shortenedSecond = shorten(second, q2);
            const replacements: CadEntity[] = [shortenedFirst, shortenedSecond];
            if (tool === 'chamfer') replacements.push(makeEntity('line', { x: q1.x, y: q1.y, width: q2.x - q1.x, height: q2.y - q1.y }));
            else {
              const bisectorLength = Math.hypot(u1.x + u2.x, u1.y + u2.y);
              if (!bisectorLength || theta < 1e-8) { setStatus('A fillet cannot be formed between parallel lines.'); return; }
              const centerDistance = d / Math.sin(theta / 2);
              const center = { x: intersection.x + (u1.x + u2.x) / bisectorLength * centerDistance, y: intersection.y + (u1.y + u2.y) / bisectorLength * centerDistance };
              replacements.push(makeEntity('arc', { cx: center.x, cy: center.y, r: d, startAngle: angleBetween(center, q1), endAngle: angleBetween(center, q2) }));
            }
            commitEntities([...entities.filter((item) => !currentIds.includes(item.id)), ...replacements]); setSelectedIds(replacements.map((replacement) => replacement.id)); setStatus(`${tool === 'fillet' ? 'Tangent-radius fillet' : 'Distance chamfer'} created.`);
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
    if (['rectangle', 'circle', 'arc', 'ellipse', 'polygon', 'hatch'].includes(tool)) {
      if (tool === 'arc' && draftPoints.length === 2) { completeDrawing(tool, [draftPoints[0], draftPoints[1], point]); setDraftPoints([]); return; }
      if (draftPoints.length === 0) { setDraftPoints([point]); return; }
      if (tool === 'arc') { setDraftPoints([...draftPoints, point]); return; }
      completeDrawing(tool, [draftPoints[0], point]); setDraftPoints([]); return;
    }
    if (tool === 'measureArea' && hitEntity && ['circle', 'rect', 'hatch', 'polygon', 'polyline'].includes(hitEntity.kind)) {
      const units = project?.units === 'in' ? 'in' : 'mm';
      setStatus(`Area: ${fmt(entityArea(hitEntity))} ${units}² · Perimeter: ${fmt(entityPerimeter(hitEntity))} ${units}`);
      setTool('select'); return;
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
  }, [tool, pointFromEvent, view, snapOn, orthoOn, draftPoints, selectedIds, entities, layers, project, activeLayerId, makeEntity, commitEntities, completeDrawing, applyTransform, gripDrag, breakTargetId]);

  const handleCanvasPointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = pointerToWorld(event.clientX, event.clientY, rect, view);
    setMouseWorld(raw);
    if (gripRef.current) {
      gripMovedRef.current = true;
      const { entity, index, start } = gripRef.current;
      const moved = { x: raw.x - start.x, y: raw.y - start.y };
      let updated = structuredClone(entity);
      if (updated.kind === 'line') {
        if (index === 0) { updated.x = (updated.x ?? 0) + moved.x; updated.y = (updated.y ?? 0) + moved.y; updated.width = (updated.width ?? 0) - moved.x; updated.height = (updated.height ?? 0) - moved.y; }
        else if (index === 2) { updated.width = (updated.width ?? 0) + moved.x; updated.height = (updated.height ?? 0) + moved.y; }
        else { updated.x = (updated.x ?? 0) + moved.x; updated.y = (updated.y ?? 0) + moved.y; }
      } else if (updated.kind === 'circle' || updated.kind === 'arc') {
        if (index === 0) { updated.cx = (updated.cx ?? 0) + moved.x; updated.cy = (updated.cy ?? 0) + moved.y; }
        else updated.r = distance({ x: updated.cx ?? 0, y: updated.cy ?? 0 }, raw);
      } else if (updated.kind === 'ellipse') {
        if (index === 0) { updated.cx = (updated.cx ?? 0) + moved.x; updated.cy = (updated.cy ?? 0) + moved.y; }
        else if (index === 1 || index === 3) updated.rx = Math.abs(raw.x - (updated.cx ?? 0));
        else updated.ry = Math.abs(raw.y - (updated.cy ?? 0));
      } else if (updated.kind === 'rect' || updated.kind === 'hatch') {
        const points = entityGripPoints(entity);
        if (index === points.length - 1) { updated.x = (updated.x ?? 0) + moved.x; updated.y = (updated.y ?? 0) + moved.y; }
        else {
          const corners = entityPoints(entity);
          const opposite = corners[(index + 2) % 4];
          updated.x = Math.min(raw.x, opposite.x); updated.y = Math.min(raw.y, opposite.y);
          updated.width = Math.abs(raw.x - opposite.x); updated.height = Math.abs(raw.y - opposite.y);
        }
      } else if (updated.points?.length) {
        if (index % 2 === 1) updated.points.splice((index - 1) / 2 + 1, 0, raw);
        else {
          const vertexIndex = index / 2;
          if (updated.points[vertexIndex]) updated.points[vertexIndex] = { x: updated.points[vertexIndex].x + moved.x, y: updated.points[vertexIndex].y + moved.y };
        }
      } else if (updated.x !== undefined && updated.y !== undefined) { updated.x += moved.x; updated.y += moved.y; }
      gripPreviewRef.current = updated;
      setGripDrag((current) => current ? { ...current, hot: true } : current);
      return;
    }
    if (selectionGestureRef.current) {
      const gesture = selectionGestureRef.current;
      const world = pointFromEvent(event);
      if (gesture.lasso) {
        if (distance(world, gesture.points[gesture.points.length - 1]) > view.w / rect.width * 3) {
          gesture.points.push(world);
          setLassoPoints([...gesture.points]);
        }
      } else {
        const crossing = event.clientX < gesture.startClient.x;
        setSelectionBox({ start: gesture.start, end: world, crossing });
      }
      return;
    }
    if (panRef.current) {
      const scale = Math.min(rect.width / panRef.current.view.w, rect.height / panRef.current.view.h);
      const dx = (event.clientX - panRef.current.point.x) / scale;
      const dy = (event.clientY - panRef.current.point.y) / scale;
      setView({ ...panRef.current.view, x: panRef.current.view.x - dx, y: panRef.current.view.y + dy });
      return;
    }
    setPreviewPoint(pointFromEvent(event));
  }, [view, snapOn, pointFromEvent]);

  const handleCanvasPointerUp = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    panRef.current = null;
    if (gripRef.current) {
      const updated = gripPreviewRef.current;
      if (updated && gripMovedRef.current) commitEntities(entities.map((entity) => entity.id === updated.id ? updated : entity));
      const active = gripRef.current;
      if (active) setGripDrag({ entityId: active.entity.id, index: active.index, hot: true });
      gripRef.current = null; gripPreviewRef.current = null; gripMovedRef.current = false;
      return;
    }
    const gesture = selectionGestureRef.current;
    if (!gesture) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const end = pointerToWorld(event.clientX, event.clientY, rect, view);
    const dragged = Math.hypot(event.clientX - gesture.startClient.x, event.clientY - gesture.startClient.y) > 4;
    if (!dragged) setSelectedIds((current) => event.shiftKey ? current : []);
    else {
      const bounds = {
        minX: Math.min(gesture.start.x, end.x), minY: Math.min(gesture.start.y, end.y),
        maxX: Math.max(gesture.start.x, end.x), maxY: Math.max(gesture.start.y, end.y)
      };
      const lasso = gesture.lasso ? [...gesture.points, end] : null;
      const signedArea = lasso ? signedPolygonArea(lasso) : 0;
      const crossing = gesture.lasso ? signedArea < 0 : event.clientX < gesture.startClient.x;
      const matches = activeEntities.filter((entity) => !getLayer(layers, entity.layerId)?.locked).filter((entity) => {
        if (gesture.lasso && lasso) return crossing ? entityIntersectsPolygon(entity, lasso) : entityContainedByPolygon(entity, lasso);
        if (crossing) return entityIntersectsRectangle(entity, bounds);
        const entityBox = entityBounds(entity);
        return entityBox.minX >= bounds.minX && entityBox.maxX <= bounds.maxX && entityBox.minY >= bounds.minY && entityBox.maxY <= bounds.maxY;
      }).map((entity) => entity.id);
      setSelectedIds((current) => event.shiftKey ? current.filter((id) => !matches.includes(id)) : [...new Set([...current, ...matches])]);
    }
    selectionGestureRef.current = null; setSelectionBox(null); setLassoPoints([]);
  }, [entities, activeEntities, layers, view, commitEntities]);

  const finishMultiPoint = useCallback(() => {
    if (tool === 'line' && draftPoints.length) {
      setDraftPoints([]); setTool('select'); setStatus('Line command finished.');
    } else if (tool === 'polyline' && draftPoints.length >= 2) {
      commitEntities([...entities, makeEntity('polyline', { points: draftPoints })]); setStatus('Polyline created.'); setDraftPoints([]); setTool('select');
    } else if (tool === 'spline' && draftPoints.length >= 3) {
      commitEntities([...entities, makeEntity('spline', { points: draftPoints })]); setStatus('Spline created.'); setDraftPoints([]); setTool('select');
    } else if (tool === 'measureArea' && draftPoints.length >= 3) {
      const perimeter = draftPoints.reduce((total, point, index) => total + distance(point, draftPoints[(index + 1) % draftPoints.length]), 0);
      setStatus(`Area: ${fmt(polygonArea(draftPoints))} ${project?.units === 'in' ? 'in²' : 'mm²'} · Perimeter: ${fmt(perimeter)} ${project?.units ?? 'mm'}`); setDraftPoints([]); setTool('select');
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

  const runCommand = useCallback((inputText?: string) => {
    const command = (inputText ?? query).trim().toLowerCase();
    if (!command) return;
    if (tool === 'polyline' && command === 'undo') { setDraftPoints((points) => points.slice(0, -1)); setQuery(''); setCommandFocused(false); return; }
    if (tool === 'polyline' && command === 'close') {
      if (draftPoints.length >= 3) { commitEntities([...entities, { id: uid(), kind: 'polyline', layerId: activeLayerId, points: [...draftPoints, draftPoints[0]] }]); setDraftPoints([]); setTool('select'); setStatus('Closed polyline created.'); }
      setQuery(''); setCommandFocused(false); return;
    }
    const coordinate = tool !== 'select' && parseCoordinateInput(command, draftPoints[draftPoints.length - 1] ?? { x: 0, y: 0 });
    if (coordinate) {
      if (tool === 'polyline' || tool === 'spline' || tool === 'measureArea') setDraftPoints((points) => [...points, coordinate]);
      else if (tool === 'line') {
        if (draftPoints.length) { completeDrawing('line', [draftPoints[draftPoints.length - 1], coordinate]); setDraftPoints([coordinate]); }
        else setDraftPoints([coordinate]);
      }
      else if (tool === 'point') { commitEntities([...entities, { id: uid(), kind: 'point', layerId: activeLayerId, x: coordinate.x, y: coordinate.y }]); setStatus('Point placed.'); }
      else if (tool === 'measureDistance' && draftPoints.length) { setStatus(`Distance: ${fmt(distance(draftPoints[0], coordinate))} ${project?.units ?? 'mm'}`); setDraftPoints([]); }
      else if (['move', 'copy', 'rotate', 'scale', 'mirror', 'stretch', 'align', 'array'].includes(tool)) {
        const points = [...draftPoints, coordinate];
        if (points.length === 1) setDraftPoints(points);
        else { applyTransform(tool, points, selectedIds); setDraftPoints([]); }
      } else {
        const required = tool === 'arc' ? 3 : 2;
        const points = [...draftPoints, coordinate];
        if (points.length >= required) { completeDrawing(tool, points); setDraftPoints([]); }
        else setDraftPoints(points);
      }
      setQuery(''); setCommandFocused(false);
      return;
    }
    lastCommandRef.current = command;
    setCommandHistory((history) => [...history.slice(-39), command.toUpperCase()]);
    if (command === 'undo') { undo(); setQuery(''); setCommandFocused(false); return; }
    if (command === 'redo') { redo(); setQuery(''); setCommandFocused(false); return; }
    if (command === 'save' || command === 'qsave') { void saveProject(); setQuery(''); setCommandFocused(false); return; }
    if (command === 'new') { void createNewProject(); setQuery(''); setCommandFocused(false); return; }

    const resolved = commandAliases[command];
    if (resolved) { chooseTool(resolved); setQuery(''); setCommandFocused(false); return; }

    const partialMatch = commandCandidates.find((candidate) => candidate.keywords.some((keyword) => keyword.startsWith(command) || keyword.split(/\s+/).some((word) => word.startsWith(command))));
    if (partialMatch?.toolId) { chooseTool(partialMatch.toolId); setQuery(''); setCommandFocused(false); return; }
    if (partialMatch?.command === 'UNDO') undo();
    else if (partialMatch?.command === 'REDO') redo();
    else if (partialMatch?.command === 'SAVE') void saveProject();
    else if (partialMatch?.command === 'NEW') void createNewProject();
    else { setStatus(`Unknown command: ${command}. Type part of a command name to see matching commands.`); }
    setQuery('');
    setCommandFocused(false);
  }, [query, tool, draftPoints, entities, activeLayerId, project, selectedIds, undo, redo, saveProject, createNewProject, chooseTool, commitEntities, applyTransform, completeDrawing]);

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
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void saveProject(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if (event.key === 'Escape') { event.preventDefault(); setQuery(''); setCommandFocused(false); setDraftPoints([]); setTool('select'); setSelectedIds([]); setGripDrag(null); setBreakTargetId(null); setSelectionBox(null); setLassoPoints([]); setStatus('Command and selection cleared.'); }
      else if (!chromebookMode && event.key === 'F7') { event.preventDefault(); setGridOn((v) => !v); }
      else if (!chromebookMode && event.key === 'F8') { event.preventDefault(); setOrthoOn((v) => !v); }
      else if (!chromebookMode && event.key === 'F9') { event.preventDefault(); setSnapOn((v) => !v); }
      else if (!chromebookMode && event.key === 'F10') { event.preventDefault(); setPolarOn((v) => !v); }
      else if (!chromebookMode && event.key === 'F3') { event.preventDefault(); setOsnapOn((v) => !v); }
      else if (query.trim() && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && commandSuggestions.length) {
        event.preventDefault();
        setActiveSuggestion((index) => event.key === 'ArrowDown'
          ? (index + 1) % commandSuggestions.length
          : (index - 1 + commandSuggestions.length) % commandSuggestions.length);
      }
      else if ((event.key === 'Enter' || event.code === 'Space') && query.trim()) {
        event.preventDefault();
        runCommand(commandSuggestions[activeSuggestion]?.command ?? query);
      }
      else if (event.key === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        if (tool === 'select' && lastCommandRef.current) runCommand(lastCommandRef.current);
        else finishMultiPoint();
      }
      else if (event.key === 'Backspace' && query) { event.preventDefault(); setQuery((value) => value.slice(0, -1)); setActiveSuggestion(0); }
      else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setCommandFocused(true);
        setQuery((value) => value + event.key);
        setActiveSuggestion(0);
      }
      else if (event.key === 'Delete' || event.key === 'Backspace') { if (selectedIds.length) { event.preventDefault(); commitEntities(entities.filter((entity) => !selectedIds.includes(entity.id))); setSelectedIds([]); setStatus('Selection deleted.'); } }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [saveProject, undo, redo, finishMultiPoint, runCommand, tool, selectedIds, entities, commitEntities, chromebookMode, query, commandSuggestions, activeSuggestion]);

  const minorGrid = Math.max(10, Math.round(view.w / 48 / 10) * 10);
  const canFinish = ['polyline', 'spline', 'measureArea'].includes(tool) && draftPoints.length >= (tool === 'measureArea' ? 3 : tool === 'spline' ? 3 : 2);
  const visibleTools = tools.filter((item) => item.category === activeCategory);
  const ribbonGroups: Array<{ label: string; category: ToolCategory }> = activeRibbon === 'Home'
    ? [{ label: 'Draw', category: 'Draw' }, { label: 'Modify', category: 'Modify' }, { label: 'Annotation', category: 'Annotate' }, { label: 'Layers', category: 'Layers' }]
    : activeRibbon === 'Insert' ? [{ label: 'Geometry', category: 'Draw' }]
      : activeRibbon === 'Annotate' ? [{ label: 'Dimensions & Measurement', category: 'Annotate' }]
        : activeRibbon === 'Manage' ? [{ label: 'Layer Management', category: 'Layers' }]
          : activeRibbon === 'View' ? [{ label: 'View & Precision', category: 'View' }]
            : [{ label: 'Geometric Editing', category: 'Modify' }, { label: 'Precision', category: 'View' }];

  return (
    <div className={`app-shell ${chromebookMode ? 'chromebook-mode' : ''}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <button className="brand-mark" title="Application menu — drawings and exports" onClick={() => setShowProjectMenu((value) => !value)}><span>A</span><i /></button>
          <div><div className="brand-name">AADC <span>STUDIO</span></div><div className="brand-caption">2D drafting workspace</div></div>
        </div>
        <div className="quick-access">
          <button title="New drawing" onClick={() => void createNewProject()}><Plus size={14}/></button>
          <button title="Open drawing" onClick={() => setShowProjectMenu((value) => !value)}><FolderOpen size={14}/></button>
          <button title="Save drawing" onClick={() => void saveProject()}><Save size={14}/></button>
          <button title="Undo" onClick={undo} disabled={!undoStack.length}><Undo2 size={14}/></button>
          <button title="Redo" onClick={redo} disabled={!redoStack.length}><Redo2 size={14}/></button>
          <button title="Export DXF" onClick={exportDxf}><FileDown size={14}/></button>
        </div>
        <div className="top-divider" />
        <div className="project-switcher-wrap">
          <button className="project-switcher" onClick={() => setShowProjectMenu((value) => !value)}><span>{project?.name ?? 'Loading drawing…'}</span><ChevronDown size={14} /></button>
          {showProjectMenu && <div className="project-menu"><div className="menu-heading">DRAWINGS</div>{projectList.map((item) => <button key={item.id} className={item.id === project?.id ? 'menu-item active' : 'menu-item'} onClick={() => void openProject(item.id)}><span>{item.name}</span><small>{item.entities.length} objects</small></button>)}<div className="menu-separator"/><button className="menu-item create" onClick={() => void createNewProject()}><Plus size={14}/> New drawing</button></div>}
        </div>
        <div className="top-spacer" />
        <button
          className={`mode-switch ${chromebookMode ? 'active' : ''}`}
          type="button"
          aria-pressed={chromebookMode}
          title={chromebookMode ? 'Chromebook mode is on. Use the on-screen Grid, Snap, and Ortho controls instead of function keys.' : 'Enable Chromebook mode for a function-key-free workflow.'}
          onClick={() => { setChromebookMode((value) => !value); setStatus(chromebookMode ? 'Standard keyboard mode enabled.' : 'Chromebook mode enabled. Use on-screen precision controls; F7/F8/F9 are disabled.'); }}
        ><Laptop size={14}/><span>Chromebook mode</span><i>{chromebookMode ? 'ON' : 'OFF'}</i></button>
        <div className={`save-indicator ${saveState}`}><span className="save-dot" />{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'All changes saved' : 'Unsaved changes'}</div>
        <button className="top-icon-button" title="Undo (Ctrl+Z)" onClick={undo} disabled={!undoStack.length}><Undo2 size={17}/></button>
        <button className="top-icon-button" title="Redo (Ctrl+Y)" onClick={redo} disabled={!redoStack.length}><Redo2 size={17}/></button>
        <button className="top-button secondary" onClick={exportDxf}><FileDown size={15}/> DXF</button>
        <button className="top-button primary" onClick={() => void saveProject()}><Save size={15}/> Save</button>
        <button className="mobile-panel-toggle" onClick={() => setPanelOpen((value) => !value)}><Menu size={18}/></button>
      </header>

      <nav className="ribbon-tabs">
        {ribbonTabs.map((tab) => <button key={tab} className={activeRibbon === tab ? 'ribbon-tab active' : 'ribbon-tab'} onClick={() => { setActiveRibbon(tab); const category = tab === 'Annotate' ? 'Annotate' : tab === 'Manage' ? 'Layers' : tab === 'View' ? 'View' : 'Draw'; setActiveCategory(category); }}>{tab}</button>)}
        <div className="ribbon-spacer" />
        <button className="ribbon-action" onClick={() => importRef.current?.click()}><FileUp size={14}/> Import DXF</button>
        <button className="ribbon-action" onClick={exportSvg}><Download size={14}/> Export SVG</button>
      </nav>
      <div className="ribbon-content">
        {ribbonGroups.map((group) => <div className="ribbon-panel" key={`${activeRibbon}-${group.label}`}>
          <div className="ribbon-panel-tools">
            {tools.filter((item) => item.category === group.category).map((item) => <button key={item.id} title={`${item.label} (${item.shortcut ?? ''}) · ${item.hint}`} className={tool === item.id ? 'ribbon-tool active' : 'ribbon-tool'} onClick={() => chooseTool(item.id)}>
              <span className="ribbon-tool-glyph">{item.glyph}</span><span>{item.label}</span>
            </button>)}
            {group.category === 'View' && <button className={`ribbon-tool ${polarOn ? 'active' : ''}`} onClick={() => setPolarOn((value) => !value)}><span className="ribbon-tool-glyph">∠</span><span>Polar</span></button>}
          </div>
          <span className="ribbon-panel-label">{group.label}</span>
        </div>)}
        {activeRibbon === 'Home' && <div className="ribbon-panel property-controls">
          <div className="ribbon-panel-tools">
            <label>Color<select aria-label="Object color" value={selectedEntities[0]?.stroke ?? 'ByLayer'} onChange={(event) => {
              const value = event.target.value;
              if (selectedIds.length) commitEntities(entities.map((entity) => selectedIds.includes(entity.id) ? { ...entity, stroke: value === 'ByLayer' ? undefined : value } : entity));
            }}><option>ByLayer</option><option value="#ffffff">White</option><option value="#ff4d4d">Red</option><option value="#ffe45e">Yellow</option><option value="#57d778">Green</option><option value="#4fa5ff">Blue</option><option value="#e76bff">Magenta</option><option value="#54e7e7">Cyan</option></select></label>
            <label>Lineweight<select aria-label="Lineweight" value={selectedEntities[0]?.strokeWidth ?? 'ByLayer'} onChange={(event) => {
              const value = event.target.value;
              if (selectedIds.length) commitEntities(entities.map((entity) => selectedIds.includes(entity.id) ? { ...entity, strokeWidth: value === 'ByLayer' ? undefined : Number(value) } : entity));
            }}><option>ByLayer</option><option value="0.5">0.50</option><option value="1">1.00</option><option value="2">2.00</option><option value="3">3.00</option></select></label>
            <label>Linetype<select aria-label="Linetype" value={selectedEntities[0]?.dash ?? 'ByLayer'} onChange={(event) => {
              const value = event.target.value;
              if (selectedIds.length) commitEntities(entities.map((entity) => selectedIds.includes(entity.id) ? { ...entity, dash: value === 'ByLayer' ? undefined : value } : entity));
            }}><option value="ByLayer">ByLayer</option><option value="">Continuous</option><option value="9 6">Dashed</option><option value="2 2 8 2">Center</option></select></label>
          </div>
          <span className="ribbon-panel-label">Properties</span>
        </div>}
      </div>
      <div className="file-tabs"><button className="file-tab" onClick={() => setShowProjectMenu((value) => !value)}>Start</button><button className="file-tab active">{project?.name ?? 'Drawing1.dwg'}{saveState !== 'saved' ? '*' : ''}<span role="button" tabIndex={0} title="Close drawing and create a new one" onClick={(event) => { event.stopPropagation(); void createNewProject(); }}>×</span></button><button className="file-tab-add" title="New drawing" onClick={() => void createNewProject()}><Plus size={14}/></button></div>

      <main className="workspace">
        <aside className={`tool-sidebar ${panelOpen ? '' : 'collapsed'}`}>
          <div className="sidebar-heading"><span>{activeCategory.toUpperCase()} TOOLS</span><span className="tool-count">{visibleTools.length}</span></div>
          <div className="tool-list">
            {visibleTools.map((item) => <button key={item.id} className={`tool-button ${tool === item.id ? 'active' : ''}`} title={`${item.label} · ${item.hint}`} onClick={() => chooseTool(item.id)}>
              <span className="tool-glyph">{item.glyph}</span><span className="tool-label">{item.label}</span>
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
            <svg ref={svgRef} className={`cad-canvas ${tool !== 'select' ? 'drawing-mode' : ''} ${tool === 'pan' ? 'pan-mode' : ''}`} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove} onPointerUp={handleCanvasPointerUp} onPointerCancel={handleCanvasPointerUp} onPointerLeave={() => { if (!panRef.current) setPreviewPoint(null); }} onContextMenu={(event) => event.preventDefault()} onWheel={(event) => { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); const anchor = pointerToWorld(event.clientX, event.clientY, rect, view); const factor = event.deltaY < 0 ? 0.88 : 1.14; setView((current) => { const w = current.w * factor; const h = current.h * factor; const px = (anchor.x - current.x) / current.w; const py = (anchor.y - current.y) / current.h; return { x: anchor.x - px * w, y: anchor.y - py * h, w, h }; }); }}>
              <defs>
                <pattern id="minorGrid" width={minorGrid} height={minorGrid} patternUnits="userSpaceOnUse" patternTransform="translate(0 0)"><path d={`M ${minorGrid} 0 L 0 0 0 ${minorGrid}`} fill="none" stroke="#2b343e" strokeWidth="0.7" vectorEffect="non-scaling-stroke"/></pattern>
                <pattern id="majorGrid" width={minorGrid * 5} height={minorGrid * 5} patternUnits="userSpaceOnUse"><path d={`M ${minorGrid * 5} 0 L 0 0 0 ${minorGrid * 5}`} fill="none" stroke="#35414d" strokeWidth="0.9" vectorEffect="non-scaling-stroke"/></pattern>
                <pattern id="hatchPattern" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M -2 2 L 2 -2 M 0 8 L 8 0 M 6 10 L 10 6" stroke="#7895b5" strokeWidth="0.7" opacity="0.8"/></pattern>
              </defs>
              <g transform={`translate(0 ${view.y * 2 + view.h}) scale(1 -1)`}>
              <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#212830" />
              {gridOn && <><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#minorGrid)"/><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#majorGrid)"/></>}
              <line x1={view.x} y1={0} x2={view.x + view.w} y2={0} className="axis-x" vectorEffect="non-scaling-stroke"/><line x1={0} y1={view.y} x2={0} y2={view.y + view.h} className="axis-y" vectorEffect="non-scaling-stroke"/>
              {activeEntities.map((entity) => <EntityShape key={entity.id} entity={gripPreviewRef.current?.id === entity.id ? gripPreviewRef.current : entity} layer={getLayer(layers, entity.layerId)} selected={selectedIds.includes(entity.id)} lineweightOn={lineweightOn} />) }
              {selectedEntities.length > 0 && selectedEntities.map((entity) => {
                const bounds = entityBounds(entity); return <g key={`sel-${entity.id}`} className="grip-set">{entityGripPoints(entity).map((point, index) => <circle key={index} cx={point.x} cy={point.y} r={Math.max(2, view.w / 420)} fill={gripDrag?.entityId === entity.id && gripDrag.index === index ? '#f34f57' : '#55aaff'} stroke="#142b40" strokeWidth="1" vectorEffect="non-scaling-stroke" data-grip-id={entity.id} data-grip-index={index} className="cad-grip"/>)}<rect x={bounds.minX - 3} y={bounds.minY - 3} width={Math.max(6, bounds.maxX - bounds.minX + 6)} height={Math.max(6, bounds.maxY - bounds.minY + 6)} className="selection-box" vectorEffect="non-scaling-stroke"/></g>;
              })}
              {selectionBox && <rect x={Math.min(selectionBox.start.x, selectionBox.end.x)} y={Math.min(selectionBox.start.y, selectionBox.end.y)} width={Math.abs(selectionBox.end.x - selectionBox.start.x)} height={Math.abs(selectionBox.end.y - selectionBox.start.y)} className={selectionBox.crossing ? 'selection-crossing' : 'selection-window'} vectorEffect="non-scaling-stroke"/>}
              {lassoPoints.length > 1 && <polyline points={lassoPoints.map((point) => `${point.x},${point.y}`).join(' ')} className={`selection-lasso ${signedPolygonArea(lassoPoints) >= 0 ? 'clockwise' : 'counter-clockwise'}`} vectorEffect="non-scaling-stroke"/>}
              {draftPoints.length > 0 && <g className="draft-overlay">
                {draftPoints.length > 1 && <polyline points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#58b4ff" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/>}
                {draftPoints.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3.2" fill="#62b8ff" vectorEffect="non-scaling-stroke"/>)}
                {previewPoint && <line x1={draftPoints[draftPoints.length - 1].x} y1={draftPoints[draftPoints.length - 1].y} x2={previewPoint.x} y2={previewPoint.y} stroke="#58b4ff" strokeWidth="1.2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
              </g>}
              {tool === 'point' && previewPoint && <circle cx={previewPoint.x} cy={previewPoint.y} r="4" fill="#61bbff" opacity="0.65" vectorEffect="non-scaling-stroke"/>}
              {previewPoint && <g className="crosshair" pointerEvents="none"><path d={`M ${view.x} ${previewPoint.y} H ${view.x + view.w} M ${previewPoint.x} ${view.y} V ${view.y + view.h}`} stroke="#9cb1c4" strokeWidth="0.55" opacity=".7" vectorEffect="non-scaling-stroke"/><rect x={previewPoint.x - view.w / 320} y={previewPoint.y - view.w / 320} width={view.w / 160} height={view.w / 160} fill="#212830" stroke="#d7e3ed" strokeWidth=".8" vectorEffect="non-scaling-stroke"/><circle cx={previewPoint.x} cy={previewPoint.y} r={view.w / 550} fill="#65b8ff" vectorEffect="non-scaling-stroke"/></g>}
              {previewPoint && draftPoints.length > 0 && <g className="dynamic-input" pointerEvents="none"><rect x={previewPoint.x + view.w / 80} y={previewPoint.y - view.w / 30} width={view.w / 5} height={view.w / 42} rx={view.w / 500} /><text x={previewPoint.x + view.w / 68} y={previewPoint.y - view.w / 19} transform={`translate(0 ${(previewPoint.y - view.w / 19) * 2}) scale(1 -1)`}>{fmt(distance(draftPoints[draftPoints.length - 1], previewPoint))} &lt; {fmt(angleBetween(draftPoints[draftPoints.length - 1], previewPoint) * 180 / Math.PI)}°</text></g>}
              </g>
            </svg>
            <div className="ucs-icon" aria-label="2D UCS: X red, Y green"><span className="ucs-y">Y</span><span className="ucs-x">X</span><i/></div>
            {entities.length === 0 && <div className="canvas-empty"><div className="empty-cube"><Box size={27}/></div><h2>Start drafting</h2><p>Choose a drawing tool and click in the canvas to place your first geometry.</p><div className="empty-shortcuts"><span>Type <kbd>LINE</kbd> to start</span><span>Type <kbd>CIRCLE</kbd></span><span>Type <kbd>RECTANGLE</kbd></span></div></div>}
            <div className="canvas-coordinates"><Crosshair size={12}/><span>X {fmt(mouseWorld.x)}</span><span>Y {fmt(mouseWorld.y)}</span></div>
            <div className="canvas-scale">MODEL SPACE <span>·</span> 1:{Math.max(1, Math.round(840 / view.w * 100))}</div>
          </div>

          <div className="command-area">
            <div className="command-history" aria-live="polite">
              <span>{commandHistory.slice(-2).join('  ·  ')}</span>
              <strong>{tool === 'select' ? status : `${selectedTool.label.toUpperCase()}  ·  ${draftPoints.length ? 'Specify next point' : selectedTool.hint}`}</strong>
              {tool === 'polyline' && draftPoints.length > 1 && <span className="command-options"><button onClick={() => setDraftPoints((points) => points.slice(0, -1))}>[Undo]</button><button onClick={() => runCommand('close')}>[Close]</button></span>}
            </div>
            {query.trim() && commandSuggestions.length > 0 && <div className="command-suggestions" id="command-suggestions" role="listbox" aria-label="Matching commands">
              <div className="suggestion-heading">COMMAND SUGGESTIONS <span>{commandSuggestions.length} MATCHES</span></div>
              {commandSuggestions.map((candidate, index) => <button
                key={`${candidate.command}-${candidate.label}`}
                type="button"
                role="option"
                aria-selected={index === activeSuggestion}
                className={`command-suggestion ${index === activeSuggestion ? 'active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => runCommand(candidate.command)}
              ><span className="command-tool-icon">{candidate.toolId ? tools.find((item) => item.id === candidate.toolId)?.glyph : '↵'}</span><span className="suggestion-name">{highlightMatch(candidate.command, query.trim())}</span><span className="suggestion-detail">{candidate.label}</span><span className="suggestion-command">({candidate.alias || candidate.command})</span></button>)}
              <div className="suggestion-footer">↑ ↓ browse <span>ENTER / SPACE run</span> <span>ESC close</span></div>
            </div>}
            <div className="command-label"><Command size={14}/><span>COMMAND</span></div>
            <input
              id="command-input"
              value={query}
              autoComplete="off"
              aria-autocomplete="list"
              aria-controls="command-suggestions"
              aria-expanded={Boolean(query.trim() && commandSuggestions.length > 0)}
              onFocus={() => setCommandFocused(true)}
              onBlur={() => setCommandFocused(false)}
              onChange={(event) => { setQuery(event.target.value); setActiveSuggestion(0); }}
              placeholder={tool === 'select' ? 'Command or alias… (LINE, CIRCLE, MOVE)' : 'Enter a command, X,Y, @dX,dY, or @distance<angle'}
              onKeyDown={(event) => {
                        if (event.key === 'Enter') { event.preventDefault(); if (query.trim()) { if (commandSuggestions.length) runCommand(commandSuggestions[activeSuggestion]?.command ?? commandSuggestions[0].command); else runCommand(); } else if (tool === 'select' && lastCommandRef.current) runCommand(lastCommandRef.current); else finishMultiPoint(); }
                else if (event.key === 'ArrowDown' && commandSuggestions.length) { event.preventDefault(); setActiveSuggestion((index) => (index + 1) % commandSuggestions.length); }
                else if (event.key === 'ArrowUp' && commandSuggestions.length) { event.preventDefault(); setActiveSuggestion((index) => (index - 1 + commandSuggestions.length) % commandSuggestions.length); }
                else if (event.key === 'Tab' && commandSuggestions.length) { event.preventDefault(); setQuery(commandSuggestions[activeSuggestion]?.command ?? commandSuggestions[0].command); setActiveSuggestion(0); }
                else if (event.key === ' ') { event.preventDefault(); if (query.trim()) { if (commandSuggestions.length) runCommand(commandSuggestions[activeSuggestion]?.command ?? commandSuggestions[0].command); else runCommand(); } else if (canFinish) finishMultiPoint(); else if (tool === 'select' && lastCommandRef.current) runCommand(lastCommandRef.current); }
                else if (event.key === 'Escape') { event.preventDefault(); setQuery(''); setCommandFocused(false); setDraftPoints([]); setTool('select'); setSelectedIds([]); setGripDrag(null); setBreakTargetId(null); setStatus('Command and selection cleared.'); }
              }}
            />
            {canFinish && <button className="finish-command" onClick={finishMultiPoint}><Check size={13}/> Finish</button>}
            <button className="command-run" onClick={() => runCommand()}>Run <span>↵</span></button>
          </div>
          <div className="statusbar">
            <div className="model-tabs"><button className="active">Model</button><button>Layout1</button><button>Layout2</button></div>
            <span className="status-message"><Activity size={12}/>{status}</span>
            <div className="status-controls"><span className="status-coordinates">X {fmt(mouseWorld.x)}  Y {fmt(mouseWorld.y)}  Z 0.0000</span><span className="status-unit" onClick={() => updateProject((current) => ({ ...current, units: current.units === 'mm' ? 'in' : 'mm' }))}>{project?.units ?? 'mm'} <ChevronDown size={11}/></span><span className={gridOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setGridOn((v) => !v)} title="Grid (F7)">GRID</span><span className={snapOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setSnapOn((v) => !v)} title="Snap (F9)">SNAP</span><span className={orthoOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setOrthoOn((v) => !v)} title="Ortho (F8)">ORTHO</span><span className={polarOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setPolarOn((v) => !v)} title="Polar tracking (F10)">POLAR</span><div className="osnap-control"><button className={osnapOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setOsnapOn((v) => !v)} title="Object snap (F3)">OSNAP</button><button className="osnap-menu-toggle" onClick={() => setShowOsnapMenu((v) => !v)} aria-label="Object snap modes"><ChevronDown size={10}/></button>{showOsnapMenu && <div className="osnap-menu">{['Endpoint', 'Midpoint', 'Center', 'Quadrant', 'Intersection', 'Perpendicular', 'Tangent'].map((mode) => <label key={mode}><input type="checkbox" checked={osnapModes.has(mode)} onChange={() => setOsnapModes((current) => { const next = new Set(current); if (next.has(mode)) next.delete(mode); else next.add(mode); return next; })}/>{mode}</label>)}</div>}</div><span className={lineweightOn ? 'status-toggle active' : 'status-toggle'} onClick={() => setLineweightOn((v) => !v)}>LWT</span><button className="customization-toggle" title="Customize status bar" onClick={() => setStatus('Status bar controls are configurable from their toggles.')}>≡</button><span className="status-zoom">{Math.round(840 / view.w * 100)}%</span></div>
          </div>
        </section>

        {showLayers && <aside className="inspector">
          <div className="inspector-tabs"><button className="active"><Layers size={14}/> Layers</button><button onClick={() => setStatus(selectedIds.length ? `${selectedIds.length} entities selected.` : 'No entities selected.')}>Properties</button></div>
          <div className="panel-section">
            <div className="panel-title">LAYER MANAGER <button title="Create layer" onClick={createLayer}><Plus size={14}/></button></div>
            <div className="layer-list">{layers.map((layer) => <div key={layer.id} className={`layer-row ${activeLayerId === layer.id ? 'current' : ''}`} onClick={() => setActiveLayerId(layer.id)}>
              <span className="layer-color" style={{ background: layer.color }}/><span className="layer-name">{layer.name}</span><button title={layer.visible ? 'Turn layer off' : 'Turn layer on'} onClick={(event) => { event.stopPropagation(); updateProject((current) => ({ ...current, layers: current.layers.map((item) => item.id === layer.id ? { ...item, visible: !item.visible } : item) })); }}>{layer.visible ? <Eye size={13}/> : <EyeOff size={13}/>}</button><button title={layer.frozen ? 'Thaw layer' : 'Freeze layer'} onClick={(event) => { event.stopPropagation(); updateProject((current) => ({ ...current, layers: current.layers.map((item) => item.id === layer.id ? { ...item, frozen: !item.frozen } : item) })); }}>{layer.frozen ? '❄' : '✳'}</button><button title={layer.locked ? 'Unlock layer' : 'Lock layer'} onClick={(event) => { event.stopPropagation(); updateProject((current) => ({ ...current, layers: current.layers.map((item) => item.id === layer.id ? { ...item, locked: !item.locked } : item) })); }}>{layer.locked ? <Lock size={13}/> : <span className="unlock-icon">⌑</span>}</button>
              </div>)}</div>
            <div className="layer-info"><span>Current layer</span><strong>{activeLayer.name}</strong></div>
          </div>
          <div className="panel-section">
            <div className="panel-title">SELECTION <span className="selection-count">{selectedIds.length}</span></div>
            {selectedEntities.length ? <>
              <div className="property-row"><span>Entity type</span><strong>{selectedEntities.length === 1 ? selectedEntities[0].kind : 'Multiple'}</strong></div>
              <div className="property-row"><span>Layer</span><strong>{getLayer(layers, selectedEntities[0].layerId).name}</strong></div>
              <div className="property-row"><span>Group</span><strong>{selectedEntities[0].groupId ? 'Grouped' : 'None'}</strong></div>
              {selectedEntities.length === 1 && <div className="property-row"><span>Perimeter</span><strong>{fmt(entityPerimeter(selectedEntities[0]))} {project?.units ?? 'mm'}</strong></div>}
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
