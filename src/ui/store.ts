/**
 * Keeps the farm in this browser, on this computer. Written as one piece, so a
 * save is either all there or not there at all.
 *
 * Regular saves go in the browser's database. That can't finish while a page is
 * closing, so on the way out the farm goes in localStorage instead, which is
 * instant. It's picked up from there next time, until a regular save replaces it.
 */
import type { Farm, SavedFarm } from "../game/farm";
import { flatten, unflatten } from "./flat";

/** Adding ?farm=name to the address plays a separate farm, for trying things out. */
const SLOT = new URLSearchParams(location.search).get("farm") ?? "farm";
interface Entry { at: number; farm: SavedFarm }

/** Marks the last save this window read or wrote, to notice if another window has written since. Kept where it can be checked at once. */
const STAMP = `stamp:${SLOT}`, SPARE = `closing:${SLOT}`;
let mine: string | null = null;
const sign = (): void => { mine = crypto.randomUUID(); localStorage.setItem(STAMP, mine); };
let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return db ??= new Promise((ok, fail) => {
    const r = indexedDB.open("farm-sim-2", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("farms");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
/** Do something with the saves, and wait until it's safely on disk. */
async function within<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore, done: (v: T) => void) => void): Promise<T> {
  const d = await open();
  return new Promise((ok, fail) => {
    let out: T;
    const t = d.transaction("farms", mode);
    t.oncomplete = () => ok(out);
    t.onabort = t.onerror = () => fail(t.error);
    work(t.objectStore("farms"), (v) => { out = v; });
  });
}

export async function read(): Promise<Entry | null> {
  mine = localStorage.getItem(STAMP);
  const spare = localStorage.getItem(SPARE);
  if (spare) try { return unflatten(spare) as Entry; } catch (e) { console.error(e); localStorage.removeItem(SPARE); }
  const e = await within<Entry | null>("readonly", (s, done) => { const r = s.get(SLOT); r.onsuccess = () => done(r.result ?? null); });
  // No answer isn't the same as no farm: never start a new one over it.
  if (e === undefined) throw new Error("The saved farm didn't load");
  return e;
}

/** Save the farm. False if another window has saved since this one did, which is left alone. */
export async function write(farm: Farm): Promise<boolean> {
  if (localStorage.getItem(STAMP) !== mine) return false;
  sign();
  const entry: Entry = { at: Date.now(), farm: farm.pack() }, stamp = mine;
  await within("readwrite", (s) => { s.put(entry, SLOT); });
  if (localStorage.getItem(STAMP) === stamp) localStorage.removeItem(SPARE);
  return true;
}
/** Save it this instant, because the page may be about to close. */
export async function writeNow(farm: Farm): Promise<boolean> {
  if (localStorage.getItem(STAMP) !== mine) return false;
  try { localStorage.setItem(SPARE, flatten({ at: Date.now(), farm: farm.pack() })); }
  catch { return write(farm); } // no room for it
  sign();
  return true;
}

export const erase = (): Promise<void> => { sign(); localStorage.removeItem(SPARE); return within("readwrite", (s) => { s.delete(SLOT); }); };
/** Put a farm that won't open to one side, so a new one doesn't write over it. */
export const setAside = async (e: Entry): Promise<void> => { await within("readwrite", (s) => { s.put(e, `${SLOT} (won't open)`); s.delete(SLOT); }); localStorage.removeItem(SPARE); };
