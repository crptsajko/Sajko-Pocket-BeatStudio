import { emptyPattern, starterProject } from './audio.js?v=0.11.0';
import { listProjects, writeProject } from './storage.js?v=0.11.0';

export const templates = [
  { id: 'boom', name: 'Dusty Break', description: '92 BPM / Boom bap', kit: 'boom', tempo: 92, hits: [[0,[0,6,9,14]],[1,[4,12]],[2,[2,6,8,10,14]],[4,[12]]] },
  { id: 'house', name: 'Four on the Floor', description: '124 BPM / House', kit: 'house', tempo: 124, hits: [[0,[0,4,8,12]],[3,[2,6,10,14]],[4,[4,12]]] },
  { id: 'funk', name: 'Pocket Groove', description: '108 BPM / Funk', kit: 'funk', tempo: 108, hits: [[0,[0,3,7,8,11]],[1,[4,12,15]],[2,[0,2,4,6,8,10,12,14]]] },
];

export function makeProject(template) {
  const project = starterProject();
  project.patterns[0] = emptyPattern();
  if (template) {
    project.name = template.name;
    project.bpm = template.tempo;
    project.kits = [template.kit, 'empty', 'empty', 'empty'];
    for (const [pad, steps] of template.hits) {
      for (const step of steps) project.patterns[0][pad] |= 1 << step;
    }
  }
  return project;
}

export const newProjectId = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

export function projectAddress(id) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  if (id) url.searchParams.set('project', id);
  return url.href;
}

export async function showProjectMenu(db, message) {
  const $ = (id) => document.getElementById(id);
  $('project-menu').hidden = false;
  let creating = false;
  async function create(template) {
    if (creating) return;
    if (!db) {
      location.assign(projectAddress('scratch'));
      return;
    }
    creating = true;
    const key = newProjectId();
    try {
      await writeProject(db, key, makeProject(template));
      location.assign(projectAddress(key));
    } catch {
      $('menu-status').textContent = 'Could not create a project. Check available storage and try again.';
    } finally {
      creating = false;
    }
  }
  $('new-project').addEventListener('click', () => create());
  for (const template of templates) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'template-ticket';
    button.dataset.template = template.id;
    const title = document.createElement('strong');
    title.textContent = template.name;
    const description = document.createElement('span');
    description.textContent = template.description;
    button.append(title, description);
    button.addEventListener('click', () => create(template));
    button.disabled = !db;
    $('template-list').append(button);
  }
  if (message) $('menu-status').textContent = message;
  if (!db) {
    $('saved-empty').textContent = 'Saved projects are unavailable on this device.';
    return;
  }
  try {
    const entries = await listProjects(db);
    $('saved-empty').hidden = Boolean(entries.length);
    for (const project of entries) {
      const row = document.createElement('a');
      row.className = 'project-ticket';
      row.href = projectAddress(project.id);
      row.dataset.projectId = project.id;
      const title = document.createElement('strong');
      title.textContent = project.name;
      const details = document.createElement('span');
      details.textContent = project.bpm + ' BPM · ' + new Date(project.updated).toLocaleDateString();
      row.append(title, details);
      $('saved-list').append(row);
    }
  } catch {
    $('menu-status').textContent = 'Could not list saved projects.';
  }
}
