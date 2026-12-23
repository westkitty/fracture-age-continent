import { WorldState } from './types';

const DB_NAME = 'FractureAgeContinentDB';
const DB_VERSION = 1;
const STORE_NAME = 'worlds';
const ACTIVE_KEY = 'active_world';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorldToIDB(world: WorldState): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    world.lastSavedAt = Date.now();
    store.put(world, ACTIVE_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadWorldFromIDB(): Promise<WorldState | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(ACTIVE_KEY);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as WorldState) || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function clearWorldIDB(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export function serializeWorldJSON(world: WorldState): string {
  return JSON.stringify(world, null, 2);
}

export function parseWorldJSON(raw: string): WorldState {
  const parsed = JSON.parse(raw) as WorldState;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !parsed.snapshots ||
    !parsed.snapshots[1] ||
    !Array.isArray(parsed.snapshots[1].heights)
  ) {
    throw new Error('Invalid Fracture-Age Continent save file.');
  }
  return parsed;
}
