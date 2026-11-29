/* MISSION 2027 — IndexedDB storage layer
   All modules save data through this file. Stores are created now
   so later stages can use them without changing the database. */
const DB = (() => {
  const NAME = 'mission2027';
  const VERSION = 1; // database structure version (not the app version)
  const STORES = ['settings', 'tasks', 'revisions', 'lectures', 'syllabus', 'formulas', 'habits', 'habitLogs', 'studyLogs'];
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('This browser does not support offline storage.'));
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach(s => {
          if (!db.objectStoreNames.contains(s)) {
            db.createObjectStore(s, { keyPath: s === 'settings' ? 'key' : 'id' });
          }
        });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      const result = fn(s);
      t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
      t.onerror = () => reject(friendly(t.error));
      t.onabort = () => reject(friendly(t.error) || new Error('Storage transaction aborted'));
    });
  }

  // Clear, readable messages for storage problems
  function friendly(err) {
    if (!err) return err;
    if (err.name === 'QuotaExceededError') return new Error('Phone storage is full. Free some space, then try again.');
    return err;
  }

  // Replaces ALL data in one transaction: either everything is saved or nothing changes.
  async function replaceAll(data) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORES, 'readwrite');
      STORES.forEach(name => {
        const s = t.objectStore(name);
        s.clear();
        (data[name] || []).forEach(rec => s.put(rec));
      });
      t.oncomplete = () => resolve();
      t.onerror = () => reject(friendly(t.error));
      t.onabort = () => reject(friendly(t.error) || new Error('Restore was cancelled; your data was not changed.'));
    });
  }

  return {
    STORES,
    open,
    replaceAll,
    keyOf: store => (store === 'settings' ? 'key' : 'id'),
    getAll: store => tx(store, 'readonly', s => s.getAll()),
    get: (store, key) => tx(store, 'readonly', s => s.get(key)),
    put: (store, value) => tx(store, 'readwrite', s => s.put(value)),
    remove: (store, key) => tx(store, 'readwrite', s => s.delete(key)),
    clear: store => tx(store, 'readwrite', s => s.clear()),
    async getSetting(key, fallback) {
      const row = await this.get('settings', key);
      return row ? row.value : fallback;
    },
    setSetting: (key, value) => tx('settings', 'readwrite', s => s.put({ key, value })),
    uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
  };
})();
