import { unzipSync } from 'fflate';
import { SaxesParser, type SaxesTagPlain } from 'saxes';
import { InvalidInput } from './input.ts';

const officePart = /^(?:word\/document\.xml|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[\w.-]+\.xml)|ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml))$/;
const decoder = new TextDecoder('utf-8', { fatal: true });
type Archive = Record<string, Uint8Array>;
const localName = (name: string) => name.split(':').pop() || '';

function scan(bytes: Uint8Array, events: {
  open?: (tag: SaxesTagPlain) => void;
  text?: (value: string) => void;
  close?: (name: string) => void;
}) {
  const parser = new SaxesParser({ xmlns: false });
  parser.on('doctype', () => { throw new Error('DTD'); });
  parser.on('opentag', tag => events.open?.(tag));
  parser.on('text', value => events.text?.(value));
  parser.on('cdata', value => events.text?.(value));
  parser.on('closetag', tag => events.close?.(localName(tag.name)));
  parser.write(decoder.decode(bytes)).close();
}

function parts(bytes: Uint8Array) {
  const zip = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65_557) &&
    (zip.getUint32(end, true) !== 0x06054b50 || end + 22 + zip.getUint16(end + 20, true) !== bytes.length)) end--;
  if (end < Math.max(0, bytes.length - 65_557) || zip.getUint32(end + 4, true) !== 0) throw new Error('ZIP');
  const entries = zip.getUint16(end + 10, true);
  const size = zip.getUint32(end + 12, true);
  let offset = zip.getUint32(end + 16, true);
  if (!entries || entries > 1000 || zip.getUint16(end + 8, true) !== entries ||
    offset + size !== end || (end >= 20 && zip.getUint32(end - 20, true) === 0x07064b50)) throw new Error('ZIP');
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > end || zip.getUint32(offset, true) !== 0x02014b50) throw new Error('ZIP');
    const compressed = zip.getUint32(offset + 20, true);
    const original = zip.getUint32(offset + 24, true);
    const local = zip.getUint32(offset + 42, true);
    if (original === 0xffffffff || local + 30 > end || local + 30 + compressed > end ||
      zip.getUint32(local, true) !== 0x04034b50 ||
      local + 30 + zip.getUint16(local + 26, true) + zip.getUint16(local + 28, true) + compressed > end) throw new Error('ZIP');
    offset += 46 + zip.getUint16(offset + 28, true) + zip.getUint16(offset + 30, true) + zip.getUint16(offset + 32, true);
  }
  if (offset !== end) throw new Error('ZIP');
  let expanded = 0;
  return unzipSync(bytes, { filter: entry => {
    if (!officePart.test(entry.name)) return false;
    expanded += entry.originalSize;
    if (expanded > 8 * 1024 * 1024 || (entry.compression === 0 && entry.size !== entry.originalSize)) throw new Error('ZIP');
    return true;
  } });
}

function paragraphs(bytes: Uint8Array, limit: number) {
  let text = '';
  let reading = false;
  scan(bytes, {
    open: tag => {
      const name = localName(tag.name);
      if (name === 't') reading = true;
      if (name === 'tab' && text.length < limit) text += '\t';
      if (name === 'br' && text.length < limit) text += '\n';
    },
    text: value => { if (reading && text.length < limit) text += value.slice(0, limit - text.length); },
    close: name => {
      if (name === 't') reading = false;
      if (name === 'p' && text.length < limit) text += '\n';
    },
  });
  return text.trim();
}

function relatedParts(manifest: Uint8Array, directory: string, allowed: RegExp) {
  const paths = new Map<string, string>();
  scan(manifest, { open: ({ name, attributes }) => {
    const target = attributes.Target || '';
    const path = target.startsWith('/') ? target.slice(1) : `${directory}/${target}`;
    if (localName(name) === 'Relationship' && attributes.TargetMode !== 'External' && allowed.test(path)) paths.set(attributes.Id, path);
  } });
  return paths;
}

