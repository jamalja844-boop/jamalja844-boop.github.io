// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// Offline wachtrij in IndexedDB (blijft bewaard als de app sluit). Elke actie krijgt een uniek id zodat de
// server dubbele verzending herkent. Synchroniseert automatisch zodra er weer verbinding is.
const DB = "clean_offline";
const STORE = "acties";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = f(t.objectStore(STORE));
    t.oncomplete = () => res(req ? (req as IDBRequest<T>).result : undefined);
    t.onerror = () => rej(t.error);
  });
}
export const queueAdd = (a: any) => tx("readwrite", (s) => { s.put(a); });
export const queueAll = async () => ((await tx<any[]>("readonly", (s) => s.getAll())) || []).sort((a, b) => a.at.localeCompare(b.at));
export const queueRemove = (id: string) => tx("readwrite", (s) => { s.delete(id); });
export const queueClear = () => tx("readwrite", (s) => { s.clear(); });
