// Reads a classic ZIP directory to locate the data even when the local header
// omits sizes (data descriptor). Only the selected member is decompressed.
async function casaCivilInput(file) {
  if (!/\.zip$/i.test(file.name)) return file;

  const invalid = () => new Error('O ZIP está incompleto ou corrompido.');
  const view = async (start, length) => {
    if (start < 0 || start + length > file.size) throw invalid();
    return new DataView(await file.slice(start, start + length).arrayBuffer());
  };
  const tailSize = Math.min(file.size, 65557);
  const tail = await view(file.size - tailSize, tailSize);
  let end = tailSize - 22;
  while (end >= 0 && !(tail.getUint32(end, true) === 0x06054b50 &&
      end + 22 + tail.getUint16(end + 20, true) === tailSize)) end--;
  if (end < 0) throw invalid();
  const count = tail.getUint16(end + 10, true);
  const start = tail.getUint32(end + 16, true);
  const length = tail.getUint32(end + 12, true);
  if (tail.getUint32(end + 4, true) || tail.getUint16(end + 8, true) !== count ||
      start === 0xffffffff || length === 0xffffffff) {
    throw new Error('Use um ZIP comum, em um único volume.');
  }
  if (start + length > file.size - tailSize + end) throw invalid();
  const dir = await view(start, length);
  let entry, offset = 0;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > length || dir.getUint32(offset, true) !== 0x02014b50) throw invalid();
    const nameSize = dir.getUint16(offset + 28, true);
    const next = offset + 46 + nameSize + dir.getUint16(offset + 30, true) + dir.getUint16(offset + 32, true);
    if (next > length) throw invalid();
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, offset + 46, nameSize));
    if (/\.(csv|txt)$/i.test(name) && !/(^|\/)(__MACOSX\/|\._)/.test(name)) {
      if (entry) throw new Error('Há mais de um CSV ou TXT no ZIP. Selecione a base desejada separadamente.');
      entry = {
        flags: dir.getUint16(offset + 8, true), method: dir.getUint16(offset + 10, true),
        crc: dir.getUint32(offset + 16, true), compressed: dir.getUint32(offset + 20, true),
        size: dir.getUint32(offset + 24, true), local: dir.getUint32(offset + 42, true)
      };
    }
    offset = next;
  }
  if (!entry) throw new Error('O ZIP deve conter um arquivo CSV ou TXT.');
  if (entry.flags & 1) throw new Error('Use um ZIP sem senha.');
  if (![0, 8].includes(entry.method)) throw new Error('Use um ZIP com compressão Deflate ou sem compressão.');
  const local = await view(entry.local, 30);
  if (local.getUint32(0, true) !== 0x04034b50 || local.getUint16(8, true) !== entry.method) throw invalid();
  const dataStart = entry.local + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  if (dataStart + entry.compressed > start) throw invalid();
  const table = Uint32Array.from({length: 256}, (_, n) => {
    for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  return {
    size: entry.size,
    stream() {
      let bytes = file.slice(dataStart, dataStart + entry.compressed).stream();
      if (entry.method === 8) {
        try { bytes = bytes.pipeThrough(new DecompressionStream('deflate-raw')); }
        catch { throw new Error('Atualize o navegador ou selecione o CSV ou TXT descompactado.'); }
      }
      let read = 0, crc = 0xffffffff;
      return bytes.pipeThrough(new TransformStream({
        transform(chunk, controller) {
          read += chunk.length;
          if (read > entry.size) throw invalid();
          for (let i = 0; i < chunk.length; i++) crc = (crc >>> 8) ^ table[(crc ^ chunk[i]) & 255];
          controller.enqueue(chunk);
        },
        flush() {
          if (read !== entry.size || (~crc >>> 0) !== entry.crc) throw invalid();
        }
      }));
    }
  };
}
