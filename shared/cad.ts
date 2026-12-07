export type Point = { x: number; y: number };
export type EntityKind = 'line' | 'polyline' | 'rect' | 'circle' | 'arc' | 'ellipse' | 'polygon' | 'point' | 'text' | 'hatch' | 'spline' | 'dimension';
export type LineType = 'solid' | 'dashed' | 'dotted';

export interface CadEntity {
  id: string;
  kind: EntityKind;
  layerId: string;
  points?: Point[];
  x?: number; y?: number; width?: number; height?: number;
  cx?: number; cy?: number; r?: number; rx?: number; ry?: number;
  startAngle?: number; endAngle?: number;
  text?: string; fontSize?: number;
  fill?: string; stroke?: string; strokeWidth?: number; dash?: string;
  groupId?: string; locked?: boolean;
  dimensionType?: 'linear' | 'aligned' | 'radius' | 'diameter' | 'angular';
  meta?: Record<string, string | number | boolean>;
}

export interface CadLayer {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  frozen?: boolean;
  locked: boolean;
  lineType: LineType;
  lineWeight: number;
}

export interface CadProject {
  id: string;
  name: string;
  units: 'mm' | 'in';
  entities: CadEntity[];
  layers: CadLayer[];
  updatedAt: string;
}

export const defaultLayer = (): CadLayer => ({
  id: 'layer-0', name: '0', color: '#e7edf6', visible: true, frozen: false, locked: false, lineType: 'solid', lineWeight: 1.6
});

export const newProject = (name = 'Untitled drawing'): CadProject => ({
  id: crypto.randomUUID(), name, units: 'mm', entities: [], layers: [defaultLayer()], updatedAt: new Date().toISOString()
});
