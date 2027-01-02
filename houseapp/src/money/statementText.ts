// Decode text operators only. No actions, remote resources, images or fonts are executed.
function unicodeMap(stream: string) {
  const map = new Map<string, string>();
  const add = (code: string, cp: number) => {
    if (map.size >= 8192 || cp > 65535) throw Error();
    map.set(code.toUpperCase(), String.fromCharCode(cp));
  };
  for (const block of stream.matchAll(
    /beginbf(char|range)\b([\s\S]*?)endbf\1/g,
  )) {
    if (block[1] === 'char') {
      for (const m of block[2].matchAll(/<([a-f\d]{2,4})>\s*<([a-f\d]{4})>/gi))
        add(m[1], parseInt(m[2], 16));
    } else {
      for (const m of block[2].matchAll(
        /<([a-f\d]{2,4})>\s*<([a-f\d]{2,4})>\s*(?:<([a-f\d]{4})>|\[([^\]]*)\])/gi,
      )) {
        const start = parseInt(m[1], 16),
          end = parseInt(m[2], 16);
        if (end - start > 2048) throw Error();
        const list = m[4]?.match(/[a-f\d]{4}/gi);
        for (let j = start; j <= end; j++) {
          const cp = m[3]
            ? parseInt(m[3], 16) + j - start
            : parseInt(list?.[j - start] ?? '', 16);
          if (Number.isFinite(cp))
            add(j.toString(16).padStart(m[1].length, '0'), cp);
        }
      }
    }
  }
  return map;
}
export function statementText(raw: string, streams: Map<string, string>) {
  const maps = new Map<string, Map<string, string>>();
  for (const [id, s] of streams)
    if (s.includes('begincmap')) maps.set(id, unicodeMap(s));
  const fonts = new Map<string, Map<string, string>>();
  const objects = new Map<string, string>();
  for (const m of raw.matchAll(/(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g))
    objects.set(m[1], m[2].slice(0, 6000));
  for (const m of raw.matchAll(/\/([\w.-]{1,48})\s+(\d+)\s+\d+\s+R\b/g)) {
    const cmap = objects.get(m[2])?.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/)?.[1];
    if (cmap && maps.has(cmap)) fonts.set(m[1], maps.get(cmap)!);
  }
  const lines: string[][] = [];
  for (const content of streams.values()) {
    if (!/\bBT\b/.test(content) || !/\bT[Jj]\b/.test(content)) continue;
    let font = '',
      line = '',
      active = false;
    function flush() {
      if (line.trim()) lines.push([line.trim()]);
      line = '';
    }
    for (const m of content.matchAll(
      /\/([\w.-]+)\s+[\d.]+\s+Tf|\(((?:\\[\s\S]|[^()\\])*)\)|<([a-f\d\s]{2,8192})>|\b(?:BT|ET|Td|TD|Tm)\b|T\*/gi,
    )) {
      if (m[1]) {
        font = m[1];
        continue;
      }
      if (m[2] === undefined && !m[3]) {
        flush();
        if (m[0] === 'BT') active = true;
        if (m[0] === 'ET') active = false;
        continue;
      }
      if (!active) continue;
      const literal = m[2]
        ?.replace(/\\([()\\])/g, '$1')
        .replace(/\\([0-7]{1,3})/g, (_, n) =>
          String.fromCharCode(parseInt(n, 8)),
        );
      const map =
        fonts.get(font) ??
        (!fonts.size && maps.size === 1 ? [...maps.values()][0] : undefined);
      if (!map && literal !== undefined) {
        line += literal.replace(/\x80/g, '€');
        continue;
      }
      const hex =
        m[3]?.replace(/\s/g, '').toUpperCase() ??
        Array.from(literal, (ch) =>
          ch.charCodeAt(0).toString(16).padStart(2, '0'),
        )
          .join('')
          .toUpperCase();
      const size =
        map?.keys().next().value?.length ?? (hex.startsWith('FEFF') ? 4 : 2);
      for (let i = 0; i < hex.length; i += size) {
        const code = hex.slice(i, i + size);
        line += map
          ? (map.get(code) ?? '�')
          : String.fromCharCode(parseInt(code, 16));
      }
    }
    flush();
  }
  return lines;
}
