import express from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CadProject } from '../shared/cad.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, 'data');
const dataFile = path.join(dataDir, 'projects.json');
const distDir = path.resolve(here, '../../dist');
app.use(express.json({ limit: '12mb' }));

async function readProjects(): Promise<CadProject[]> {
  try {
    const raw = await readFile(dataFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return [];
  }
}

async function writeProjects(projects: CadProject[]) {
  await mkdir(dataDir, { recursive: true });
  const temporary = `${dataFile}.tmp`;
  await writeFile(temporary, JSON.stringify(projects, null, 2), 'utf8');
  const { rename } = await import('node:fs/promises');
  await rename(temporary, dataFile);
}

function validProject(value: unknown): value is CadProject {
  if (!value || typeof value !== 'object') return false;
  const project = value as Partial<CadProject>;
  return typeof project.id === 'string' && typeof project.name === 'string'
    && Array.isArray(project.entities) && Array.isArray(project.layers)
    && (project.units === 'mm' || project.units === 'in');
}

app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'AADC 2D CAD Studio', version: '0.1.0' }));

app.get('/api/projects', async (_req, res, next) => {
  try { res.json(await readProjects()); } catch (error) { next(error); }
});

app.post('/api/projects', async (req, res, next) => {
  try {
    const input = req.body as Partial<CadProject>;
    const project: CadProject = {
      id: typeof input.id === 'string' ? input.id : randomUUID(),
      name: typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 100) : 'Untitled drawing',
      units: input.units === 'in' ? 'in' : 'mm',
      entities: Array.isArray(input.entities) ? input.entities : [],
      layers: Array.isArray(input.layers) && input.layers.length ? input.layers : [{ id: 'layer-0', name: '0', color: '#e7edf6', visible: true, locked: false, lineType: 'solid', lineWeight: 1.6 }],
      updatedAt: new Date().toISOString()
    };
    const projects = await readProjects();
    projects.unshift(project);
    await writeProjects(projects);
    res.status(201).json(project);
  } catch (error) { next(error); }
});

app.get('/api/projects/:id', async (req, res, next) => {
  try {
    const project = (await readProjects()).find((item) => item.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json(project);
  } catch (error) { next(error); }
});

app.put('/api/projects/:id', async (req, res, next) => {
  try {
    if (!validProject(req.body)) return res.status(400).json({ error: 'Invalid project document' });
    const projects = await readProjects();
    const index = projects.findIndex((item) => item.id === req.params.id);
    if (index < 0) return res.status(404).json({ error: 'Project not found' });
    const project: CadProject = { ...req.body, id: req.params.id, name: req.body.name.trim().slice(0, 100) || 'Untitled drawing', updatedAt: new Date().toISOString() };
    projects[index] = project;
    await writeProjects(projects);
    res.json(project);
  } catch (error) { next(error); }
});

app.post('/api/projects/:id/duplicate', async (req, res, next) => {
  try {
    const projects = await readProjects();
    const source = projects.find((item) => item.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'Project not found' });
    const copy: CadProject = { ...source, id: randomUUID(), name: `${source.name} copy`, updatedAt: new Date().toISOString(), entities: source.entities.map((entity) => ({ ...entity, id: randomUUID() })) };
    projects.unshift(copy);
    await writeProjects(projects);
    res.status(201).json(copy);
  } catch (error) { next(error); }
});

app.delete('/api/projects/:id', async (req, res, next) => {
  try {
    const projects = await readProjects();
    const nextProjects = projects.filter((item) => item.id !== req.params.id);
    if (nextProjects.length === projects.length) return res.status(404).json({ error: 'Project not found' });
    await writeProjects(nextProjects);
    res.status(204).end();
  } catch (error) { next(error); }
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: 'An unexpected server error occurred' });
});

app.listen(port, '0.0.0.0', () => console.log(`AADC API listening on http://0.0.0.0:${port}`));
