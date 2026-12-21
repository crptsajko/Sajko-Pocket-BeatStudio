const snapshots = new WeakMap();
const LEGACY_ID = 'legacy';
const DRAFT_ASSET = -1;

export function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sajo-pocket-studio', 4);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) request.result.createObjectStore('projects');
      if (oldVersion < 2) request.result.createObjectStore('samples', { keyPath: 'pad' });
      if (oldVersion < 3) {
        request.result.createObjectStore('sessions', { keyPath: 'id' });
        request.result.createObjectStore('sessionSamples', { keyPath: ['id', 'pad'] }).createIndex('session', 'id');
      }
      request.result.createObjectStore('studioLibrary', { keyPath: 'id' });
      request.result.createObjectStore('studioAssets');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Project storage is blocked'));
  });
}

function complete(transaction, result) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(result());
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function migrateProject(db) {
  const tx = db.transaction(['projects', 'samples', 'sessions', 'sessionSamples'], 'readwrite');
  const sessions = tx.objectStore('sessions');
  const migrated = sessions.get(LEGACY_ID);
  const oldProject = tx.objectStore('projects').get('current');
  const oldSamples = tx.objectStore('samples').getAll();

  // All requests run in the same transaction; the last request can safely enqueue the migration.
  oldSamples.onsuccess = () => {
    const project = oldProject.result;
    if (!project || migrated.result) return;
    const { samples, usesSampleStore, ...data } = project;
    sessions.put({ id: LEGACY_ID, updated: Date.now(), data });
    const assets = tx.objectStore('sessionSamples');
    const entries = usesSampleStore ? oldSamples.result :
      Object.entries(samples ?? {}).map(([pad, sample]) => ({ pad: Number(pad), sample }));
    for (const { pad, sample } of entries) assets.put({ id: LEGACY_ID, pad, sample });
    // Release the old copy only when the new project and all assets can commit atomically.
    tx.objectStore('projects').delete('current');
    tx.objectStore('samples').clear();
  };
  return complete(tx, () => undefined);
}

export function listProjects(db) {
  const tx = db.transaction('sessions');
  const req = tx.objectStore('sessions').getAll();
  return complete(tx, () => req.result
    .map(({ id, updated, data }) => ({ id, updated, name: data.name, bpm: data.bpm }))
    .sort((a, b) => b.updated - a.updated));
}

function dbSnapshots(db) {
  if (!snapshots.has(db)) snapshots.set(db, new Map());
  return snapshots.get(db);
}

export function readProject(db, id) {
  const tx = db.transaction(['sessions', 'sessionSamples']);
  const session = tx.objectStore('sessions').get(id);
  const assets = tx.objectStore('sessionSamples').index('session').getAll(id);
  return complete(tx, () => {
    if (!session.result) return null;
    const stored = Object.fromEntries(assets.result.map(({ pad, sample }) => [pad, sample]));
    dbSnapshots(db).set(id, stored);
    const { [DRAFT_ASSET]: draftSample, ...samples } = stored;
    const { draftSettings, ...data } = session.result.data;
    return { ...data, samples, ...(draftSample && draftSettings && { draft: { sample: draftSample, settings: draftSettings } }) };
  });
}

export function writeProject(db, id, project) {
  const { samples, draft, ...data } = project;
  const before = dbSnapshots(db).get(id) ?? {};
  const current = { ...samples, ...(draft && { [DRAFT_ASSET]: draft.sample }) };
  const tx = db.transaction(['sessions', 'sessionSamples'], 'readwrite');
  const assets = tx.objectStore('sessionSamples');
  for (const [pad, sample] of Object.entries(current)) {
    if (before[pad] !== sample) assets.put({ id, pad: Number(pad), sample });
  }
  for (const pad of Object.keys(before)) if (!current[pad]) assets.delete([id, Number(pad)]);
  tx.objectStore('sessions').put({ id, updated: Date.now(), data: { ...data, ...(draft && { draftSettings: draft.settings }) } });
  return complete(tx, () => { dbSnapshots(db).set(id, current); });
}

export function listStudioItems(db) {
  const tx = db.transaction('studioLibrary');
  const request = tx.objectStore('studioLibrary').getAll();
  return complete(tx, () => request.result.sort((a, b) => b.updated - a.updated));
}

export function readStudioItem(db, id) {
  const tx = db.transaction('studioAssets');
  const request = tx.objectStore('studioAssets').get(id);
  return complete(tx, () => request.result);
}

export function writeStudioItem(db, item, payload) {
  const tx = db.transaction(['studioLibrary', 'studioAssets'], 'readwrite');
  tx.objectStore('studioLibrary').put(item);
  if (payload !== undefined) tx.objectStore('studioAssets').put(payload, item.id);
  return complete(tx, () => undefined);
}

export function deleteStudioItem(db, id) {
  const tx = db.transaction(['studioLibrary', 'studioAssets'], 'readwrite');
  tx.objectStore('studioLibrary').delete(id);
  tx.objectStore('studioAssets').delete(id);
  return complete(tx, () => undefined);
}
