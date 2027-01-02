import { statementText } from './statementText.ts';
import { unzipSync, unzlibSync, strFromU8 } from 'fflate';
import { DOMParser } from '@xmldom/xmldom';
const limit = 2_000_000;
function sheet(bytes: Uint8Array) {
  let budget = limit;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/^xl\/(sharedStrings|worksheets\/sheet1)\.xml$/.test(f.name))
        return false;
      if ((budget -= f.originalSize) < 0 || !f.originalSize) throw Error();
      return true;
    },
  });
  function xml(path: string, tag: string) {
    const s = strFromU8(files['xl/' + path + '.xml']);
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error();
    return Array.from(
      new DOMParser()
        .parseFromString(s, 'application/xml')
        .getElementsByTagName(tag),
    );
  }
  const strings = files['xl/sharedStrings.xml']
    ? xml('sharedStrings', 'si').map((x) => x.textContent ?? '')
    : [];
  return xml('worksheets/sheet1', 'row').map((row) => {
    const cells: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const p = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      if (!p || p.length > 2) throw Error();
      const col =
        [...p].reduce((v, ch) => 26 * v + ch.charCodeAt(0) - 64, 0) - 1;
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      cells[col] =
        t === 's'
          ? strings[Number(v)]
          : t === 'inlineStr'
            ? (c.textContent ?? '')
            : v;
    }
    return Array.from(cells, (s) => s?.trim() ?? '');
  });
}
// Deliberately narrow PDF subset. Never evaluate embedded actions or send documents off-device.
function pdf(bytes: Uint8Array, statement = false) {
  const raw = strFromU8(bytes, true);
  if (raw.includes('/Encrypt')) throw Error();
  const lines: string[] = [];
  const streams = new Map<string, string>();
  let remaining = limit;
  const marker = /\bstream\r?\n/g;
  while (marker.exec(raw)) {
    const start = marker.lastIndex,
      end = raw.indexOf('endstream', start);
    if (end < 0) throw Error();
    const dict = raw.slice(
      Math.max(raw.lastIndexOf('endobj', start) + 1, start - 1024, 0),
      start,
    );
    marker.lastIndex = end + 9;
    if (/\/Subtype\s*\/Image\b/.test(dict)) continue;
    const data = bytes.subarray(
      start,
      end - (raw[end - 2] === '\r' ? 2 : raw[end - 1] === '\n' ? 1 : 0),
    );
    const content = dict.includes('/FlateDecode')
      ? strFromU8(
          unzlibSync(data, { out: new Uint8Array(remaining + 1) }),
          true,
        )
      : strFromU8(data, true);
    remaining -= content.length;
    if (remaining < 0) throw Error();
    if (statement) {
      if (streams.size >= 512) throw Error();
      const id = dict.match(/(\d+)\s+\d+\s+obj\b/)?.[1] ?? 's' + start;
      streams.set(id, content);
      continue;
    }
    let line = '';
    for (const m of content.matchAll(
      /\(((?:\\[\s\S]|[^()\\])*)\)|\b(?:ET|Td|TD|Tm)\b|T\*/g,
    )) {
      if (m[1] !== undefined)
        line += m[1]
          .replace(/\\([()\\])/g, '$1')
          .replace(/\\([0-7]{3})/g, (_, v) =>
            String.fromCharCode(parseInt(v, 8)),
          );
      else {
        if (line.trim()) lines.push(line.trim());
        line = '';
      }
    }
  }
  if (statement) return statementText(raw, streams);
  return lines.map((line) => {
    const m = line.match(
      /^(\d{1,4}[-/]\d\d?[-/]\d{1,4})\s+(.+?)\s+([+-]?\d[.\d]*[,.]\d\d)(?:\s*€| EUR)?$/,
    );
    if (!m || /\d[.,]\d\d$/.test(m[2])) return [line];
    return m.slice(1);
  });
}
function csv(text: string) {
  const lines = text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const delim = lines.slice(0, 12).some((l) => l.includes(';'))
    ? ';'
    : lines.some((l) => l.includes('\t'))
      ? '\t'
      : ',';
  return lines.map((line) => {
    const cells = [];
    let quote = false,
      value = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quote && line[i + 1] === '"') {
          value += '"';
          i++;
        } else quote = !quote;
      } else if (c === delim && !quote) {
        cells.push(value.trim());
        value = '';
      } else value += c;
    }
    if (quote) throw Error();
    return [...cells, value.trim()];
  });
}
export function readTable(input: Uint8Array | string, statement = false) {
  if (!input.length || input.length > limit) throw Error();
  if (typeof input !== 'string') {
    if (input[0] === 80 && input[1] === 75)
      return { source: 'XLSX', table: sheet(input) } as const;
    if (strFromU8(input.slice(0, 5), true) === '%PDF-')
      return { source: 'PDF', table: pdf(input, statement) } as const;
    const s = strFromU8(input);
    input = s.includes('\uFFFD') ? strFromU8(input, true) : s;
  }
  return { source: 'CSV', table: csv(input) } as const;
}
