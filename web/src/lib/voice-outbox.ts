// Only recordings the user has submitted go here. Keep the original request ID
// across reloads so a lost response and a retry still produce just one comment.
export interface Recording {
  sound: Blob;
  at?: number;
  /** Pairs of recording time and clip time, in seconds. */
  track: [number, number][];
}
export interface OutgoingVoice extends Recording {
  id: string;
  item: string;
  /** on a board's draft, the board and the draft's version: the note is the draft's, not the item's */
  board?: string;
  version?: number;
  time: number;
}

const store = "outbox";

async function transaction<T>(mode: IDBTransactionMode, run: (notes: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("moody-voice", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(store, { keyPath: "id" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = run(tx.objectStore(store));
      // A successful request alone doesn't guarantee the data was committed.
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const saveVoice = (note: OutgoingVoice) => transaction("readwrite", s => s.put(note));
export const removeVoice = (id: string) => transaction("readwrite", s => s.delete(id));
export const unsentVoices = () => transaction<OutgoingVoice[]>("readonly", s => s.getAll());

// Warn about leaving only while audio has no durable copy.
export function protectVoice() {
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = true;
  };
  window.addEventListener("beforeunload", warn);
  return () => window.removeEventListener("beforeunload", warn);
}
