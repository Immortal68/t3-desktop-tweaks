import { createHash } from 'node:crypto';
import { closeSync, fstatSync, fsyncSync, openSync, readSync, realpathSync, unlinkSync, writeSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const sha = () => createHash('sha256');
export const sha256 = (bytes) => sha().update(bytes).digest('hex');
const own = (o, k) => Object.hasOwn(o, k);
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const integer = (n) => Number.isSafeInteger(n) && n >= 0;
const maxHeader = 64 * 1024 ** 2;
const chunkSize = 1024 ** 2;
const validName = (name) => name !== '' && name !== '.' && name !== '..' && !/[\\/\x00]/.test(name);
const requireValid = (condition, message) => { if (!condition) throw new Error(message); };

function readInto(fd, buffer, length, at) {
  for (let done = 0; done < length;) {
    const n = readSync(fd, buffer, done, length - done, at + done);
    requireValid(n !== 0, `Unexpected EOF at ${at + done}`);
    done += n;
  }
  return buffer.subarray(0, length);
}

function readAt(fd, length, offset) {
  return readInto(fd, Buffer.allocUnsafe(length), length, offset);
}

function writeAll(fd, bytes) {
  for (let start = 0; start < bytes.length;) {
    const n = writeSync(fd, bytes, start, bytes.length - start);
    requireValid(n > 0, 'Short ASAR write');
    start += n;
  }
}

function eachChunk(fd, offset, size, use) {
  const buffer = Buffer.allocUnsafe(Math.min(chunkSize, size));
  for (let i = 0; i < size; i += buffer.length) {
    use(readInto(fd, buffer, Math.min(buffer.length, size - i), offset + i));
  }
}

function fileSize(fd) {
  const stat = fstatSync(fd);
  requireValid(stat.isFile() && integer(stat.size), 'Expected a regular file of supported size');
  return stat.size;
}

export function sha256File(path) {
  const fd = openSync(path, 'r');
  try {
    const hash = sha();
    eachChunk(fd, 0, fileSize(fd), (part) => hash.update(part));
    return hash.digest('hex');
  } finally { closeSync(fd); }
}

export function encodeHeader(tree) {
  const json = Buffer.from(JSON.stringify(tree), 'utf8');
  const padded = Math.ceil(json.length / 4) * 4;
  requireValid(padded + 8 <= maxHeader, 'ASAR header too large');
  const out = Buffer.alloc(16 + padded);
  out.writeUInt32LE(4, 0); // Outer Pickle contains one uint32: the inner Pickle size.
  out.writeUInt32LE(padded + 8, 4);
  out.writeUInt32LE(padded + 4, 8);
  out.writeUInt32LE(json.length, 12);
  json.copy(out, 16);
  return out;
}

function treeEntries(tree, payloadSize) {
  const entries = new Map();
  function walk(node, prefix, inheritedUnpacked) {
    requireValid(object(node.files), `Invalid ASAR directory: ${prefix || '/'}`);
    for (const [name, entry] of Object.entries(node.files)) {
      const path = prefix + name;
      requireValid(validName(name) && object(entry), `Invalid ASAR path/entry: ${path}`);
      const unpacked = inheritedUnpacked || entry.unpacked === true;
      if (own(entry, 'files')) {
        requireValid(!own(entry, 'link'), `Ambiguous ASAR directory/link: ${path}`);
        entries.set(path, { kind: 'directory', entry, unpacked });
        walk(entry, path + '/', unpacked);
      } else if (own(entry, 'link')) {
        requireValid(typeof entry.link === 'string' && (entry.link === '' || entry.link.split('/').every(validName)), `Invalid ASAR link: ${path}`);
        entries.set(path, { kind: 'link', entry, unpacked });
      } else {
        requireValid(integer(entry.size), `Invalid ASAR size: ${path}`);
        const offset = unpacked ? null : Number(entry.offset);
        requireValid(unpacked || (typeof entry.offset === 'string' && /^\d+$/.test(entry.offset) && integer(offset) && offset <= payloadSize && entry.size <= payloadSize - offset), `Invalid ASAR offset: ${path}`);
        entries.set(path, { kind: unpacked ? 'unpacked' : 'packed', entry, offset });
      }
    }
  }
  requireValid(object(tree), 'Invalid ASAR root');
  walk(tree, '', tree.unpacked === true);
  const packed = [...entries].filter(([, file]) => file.kind === 'packed' && file.entry.size > 0).sort((a, b) => a[1].offset - b[1].offset);
  let start = 0, end = 0;
  for (const [path, file] of packed) {
    // Electron's packager can deduplicate identical byte ranges.
    if (file.offset === start && file.offset + file.entry.size === end) continue;
    requireValid(file.offset >= end, `Partially overlapping ASAR payload: ${path}`);
    start = file.offset;
    end = file.offset + file.entry.size;
  }
  return entries;
}

export function openAsar(path, { unpackedRoot = `${path}.unpacked` } = {}) {
  const fd = openSync(path, 'r');
  try {
    const size = fileSize(fd);
    const prefix = readAt(fd, 16, 0);
    const inner = prefix.readUInt32LE(4);
    const jsonLength = prefix.readUInt32LE(12);
    requireValid(prefix.readUInt32LE(0) === 4 && inner <= maxHeader && inner + 8 <= size &&
      prefix.readUInt32LE(8) === inner - 4 && Math.ceil(jsonLength / 4) * 4 + 8 === inner, 'Invalid ASAR Pickle header');
    const dataStart = 8 + inner;
    const raw = readAt(fd, dataStart, 0);
    const json = raw.subarray(16, 16 + jsonLength);
    const tree = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
    const entries = treeEntries(tree, size - dataStart);
    return { fd, path, size, raw, tree, dataStart, entries, unpackedRoot, headerHash: sha256(json) };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

export const closeAsar = (archive) => closeSync(archive.fd);

export function withAsar(path, fn, options) {
  const archive = openAsar(path, options);
  try { return fn(archive); }
  finally { closeAsar(archive); }
}

export function readPacked(archive, path) {
  const file = archive.entries.get(path);
  requireValid(file?.kind === 'packed', `Not a packed ASAR file: ${path}`);
  return readAt(archive.fd, file.entry.size, archive.dataStart + file.offset);
}

function digest(fd, offset, length, blockSize) {
  const full = sha();
  const blocks = [];
  let block = sha();
  let filled = 0;
  eachChunk(fd, offset, length, (chunk) => {
    full.update(chunk);
    if (!blockSize) return;
    while (chunk.length) {
      const n = Math.min(chunk.length, blockSize - filled);
      block.update(chunk.subarray(0, n));
      chunk = chunk.subarray(n);
      filled += n;
      if (filled === blockSize) {
        blocks.push(block.digest('hex'));
        block = sha();
        filled = 0;
      }
    }
  });
  if (blockSize && (filled || length === 0)) blocks.push(block.digest('hex'));
  return { hash: full.digest('hex'), blocks };
}

function unpackedPath(archive, name) {
  requireValid(process.platform !== 'win32' || !name.includes(':'), `Invalid Windows sidecar path: ${name}`);
  const root = realpathSync(archive.unpackedRoot);
  const path = realpathSync(resolve(root, ...name.split('/')));
  const rel = relative(root, path);
  requireValid(rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel), `Sidecar escapes unpacked directory: ${name}`);
  return path;
}

function validateLink(archive, name) {
  let path = name;
  const seen = new Set();
  while (path) {
    requireValid(!seen.has(path) && seen.size < 128, `ASAR link cycle: ${name}`);
    seen.add(path);
    const direct = archive.entries.get(path);
    if (direct && direct.kind !== 'link') return;
    const parts = path.split('/');
    let next;
    for (let i = parts.length; i >= 1; i--) {
      const alias = archive.entries.get(parts.slice(0, i).join('/'));
      if (alias?.kind === 'link') {
        next = [alias.entry.link, ...parts.slice(i)].filter(Boolean).join('/');
        break;
      }
    }
    requireValid(next !== undefined, `Broken ASAR link: ${name}`);
    path = next;
  }
}

function inspectWinCertificate(fd, size) {
  if (size < 256) return null;
  const dos = readAt(fd, 64, 0);
  const pe = dos.readUInt32LE(60);
  if (dos.toString('ascii', 0, 2) !== 'MZ' || pe < 64 || pe > size - 176) return null;
  const header = readAt(fd, 176, pe);
  if (header.readUInt32LE(0) !== 0x4550) return null;
  const magic = header.readUInt16LE(24);
  const dir = magic === 0x20b ? 168 : magic === 0x10b ? 152 : 0;
  if (!dir || header.readUInt16LE(20) < dir + 8 - 24 || header.readUInt32LE(dir - 36) < 5) return null;
  const offset = header.readUInt32LE(dir);
  const length = header.readUInt32LE(dir + 4);
  if (offset < pe + 176 || offset % 8 !== 0 || length < 8 || offset + length !== size) return null;
  const cert = readAt(fd, 8, offset);
  return cert.readUInt32LE(0) <= length && cert.readUInt32LE(0) > 8 && cert.readUInt16LE(6) === 2 ? { offset, length } : null;
}

export function verifyAsar(archive, { allowSignedSidecars = false } = {}) {
  const files = new Map();
  const signedSidecars = [];
  const counts = { packed: 0, unpacked: 0, directory: 0, link: 0 };
  for (const [name, f] of archive.entries) {
    counts[f.kind]++;
    if (f.kind === 'link') validateLink(archive, name);
    if (f.kind !== 'packed' && f.kind !== 'unpacked') continue;
    const unpacked = f.kind === 'unpacked';
    const fd = unpacked ? openSync(unpackedPath(archive, name), 'r') : archive.fd;
    try {
      const size = unpacked ? fileSize(fd) : f.entry.size;
      const integrity = f.entry.integrity;
      if (integrity !== undefined) requireValid(object(integrity) && integrity.algorithm === 'SHA256' && integer(integrity.blockSize) &&
        integrity.blockSize > 0 && Array.isArray(integrity.blocks) && /^[0-9a-f]{64}$/.test(integrity.hash), `Invalid ASAR integrity metadata: ${name}`);
      const actual = digest(fd, unpacked ? 0 : archive.dataStart + f.offset, size, integrity?.blockSize);
      if (size !== f.entry.size || (integrity && (actual.hash !== integrity.hash ||
        integrity.blocks.length !== actual.blocks.length || actual.blocks.some((v, i) => v !== integrity.blocks[i])))) {
        const certificate = unpacked && allowSignedSidecars ? inspectWinCertificate(fd, size) : null;
        requireValid(certificate, `ASAR ${unpacked ? 'unpacked ' : ''}integrity mismatch: ${name}`);
        signedSidecars.push({ name, recordedSize: f.entry.size, actualSize: size, sha256: actual.hash, certificate });
      }
      files.set(name, { size, sha256: actual.hash });
    } finally { if (unpacked) closeSync(fd); }
  }
  return { counts, files, signedSidecars };
}

export function writeAsar(archive, out, replacement) {
  let header = archive.raw;
  let spliceAt = archive.size;
  let oldSize = 0;
  let bytes = Buffer.alloc(0);
  if (replacement) {
    const file = archive.entries.get(replacement.path);
    requireValid(file?.kind === 'packed' && file.entry.size > 0 && Buffer.isBuffer(replacement.bytes), `Invalid ASAR replacement: ${replacement.path}`);
    requireValid(![...archive.entries.values()].some((other) => other !== file && other.kind === 'packed' && other.entry.size > 0 && other.offset === file.offset), 'Cannot replace an aliased ASAR payload');
    oldSize = file.entry.size;
    spliceAt = archive.dataStart + file.offset;
    bytes = replacement.bytes;
    const delta = bytes.length - oldSize;
    const tree = structuredClone(archive.tree);
    const lookup = (path) => path.split('/').reduce((entry, name) => entry.files[name], tree);
    for (const [path, other] of archive.entries) {
      if (other.kind === 'packed' && other.offset >= file.offset + oldSize && delta !== 0) lookup(path).offset = String(other.offset + delta);
    }
    const target = lookup(replacement.path);
    target.size = bytes.length;
    if (target.integrity) {
      const blockSize = target.integrity.blockSize;
      requireValid(target.integrity.algorithm === 'SHA256' && integer(blockSize) && blockSize > 0, 'Invalid target ASAR integrity metadata');
      const blocks = bytes.length === 0 ? [sha256(bytes)] : [];
      for (let i = 0; i < bytes.length; i += blockSize) blocks.push(sha256(bytes.subarray(i, i + blockSize)));
      Object.assign(target.integrity, { hash: sha256(bytes), blocks });
    }
    header = encodeHeader(tree);
  }
  const fd = openSync(out, 'wx', fstatSync(archive.fd).mode & 0o777);
  try {
    writeAll(fd, header);
    eachChunk(archive.fd, archive.dataStart, spliceAt - archive.dataStart, (part) => writeAll(fd, part));
    writeAll(fd, bytes);
    const tail = spliceAt + oldSize;
    eachChunk(archive.fd, tail, archive.size - tail, (part) => writeAll(fd, part));
    fsyncSync(fd);
  } catch (error) {
    closeSync(fd);
    unlinkSync(out);
    throw error;
  }
  closeSync(fd);
}
