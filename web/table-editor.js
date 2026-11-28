(() => {
  const { escapeHTML: esc, parseDelimited, tableCopyColumn } = globalThis.quickInfoModels;
  const pageSize = 60;

  globalThis.createQuickInfoTableEditor = (section, t, setError) => {
    const find = (selector) => section.querySelector(selector);
    const grid = find('[data-sheet]');
    const scroll = find('[data-sheet-scroll]');
    const copyColumn = find('select');
    const paging = find('[data-sheet-pagination]');
    const previous = find('[data-previous-page]');
    const next = find('[data-next-page]');
    let sheet;
    let page = 0;

    function fieldLabel(index) {
      return t('columnName', index + 1);
    }

    function setCopyColumn() {
      copyColumn.innerHTML = sheet.headers.map((header, index) =>
        '<option value="' + index + '">' + esc(header.trim() || fieldLabel(index)) + '</option>').join('');
      copyColumn.value = String(tableCopyColumn(sheet.headers, sheet.copyColumn));
    }

    function removeButton(axis, index) {
      const label = esc(t(axis === 'row' ? 'removeRow' : 'removeColumn', index + 1));
      return '<button type="button" class="qil-sheet-remove" data-remove-' + axis + '="' + index +
        '" aria-label="' + label + '" title="' + label + '">' + globalThis.quickInfoIcons.x + '</button>';
    }

    function render() {
      const { headers, rows } = sheet;
      page = Math.min(page, Math.floor((rows.length - 1) / pageSize));
      const start = page * pageSize;
      const end = Math.min(start + pageSize, rows.length);
      const header = headers.map((value, column) => {
        const label = esc(fieldLabel(column));
        return '<th scope="col"><div class="qil-sheet-cell"><input type="text" data-sheet-row="-1" data-sheet-column="' +
          column + '" value="' + esc(value) + '" placeholder="' + label + '" aria-label="' + label +
          '" autocomplete="off" spellcheck="false">' + (headers.length > 1 ? removeButton('column', column) : '') + '</div></th>';
      }).join('');
      const body = rows.slice(start, end).map((values, index) => {
        const row = start + index;
        const cells = values.map((value, column) =>
          '<td><textarea rows="1" data-sheet-row="' + row + '" data-sheet-column="' + column +
          '" aria-label="' + esc(t('editCell', row + 1, column + 1)) + '" spellcheck="false">\n' +
          esc(value) + '</textarea></td>').join('');
        return '<tr><th scope="row" class="qil-sheet-gutter"><div><span>' + (row + 1) + '</span>' +
          (rows.length > 1 ? removeButton('row', row) : '') + '</div></th>' + cells + '</tr>';
      }).join('');
      grid.innerHTML = '<thead><tr><th scope="col" class="qil-sheet-gutter"></th>' + header +
        '</tr></thead><tbody>' + body + '</tbody>';
      setCopyColumn();
      paging.hidden = rows.length <= pageSize;
      previous.disabled = start === 0;
      next.disabled = end === rows.length;
      find('[data-sheet-page]').textContent = t('sheetPage', start + 1, end, rows.length);
    }

    function showPage(index) {
      page = index;
      render();
      scroll.scrollTop = 0;
    }

    function focus(row = -1, column = 0) {
      if (row < -1 || row >= sheet.rows.length || column < 0 || column >= sheet.headers.length) return false;
      const targetPage = Math.max(0, Math.floor(row / pageSize));
      if (row >= 0 && page !== targetPage) showPage(targetPage);
      if (row < 0) scroll.scrollTop = 0;
      const input = grid.querySelector('[data-sheet-row="' + row + '"][data-sheet-column="' + column + '"]');
      input.focus();
      return true;
    }

    function load(table) {
      sheet = table
        ? { headers: [...table.headers], rows: table.rows.map((row) => [...row]), copyColumn: table.copyColumn }
        : { headers: ['', ''], rows: [['', '']] };
      showPage(0);
      scroll.scrollLeft = 0;
    }

    function expand(rows, columns) {
      while (sheet.headers.length < columns) {
        sheet.headers.push('');
        for (const row of sheet.rows) row.push('');
      }
      while (sheet.rows.length < rows) sheet.rows.push(Array(sheet.headers.length).fill(''));
    }

    function addRow(column = 0) {
      const row = sheet.rows.length;
      expand(row + 1, sheet.headers.length);
      showPage(Math.floor(row / pageSize));
      focus(row, column);
      setError();
    }

    function addColumn() {
      const column = sheet.headers.length;
      expand(sheet.rows.length, column + 1);
      render();
      focus(-1, column);
      setError();
    }

    find('[data-add-row]').addEventListener('click', () => addRow());
    find('[data-add-column]').addEventListener('click', addColumn);
    function changePage(index, button, fallback) {
      showPage(index);
      (button.disabled ? fallback : button).focus();
    }
    previous.addEventListener('click', () => changePage(page - 1, previous, next));
    next.addEventListener('click', () => changePage(page + 1, next, previous));
    copyColumn.addEventListener('change', () => { sheet.copyColumn = Number(copyColumn.value); });

    grid.addEventListener('input', ({ target }) => {
      if (target.dataset.sheetRow === undefined) return;
      const row = Number(target.dataset.sheetRow);
      const column = Number(target.dataset.sheetColumn);
      if (row === -1) {
        sheet.headers[column] = target.value;
        setCopyColumn();
      } else {
        sheet.rows[row][column] = target.value;
      }
      setError();
    });

    grid.addEventListener('click', ({ target }) => {
      const remove = target.closest('[data-remove-row], [data-remove-column]');
      if (!remove) return;
      if (remove.dataset.removeRow !== undefined) {
        const row = Number(remove.dataset.removeRow);
        sheet.rows.splice(row, 1);
        render();
        focus(Math.min(row, sheet.rows.length - 1));
      } else {
        const column = Number(remove.dataset.removeColumn);
        sheet.headers.splice(column, 1);
        for (const row of sheet.rows) row.splice(column, 1);
        if (sheet.copyColumn === column) sheet.copyColumn = undefined;
        else if (sheet.copyColumn > column) sheet.copyColumn--;
        render();
        focus(-1, Math.min(column, sheet.headers.length - 1));
      }
      setError();
    });

    grid.addEventListener('keydown', (event) => {
      const { target, key, shiftKey, altKey, ctrlKey, metaKey } = event;
      if (event.isComposing || event.keyCode === 229 || target.dataset.sheetRow === undefined ||
          altKey || ctrlKey || metaKey) return;
      const row = Number(target.dataset.sheetRow);
      const column = Number(target.dataset.sheetColumn);
      if (key === 'Enter' && (!shiftKey || row === -1)) {
        event.preventDefault();
        if (!focus(row + 1, column)) addRow(column);
      } else if (key === 'Tab') {
        const width = sheet.headers.length;
        const index = (row + 1) * width + column + (shiftKey ? -1 : 1);
        if (index >= 0 && focus(Math.floor(index / width) - 1, index % width)) event.preventDefault();
      }
    });

    grid.addEventListener('paste', (event) => {
      const { target } = event;
      const text = event.clipboardData?.getData('text/plain');
      if (target.dataset.sheetRow === undefined || !text?.includes('\t')) return;
      let records;
      try { records = parseDelimited(text, '\t'); } catch {
        event.preventDefault();
        setError(t('invalidTable'));
        return;
      }
      const width = records.reduce((max, cells) => Math.max(max, cells.length), 0);
      if (width < 2 && records.length < 2) return;
      event.preventDefault();
      const firstRow = Number(target.dataset.sheetRow);
      const firstColumn = Number(target.dataset.sheetColumn);
      expand(firstRow + records.length, firstColumn + width);
      records.forEach((cells, index) => {
        const row = firstRow + index;
        const destination = row === -1 ? sheet.headers : sheet.rows[row];
        cells.forEach((value, subcolumn) => { destination[firstColumn + subcolumn] = value; });
      });
      render();
      focus(firstRow, firstColumn);
      setError();
    });

    function value() {
      const headers = sheet.headers.map((header) => header.trim());
      const missing = headers.indexOf('');
      if (missing !== -1) {
        focus(-1, missing);
        throw new Error('tableHeaderRequired');
      }
      return { headers, rows: sheet.rows, copyColumn: tableCopyColumn(headers, sheet.copyColumn) };
    }

    return { load, focus, value };
  };
})();
