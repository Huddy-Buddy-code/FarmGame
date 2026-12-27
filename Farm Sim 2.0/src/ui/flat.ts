/**
 * Turns a save into one piece of text and back. The big number arrays are packed
 * two bytes to a letter, which keeps a whole farm small enough for localStorage.
 */
const KINDS = { Float32Array, Uint8Array };

export function flatten(value: unknown): string {
  let packed = "";
  const json = JSON.stringify(value, (_, v: unknown) => {
    if (!ArrayBuffer.isView(v)) return v;
    const kind = v.constructor.name, bytes = new Uint8Array(v.byteLength + (v.byteLength % 2)), from = packed.length;
    if (!(kind in KINDS)) throw new Error(`Can't save a ${kind}`);
    bytes.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    const letters = new Uint16Array(bytes.buffer);
    for (let i = 0; i < letters.length; i += 8192) packed += String.fromCharCode(...letters.subarray(i, i + 8192));
    return { kind, from, bytes: v.byteLength };
  });
  return `${json.length}|${json}${packed}`;
}

export function unflatten(text: string): unknown {
  const bar = text.indexOf("|"), start = bar + 1 + Number(text.slice(0, bar));
  return JSON.parse(text.slice(bar + 1, start), (_, v: { kind?: keyof typeof KINDS; from: number; bytes: number } | null) => {
    if (!v?.kind || !(v.kind in KINDS) || v.bytes === undefined) return v;
    const letters = new Uint16Array(Math.ceil(v.bytes / 2));
    for (let i = 0; i < letters.length; i++) letters[i] = text.charCodeAt(start + v.from + i);
    return new KINDS[v.kind](letters.buffer.slice(0, v.bytes));
  });
}
