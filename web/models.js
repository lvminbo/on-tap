(() => {
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (symbol) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[symbol]);
  const normalized = (value) => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

  function delimiterOf(text) {
    let quoted = false;
    for (const character of text) {
      if (character === '"') quoted = !quoted;
      else if (!quoted && character === '\t') return '\t';
      else if (!quoted && /[\r\n]/.test(character)) break;
    }
    return ',';
  }

  function parseDelimited(source, separator) {
    const text = source.replace(/^\uFEFF/, '');
    const delimiter = separator ?? delimiterOf(text);
    let cell = '';
    let row = [];
    let quoted = false;
    let closed = false;
    const records = [];
    const finishCell = () => {
      row.push(cell);
      cell = '';
      closed = false;
    };
    const finishRow = () => {
      finishCell();
      records.push(row);
      row = [];
    };

    for (let i = 0; i < text.length; i++) {
      const character = text[i];
      if (quoted) {
        if (character !== '"') cell += character;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else { quoted = false; closed = true; }
        continue;
      }
      if (character === delimiter) finishCell();
      else if (character === '\n' || character === '\r') {
        if (character === '\r' && text[i + 1] === '\n') i++;
        finishRow();
      } else if (character === '"' && !cell && !closed) quoted = true;
      else if (closed && !/\s/.test(character)) throw new Error('invalidTable');
      else if (!closed) cell += character;
    }
    if (quoted) throw new Error('invalidTable');
    finishRow();
    if (/[\r\n]$/.test(text)) records.pop();
    return records;
  }

  function tableCopyColumn(headers, preferredColumn) {
    if (Number.isInteger(preferredColumn) && headers[preferredColumn] !== undefined) return preferredColumn;
    return Math.max(0, headers.findIndex((header) => /^(user[\s_-]*id|id|用户\s*(id|编号))$/i.test(header.trim())));
  }

  function parseTable(source, preferredColumn) {
    const records = parseDelimited(source).filter((record) => record.some((value) => value.trim()));
    const headers = records.shift()?.map((value) => value.trim());
    if (!headers?.length || headers.some((header) => !header) || !records.length ||
        records.some((record) => record.length !== headers.length)) throw new Error('invalidTable');
    return { headers, rows: records, copyColumn: tableCopyColumn(headers, preferredColumn) };
  }

  function tableText(headers, rows) {
    return [headers, ...rows].map((cells) => cells.map((cell) =>
      /[\t\r\n"]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell).join('\t')).join('\n');
  }

  function tablePayload(headers, rows) {
    const cells = (list, tag) => list.map((cell) => '<' + tag + '>' + escapeHTML(cell) + '</' + tag + '>').join('');
    return {
      text: tableText(headers, rows),
      html: '<table><thead><tr>' + cells(headers, 'th') + '</tr></thead><tbody>' +
        rows.map((row) => '<tr>' + cells(row, 'td') + '</tr>').join('') + '</tbody></table>',
    };
  }

  function abbreviation(text, term) {
    const positions = Array(term.length).fill(-Infinity);
    for (let index = 0; index < text.length; index++) {
      for (let part = term.length - 1; part > 0; part--) {
        if (text[index] !== term[part] || index - positions[part - 1] > 5) continue;
        if (part === term.length - 1) return true;
        positions[part] = index;
      }
      if (text[index] === term[0]) positions[0] = index;
    }
    return false;
  }

  function matchedTableColumn(query, item) {
    if (item?.type !== 'row') return null;
    const padded = ' ' + normalized(query) + ' ';
    const matchingFields = (fields) => fields.map(normalized).flatMap((field, index) =>
      field && padded.includes(' ' + field + ' ') ? [index] : []);
    const headerMatches = matchingFields(item.tableEntry.table.headers);
    if (headerMatches.length) {
      return headerMatches.length === 1 && item.values[headerMatches[0]]?.trim() ? headerMatches[0] : null;
    }
    const exactValues = matchingFields(item.values);
    return exactValues.length === 1 ? exactValues[0] : null;
  }

  function librarySearch(entries, toPlainMarkdown, typeLabel) {
    const sorted = [...entries].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
    const docs = sorted.flatMap((item) => item.type === 'table' && item.table
      ? [item, ...item.table.rows.map((values, index) => ({
        id: item.id + ':' + index, type: 'row', tableEntry: item, rowIndex: index,
        title: values[0] || values[item.table.copyColumn] || item.title, values,
      })).filter(({ values }) => values.some((value) => value.trim()))]
      : [item]).map((item) => ({
        item,
        title: normalized(item.title),
        values: item.values?.map(normalized),
        content: normalized([item.body, item.type === 'markdown' ? toPlainMarkdown(item.body) : '',
          typeLabel(item.type), item.tableEntry?.title, ...(item.tableEntry?.table.headers ?? item.table?.headers ?? []),
          ...(item.values ?? [])].filter(Boolean).join(' ')),
      }));
    const fuse = new globalThis.QuickInfoFuse(docs, {
      keys: [{ name: 'title', weight: 2 }, { name: 'content', weight: 1 }],
      includeScore: true, ignoreLocation: true, minMatchCharLength: 2, threshold: .34,
    });
    return (value) => {
      const query = normalized(value);
      if (!query) return sorted;
      const terms = query.split(' ').map((term) => {
        const approx = term.length > 1 && !/^\d+$/.test(term);
        const fuzzy = approx && term.length >= 3
          ? new Map(fuse.search(term).map(({ item, score }) => [item.item.id, score]))
          : new Map();
        return { term, useAbbreviation: approx && term.length <= 8, fuzzy };
      });
      return docs.map(({ item, title, content, values }) => {
        const score = terms.reduce((total, { term, useAbbreviation, fuzzy }) => {
          if (title === term) return total;
          if (title.startsWith(term)) return total + 1;
          if (title.includes(term)) return total + 2;
          if (values?.includes(term)) return total + 2.5;
          if (content.includes(term)) return total + 3;
          if (useAbbreviation && abbreviation(title, term)) return total + 4;
          if (useAbbreviation && abbreviation(content, term)) return total + 5;
          return total + 6 + (fuzzy.get(item.id) ?? Infinity);
        }, 0);
        return { item, score };
      }).filter(({ score }) => Number.isFinite(score))
        .sort((a, b) => a.score - b.score).map(({ item }) => item);
    };
  }

  function isWebURL(value) {
    if (/\s/.test(value)) return false;
    try { return ['http:', 'https:'].includes(new URL(value).protocol); }
    catch { return false; }
  }

  globalThis.quickInfoModels = { escapeHTML, parseDelimited, parseTable, tableCopyColumn, tableText, tablePayload, librarySearch, matchedTableColumn, isWebURL };
})();
