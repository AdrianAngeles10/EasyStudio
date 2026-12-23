/* Puts one file in a ZIP without compressing it, for places that allow saving a ZIP but not a WAV. */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function checksum(bytes) {
  let crc = ~0;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

/* fields: [size in bytes, value], written one after another, little end first */
function record(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return view;
}

export async function zipFile(filename, blob) {
  const name = new TextEncoder().encode(filename);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  /* version, "the name is UTF-8", no compression, time, date, checksum, sizes, name length, no extra field */
  const about = [
    [2, 20],
    [2, 0x800],
    [2, 0],
    [2, time],
    [2, date],
    [4, checksum(bytes)],
    [4, bytes.length],
    [4, bytes.length],
    [2, name.length],
    [2, 0],
  ];
  const header = record([[4, 0x04034b50], ...about]);
  const entry = record([[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, 0]]);
  const entryStart = header.byteLength + name.length + bytes.length;
  const end = record([
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, 1],
    [2, 1],
    [4, entry.byteLength + name.length],
    [4, entryStart],
    [2, 0],
  ]);
  return new Blob([header, name, bytes, entry, name, end], { type: 'application/zip' });
}
