// Optimistic transaction harness: enforces read-before-write and retries on
// document/query version conflicts. It does not replace an emulator integration test.
// set(..., { merge: true }) merges maps deeply and applies FieldValue.increment, like Firestore.
const isIncrement = value => value?.constructor?.name === "NumericIncrementTransform";
const isMap = value => value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date) && !isIncrement(value);
function mergeDeep(target = {}, source) {
  const result = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (isIncrement(value)) result[key] = (typeof result[key] === "number" ? result[key] : 0) + value.operand;
    else if (isMap(value)) result[key] = mergeDeep(isMap(result[key]) ? result[key] : {}, value);
    else result[key] = value;
  }
  return result;
}

export class MemoryFirestore {
  constructor() { this.reset(); }
  reset() { this.records = new Map(); this.versions = new Map(); this.serial = 0; this.conflicts = 0; this.beforeCommit = null; }
  collection(name) { return new Query(this, name); }
  getAll(...refs) { return Promise.all(refs.map(ref => ref.get())); }
  batch() {
    const writes = [];
    return {
      set: (ref, value) => writes.push([ref, value, "set"]),
      update: (ref, value) => writes.push([ref, value, "update"]),
      delete: ref => writes.push([ref, null, "delete"]),
      commit: async () => { for (const [ref, value, mode] of writes) this.write(ref, value, mode); },
    };
  }
  snapshot(ref) {
    const value = this.records.get(ref.path);
    return { id: ref.id, ref, exists: value !== undefined, data: () => value === undefined ? undefined : structuredClone(value) };
  }
  write(ref, value, mode) {
    if (mode === "delete") this.records.delete(ref.path);
    else if (mode === "merge") this.records.set(ref.path, structuredClone(mergeDeep(this.records.get(ref.path), value)));
    else this.records.set(ref.path, structuredClone(mode === "update" ? { ...this.records.get(ref.path), ...value } : value));
    this.versions.set(ref.path, (this.versions.get(ref.path) || 0) + 1);
    const collection = ref.path.split("/")[0];
    this.versions.set(collection, (this.versions.get(collection) || 0) + 1);
  }
  async runTransaction(callback) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const reads = new Map();
      const writes = [];
      const get = async ref => {
        if (writes.length) throw new Error("Firestore transactions require all reads before writes.");
        const key = ref.path || ref.name;
        reads.set(key, this.versions.get(key) || 0);
        return ref.get();
      };
      const tx = { get, getAll: (...refs) => Promise.all(refs.map(get)) };
      for (const mode of ["set", "update", "create", "delete"]) tx[mode] = (ref, value) => writes.push({ ref, value, mode });
      const result = await callback(tx);
      if (this.beforeCommit) { const hook = this.beforeCommit; this.beforeCommit = null; await hook(); }
      if ([...reads].some(([key, version]) => (this.versions.get(key) || 0) !== version)) { this.conflicts++; continue; }
      for (const { ref, mode } of writes) {
        if (mode === "create" && this.records.has(ref.path)) throw new Error("Already exists");
        if (mode === "update" && !this.records.has(ref.path)) throw new Error("Not found");
      }
      for (const { ref, value, mode } of writes) this.write(ref, value, mode);
      return result;
    }
    throw new Error("Contention limit");
  }
}

class Query {
  constructor(db, name, filters = [], maximum = Infinity, cursor = "") { Object.assign(this, { db, name, filters, maximum, cursor }); }
  doc(id) {
    const db = this.db;
    const path = this.name + "/" + (id || "auto-" + ++db.serial);
    const ref = { path, id: path.split("/")[1] };
    ref.get = async () => db.snapshot(ref);
    ref.set = async (value, options) => db.write(ref, value, options?.merge ? "merge" : "set");
    ref.create = async value => { if (db.records.has(path)) throw new Error("Already exists"); db.write(ref, value, "set"); };
    ref.update = async value => db.write(ref, value, "update");
    ref.delete = async () => db.write(ref, null, "delete");
    return ref;
  }
  where(field, operator, value) {
    const tests = { "==": actual => actual === value, in: actual => value.includes(actual), "<": actual => actual < value };
    const test = tests[operator];
    if (!test) throw new Error("Unsupported query");
    return new Query(this.db, this.name, [...this.filters, [field, test]], this.maximum, this.cursor);
  }
  async add(value) { const ref = this.doc(); await ref.set(value); return ref; }
  limit(maximum) { return new Query(this.db, this.name, this.filters, maximum, this.cursor); }
  orderBy() { return this; }
  startAfter(snapshot) { return new Query(this.db, this.name, this.filters, this.maximum, snapshot.id); }
  async get() {
    const docs = [...this.db.records.keys()].filter(path => path.startsWith(this.name + "/"))
      .map(path => this.db.snapshot(this.doc(path.split("/")[1])))
      .filter(snap => snap.id > this.cursor && this.filters.every(([field, test]) => test(snap.data()[field])))
      .sort((a, b) => a.id.localeCompare(b.id)).slice(0, this.maximum);
    return { docs, size: docs.length, empty: !docs.length };
  }
}