function spreadsheet(archive: Archive, limit: number) {
  const workbook = archive['xl/workbook.xml'];
  const relations = archive['xl/_rels/workbook.xml.rels'];
  if (!workbook || !relations) throw new Error('XLSX');
  const paths = relatedParts(relations, 'xl', /^xl\/worksheets\/[\w.-]+\.xml$/);
  const sheets: { name: string; path: string }[] = [];
  scan(workbook, { open: ({ name, attributes }) => {
    if (localName(name) !== 'sheet') return;
    const id = Object.entries(attributes).find(([key]) => localName(key) === 'id')?.[1];
    const path = id ? paths.get(id) : undefined;
    if (path && archive[path]) sheets.push({ name: attributes.name || 'Hoja', path });
  } });
  let partial = false;
  const shared: string[] = [];
  if (archive['xl/sharedStrings.xml']) {
    let value = '', reading = false;
    scan(archive['xl/sharedStrings.xml'], {
      open: tag => { if (localName(tag.name) === 't') reading = true; },
      text: text => {
        if (!reading) return;
        if (value.length + text.length > 1500) partial = true;
        value += text.slice(0, 1500 - value.length);
      },
      close: name => {
        if (name === 't') reading = false;
        if (name === 'si') { shared.push(value); value = ''; }
      },
    });
  }
  let text = '';
  for (const sheet of sheets) {
    if (text.length >= limit) { partial = true; break; }
    let rows = 0;
    let cells: string[] = [];
    let cell: { ref: string; type: string; value: string; formula: boolean } | undefined;
    let field = '';
    text += `Hoja «${sheet.name.slice(0, 120)}»\n`;
    scan(archive[sheet.path], {
      open: ({ name: qualified, attributes }) => {
        const name = localName(qualified);
        if (name === 'row') rows++;
        if (name === 'c') cell = { ref: attributes.r || '', type: attributes.t || '', value: '', formula: false };
        if (name === 'f' && cell) cell.formula = true;
        if (name === 'v' || name === 't') field = name;
      },
      text: value => {
        if (!cell || !field) return;
        if (cell.value.length + value.length > 1500) partial = true;
        cell.value += value.slice(0, 1500 - cell.value.length);
      },
      close: name => {
        if (name === field) field = '';
        if (name === 'c' && cell) {
          let value = cell.value;
          if (cell.type === 's') value = /^\d+$/.test(value) ? shared[Number(value)] || '' : '';
          if (cell.type === 'b' && value) value = value === '1' ? 'VERDADERO' : 'FALSO';
          if (value || cell.formula) {
            if (cells.length < 40 && rows <= 120) cells.push(`${cell.ref}: ${value || '[sin valor guardado]'}`);
            else partial = true;
          }
          cell = undefined;
        }
        if (name === 'row' && cells.length) {
          if (text.length < limit) text += `${cells.join(' | ')}\n`;
          else partial = true;
          cells = [];
        }
      },
    });
  }
  if (!sheets.length || !/\n[^\n]+: /.test(text)) return { text: '', partial };
  return { text, partial };
}

export function officeText(bytes: Uint8Array, format: string, limit: number) {
  try {
    const archive = parts(bytes);
    if (format === 'xlsx') return spreadsheet(archive, limit);
    if (format === 'docx') {
      const document = archive['word/document.xml'];
      if (!document) throw new Error('DOCX');
      return { text: paragraphs(document, limit + 1), partial: false };
    }
    const presentation = archive['ppt/presentation.xml'];
    const relations = archive['ppt/_rels/presentation.xml.rels'];
    if (!presentation || !relations) throw new Error('PPTX');
    const paths = relatedParts(relations, 'ppt', /^ppt\/slides\/slide\d+\.xml$/);
    const slides: string[] = [];
    scan(presentation, { open: ({ name, attributes }) => {
      if (localName(name) !== 'sldId') return;
      const id = Object.entries(attributes).find(([key]) => key.includes(':') && localName(key) === 'id')?.[1];
      const path = id ? paths.get(id) : undefined;
      if (path && archive[path]) slides.push(path);
    } });
    if (!slides.length) throw new Error('PPTX');
    const chapters = [];
    let size = 0;
    for (const [index, path] of slides.entries()) {
      if (index === 12 || size >= limit) break;
      const slide = paragraphs(archive[path], limit + 1);
      chapters.push(slide ? `Diapositiva ${index + 1}\n${slide}` : '');
      size += chapters.at(-1)?.length || 0;
    }
    return { text: chapters.filter(Boolean).join('\n\n'), partial: chapters.length < slides.length };
  } catch {
    throw new InvalidInput(`No se pudo leer el archivo ${format.toUpperCase()}. Comprueba que abre y que no tiene contraseña.`);
  }
}
