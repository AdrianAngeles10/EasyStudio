/* A small key-value store in the browser. Saving is a convenience, so if it fails the app carries on without it. */
const NAME = 'ggeasy-studios';
const OLD_NAME = 'gingerbeat'; // what the app was called before; songs saved then are moved over once

const openDatabase = (name = NAME) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('p');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/* opened recordings are kept under this and their source id */
export const recordingKey = (id) => 'audio:' + id;

export async function moveOldRecords(firstSource) {
  try {
    const databases = (await indexedDB.databases?.()) ?? [];
    if (!databases.some((d) => d.name === OLD_NAME)) return;
    const old = await openDatabase(OLD_NAME);
    const store = old.transaction('p').objectStore('p');
    const [project, audio] = await Promise.all(['project', 'audio'].map((key) => finished(store.get(key))));
    old.close();
    if (project && !(await readRecord('project'))) {
      if (audio) await writeRecord(recordingKey(firstSource), audio);
      await writeRecord('project', project);
      if (!(await readRecord('project'))) return;
    }
    indexedDB.deleteDatabase(OLD_NAME);
  } catch {}
}

/* forgets recordings that the saved project no longer uses */
export async function forgetRecordings(except) {
  try {
    const db = await openDatabase();
    const keep = new Set(except.map(recordingKey));
    const keys = await finished(db.transaction('p').objectStore('p').getAllKeys());
    db.close();
    for (const key of keys) if (String(key).startsWith('audio:') && !keep.has(key)) await writeRecord(key, null);
  } catch {}
}

/* saves a value, or removes it when it is null. Returns whether that worked; it fails when the browser is out of room */
export async function writeRecord(key, value) {
  try {
    const db = await openDatabase();
    const transaction = db.transaction('p', 'readwrite');
    const store = transaction.objectStore('p');
    if (value == null) store.delete(key);
    else store.put(value, key);
    const worked = await new Promise((resolve) => {
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = transaction.onabort = () => resolve(false);
    });
    db.close();
    return worked;
  } catch {
    return false;
  }
}

/* the saved value, or undefined */
export async function readRecord(key) {
  try {
    const db = await openDatabase();
    const value = await finished(db.transaction('p').objectStore('p').get(key));
    db.close();
    return value;
  } catch {}
}
