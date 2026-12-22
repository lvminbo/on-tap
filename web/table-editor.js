(() => {
  const { escapeHTML: esc, parseDelimited, tableCopyColumn } = globalThis.quickInfoModels;
  const pageSize = 60;

  globalThis.createQuickInfoTableEditor = (section, t, setError, markEdited) => {
    const find = (selector) => section.querySelector(selector);
    const grid = find('[data-sheet]');
    const scroll = find('[data-sheet-scroll]');
    const copyColumn = find('select');
    const paging = find('[data-sheet-pagination]');
    const previous = find('[data-previous-page]');
    const next = find('[data-next-page]');
    const insertMenu = find('[data-insert-menu]');
    const insertRowButton = find('[data-insert-row]');
    const insertColumnButton = find('[data-insert-column]');
    const undoButton = find('[data-undo-table]');
    const undoStack = [];
    let sheet;
    let page = 0;
    let activeCell = null;
    let keyboardUndoArmed = false;

    function updateActions() {
      insertRowButton.disabled = activeCell === null || activeCell.row < 0;
      insertColumnButton.disabled = activeCell === null;
      undoButton.disabled = !undoStack.length;
    }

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
      activeCell = null;
      keyboardUndoArmed = false;
      undoStack.length = 0;
      insertMenu.open = false;
      updateActions();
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

    function repaint(row, column) {
      const nextPage = row < 0 ? page : Math.floor(row / pageSize);
      if (nextPage === page) render();
      else showPage(nextPage);
      focus(Math.min(row, sheet.rows.length - 1), Math.min(column, sheet.headers.length - 1));
      setError();
    }

    function remember(restore, row, column) {
      markEdited();
      undoStack.push({ restore, row, column });
      if (undoStack.length > 50) undoStack.shift();
      keyboardUndoArmed = true;
      updateActions();
    }

    function undo() {
      const action = undoStack.pop();
      if (!action) return;
      action.restore();
      markEdited();
      keyboardUndoArmed = Boolean(undoStack.length);
      repaint(action.row, action.column);
      updateActions();
    }

    function insertRow(row, column) {
      sheet.rows.splice(row, 0, Array(sheet.headers.length).fill(''));
      remember(() => sheet.rows.splice(row, 1), row, column);
      repaint(row, column);
    }

    function removeColumnAt(column) {
      const [header] = sheet.headers.splice(column, 1);
      const values = sheet.rows.map((row) => row.splice(column, 1)[0]);
      if (sheet.copyColumn === column) sheet.copyColumn = undefined;
      else if (sheet.copyColumn > column) sheet.copyColumn--;
      return { header, values };
    }

    function insertColumnAt(column, header = '', values = []) {
      sheet.headers.splice(column, 0, header);
      sheet.rows.forEach((row, index) => row.splice(column, 0, values[index] ?? ''));
      if (sheet.copyColumn >= column) sheet.copyColumn++;
    }

    function insertColumn(column, row) {
      insertColumnAt(column);
      remember(() => removeColumnAt(column), row, column);
      repaint(row, column);
    }

    find('[data-add-row]').addEventListener('click', () => insertRow(sheet.rows.length, 0));
    find('[data-add-column]').addEventListener('click', () => insertColumn(sheet.headers.length, -1));
    insertRowButton.addEventListener('click', () => {
      insertMenu.open = false;
      insertRow(activeCell.row + 1, activeCell.column);
    });
    insertColumnButton.addEventListener('click', () => {
      insertMenu.open = false;
      insertColumn(activeCell.column + 1, activeCell.row);
    });
    undoButton.addEventListener('click', undo);
    section.addEventListener('keydown', (event) => {
      if (event.isComposing || !event.metaKey || event.shiftKey || event.altKey || event.ctrlKey ||
          event.key.toLowerCase() !== 'z' || !keyboardUndoArmed || !undoStack.length) return;
      event.preventDefault();
      undo();
    });

    function changePage(index, button, fallback) {
      if (activeCell?.row >= 0) activeCell = null;
      showPage(index);
      updateActions();
      (button.disabled ? fallback : button).focus();
    }
    previous.addEventListener('click', () => changePage(page - 1, previous, next));
    next.addEventListener('click', () => changePage(page + 1, next, previous));
    copyColumn.addEventListener('change', () => { sheet.copyColumn = Number(copyColumn.value); });

    grid.addEventListener('focusin', ({ target }) => {
      if (target.dataset.sheetRow === undefined) return;
      activeCell = { row: Number(target.dataset.sheetRow), column: Number(target.dataset.sheetColumn) };
      updateActions();
    });
    grid.addEventListener('input', ({ target }) => {
      if (target.dataset.sheetRow === undefined) return;
      keyboardUndoArmed = false;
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
        const [values] = sheet.rows.splice(row, 1);
        remember(() => {
          sheet.rows.splice(row, 0, sheet.headers.map((_, index) => values[index] ?? ''));
        }, row, 0);
        repaint(Math.min(row, sheet.rows.length - 1), 0);
      } else {
        const column = Number(remove.dataset.removeColumn);
        const removedCopyColumn = sheet.copyColumn === column;
        const { header, values } = removeColumnAt(column);
        remember(() => {
          insertColumnAt(column, header, values);
          if (removedCopyColumn && sheet.copyColumn === undefined) sheet.copyColumn = column;
        }, -1, column);
        repaint(-1, column);
      }
    });

    grid.addEventListener('keydown', (event) => {
      const { target, key, shiftKey, altKey, ctrlKey, metaKey } = event;
      if (event.isComposing || event.keyCode === 229 || target.dataset.sheetRow === undefined ||
          altKey || ctrlKey || metaKey) return;
      const row = Number(target.dataset.sheetRow);
      const column = Number(target.dataset.sheetColumn);
      if (key === 'Enter' && (!shiftKey || row === -1)) {
        event.preventDefault();
        if (!focus(row + 1, column)) insertRow(sheet.rows.length, column);
      } else if (key === 'Tab') {
        const width = sheet.headers.length;
        const index = (row + 1) * width + column + (shiftKey ? -1 : 1);
        if (index >= 0 && focus(Math.floor(index / width) - 1, index % width)) event.preventDefault();
      }
    });

    function pasteCells(target, text, fromButton = false) {
      if (target.dataset.sheetRow === undefined || !text) return false;
      const tabular = text.includes('\t');
      if (!tabular && !(fromButton && /[\r\n]/.test(text))) return false;
      const records = parseDelimited(text, tabular ? '\t' : ',');
      const width = records.reduce((max, cells) => Math.max(max, cells.length), 0);
      if (width < 2 && records.length < 2) return false;
      if (!tabular && (records.length < 2 || records.some(row => row.length !== width))) return false;
      const firstRow = Number(target.dataset.sheetRow);
      const firstColumn = Number(target.dataset.sheetColumn);
      // A one-column paste into a fresh sheet should not leave a required blank header.
      if (firstRow === -1 && firstColumn === 0 && width === 1 && sheet.headers.length === 2 &&
          sheet.rows.length === 1 && !sheet.headers.some(Boolean) && !sheet.rows[0].some(Boolean)) {
        const previous = sheet;
        remember(() => { sheet = previous; }, firstRow, firstColumn);
        sheet = { headers: records[0], rows: records.slice(1), copyColumn: 0 };
        repaint(firstRow, firstColumn);
        return true;
      }
      const previousWidth = sheet.headers.length;
      const previousHeight = sheet.rows.length;
      const previousCells = records.map((cells, index) => {
        const row = firstRow + index;
        const source = row === -1 ? sheet.headers : sheet.rows[row];
        return source?.slice(firstColumn, firstColumn + cells.length);
      });
      remember(() => {
        sheet.rows.length = previousHeight;
        sheet.headers.length = previousWidth;
        for (const row of sheet.rows) row.length = previousWidth;
        previousCells.forEach((cells, index) => {
          const row = firstRow + index;
          const destination = row === -1 ? sheet.headers : sheet.rows[row];
          cells?.forEach((value, offset) => { destination[firstColumn + offset] = value; });
        });
        if (sheet.copyColumn >= previousWidth) sheet.copyColumn = undefined;
      }, firstRow, firstColumn);
      expand(firstRow + records.length, firstColumn + width);
      records.forEach((cells, index) => {
        const row = firstRow + index;
        const destination = row === -1 ? sheet.headers : sheet.rows[row];
        cells.forEach((value, subcolumn) => { destination[firstColumn + subcolumn] = value; });
      });
      repaint(firstRow, firstColumn);
      return true;
    }

    grid.addEventListener('paste', (event) => {
      try {
        if (pasteCells(event.target, event.clipboardData?.getData('text/plain'))) event.preventDefault();
      } catch {
        event.preventDefault();
        setError(t('invalidTable'));
      }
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

    return { load, focus, value, pasteCells };
  };
})();
