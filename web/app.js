(() => {
  const root = document.getElementById('quick-info-library');
  const find = (selector) => root.querySelector(selector);
  const search = find('[data-search]');
  const clearSearch = find('[data-clear-search]');
  const list = find('[data-list]');
  const contentPane = find('.qil-content');
  const preview = find('[data-preview]');
  const status = find('[data-status]');
  const copyButton = find('[data-copy]');
  const copyMatchButton = find('[data-copy-match]');
  const fieldCopies = new WeakMap();
  const editor = find('[data-editor]');
  const historyButton = find('[data-action="open-history"]');
  const clipboardButton = find('[data-action="read-clipboard"]');
  const workspace = find('.qil-workspace');
  const form = find('[data-form]');
  const duplicatePrompt = find('[data-duplicate]');
  const fields = form.elements;
  const markdownMount = find('[data-markdown-editor]');
  const imagePreview = find('[data-draft-image]');
  const { escapeHTML: esc, parseTable, tablePayload, librarySearch, matchedTableColumn, isWebURL } = globalThis.quickInfoModels;
  const tableField = find('[data-table-field]');
  const tableEditor = globalThis.createQuickInfoTableEditor(tableField, t, editorError, markEdited);
  const markdown = new globalThis.markdownit({ html: false });
  const typeIcon = { text: 'align-left', link: 'link-2', image: 'image', table: 'table-2', row: 'table-2', markdown: 'file-text' };
  const icons = globalThis.quickInfoIcons;
  let locale = 'en';
  let entries = [];
  let searchEntries = () => [];
  let matches = [];
  let selectedId;
  let draft = null;
  let richEditor = null;
  let richChanged = false;
  let range = null;
  let rowLimit = 80;
  let capture = false;

  function t(key, ...args) {
    const value = globalThis.quickInfoStrings[locale][key] ?? globalThis.quickInfoStrings.en[key] ?? globalThis.quickInfoStrings[locale].invalidRequest;
    return typeof value === 'function' ? value(...args) : value;
  }

  function localize(next) {
    locale = next === 'zh' ? 'zh' : 'en';
    document.documentElement.lang = locale === 'zh' ? 'zh-Hans' : 'en';
    document.title = t('windowTitle');
    for (const [attribute, target] of [
      ['data-i18n', null], ['data-i18n-placeholder', 'placeholder'],
      ['data-i18n-label', 'aria-label'], ['data-i18n-title', 'title'],
    ]) {
      root.querySelectorAll('[' + attribute + ']').forEach((element) => {
        const value = t(element.getAttribute(attribute));
        if (target) element.setAttribute(target, value);
        else element.textContent = value;
      });
    }
  }

  async function native(action, payload = {}) {
    const reply = await window.webkit.messageHandlers.quickInfo.postMessage({ action, ...payload });
    if (!reply.ok) throw new Error(reply.error);
    return reply.value;
  }

  function paintIcons() {
    root.querySelectorAll('[data-icon]:empty').forEach((target) => {
      const icon = icons[target.dataset.icon];
      if (icon) target.innerHTML = icon;
    });
  }

  function icon(name) {
    return '<span data-icon="' + name + '" aria-hidden="true"></span>';
  }

  function statusText(value) {
    status.textContent = value;
    status.hidden = !value;
    find('[data-hints]').hidden = Boolean(value);
  }

  function editorError(value = '') {
    const element = find('[data-error]');
    element.hidden = !value;
    element.textContent = value;
  }

  function report(error) {
    const message = t(error?.message || 'invalidRequest');
    if (draft) editorError(message);
    else statusText(message);
  }

  function plainMarkdown(source) {
    const template = document.createElement('template');
    template.innerHTML = markdown.render(source);
    return template.content.textContent;
  }

  function updateEntries(next) {
    entries = next;
    searchEntries = librarySearch(entries, plainMarkdown, t);
    renderSearch();
  }

  function selected() {
    return matches.find((item) => item.id === selectedId);
  }

  function select(id) {
    if (selectedId !== id) {
      range = null;
      rowLimit = 80;
    }
    selectedId = id;
    statusText('');
    list.querySelectorAll('[data-entry]').forEach((button) =>
      button.setAttribute('aria-current', String(button.dataset.entry === id)));
    renderPreview();
  }

  function renderSearch(reset = false) {
    clearSearch.hidden = !search.value;
    matches = searchEntries(search.value);
    if (reset || !selected()) {
      selectedId = matches[0]?.id;
      range = null;
      rowLimit = 80;
    }
    find('[data-search-status]').textContent = search.value.trim() ? t('resultCount', matches.length) : '';
    const titleCounts = new Map();
    const tableTitleCounts = new Map();
    for (const item of matches) {
      titleCounts.set(item.title, (titleCounts.get(item.title) ?? 0) + 1);
      if (item.type === 'row') {
        const key = item.tableEntry.title + '\0' + item.title;
        tableTitleCounts.set(key, (tableTitleCounts.get(key) ?? 0) + 1);
      }
    }
    list.innerHTML = matches.map((item) => {
      const description = item.type === 'row' ? item.tableEntry.title : t(item.type);
      let source = '';
      if (item.type === 'row' && titleCounts.get(item.title) > 1) {
        const repeatedSource = tableTitleCounts.get(description + '\0' + item.title) > 1;
        source = repeatedSource ? description + ' · ' + t('rowNumber', item.rowIndex + 1) : description;
      }
      return '<button class="qil-list-item" type="button" data-entry="' + esc(item.id) +
        '" aria-current="' + (selectedId === item.id) + '" aria-label="' + esc(item.title + ' · ' + (source || description)) +
        '" title="' + esc(t('doubleClickItem')) + '"><span class="qil-item-icon">' + icon(typeIcon[item.type]) +
        '</span><span class="qil-item-name">' + esc(item.title) + '</span>' +
        (source ? '<span class="qil-row-source" title="' + esc(source) + '">' + esc(source) + '</span>' : '') +
        (item.pinned ? '<span data-pin-mark>' + icon('pin') + '</span>' : '') + '</button>';
    }).join('');
    renderPreview();
  }

  function button(action, label, glyph = '') {
    return '<button class="qil-button qil-secondary" type="button" data-action="' + action + '">' +
      (glyph ? icon(glyph) : '') + esc(label) + '</button>';
  }

  function tableView(item) {
    const table = item.table;
    const hdr = table.headers.map((value, column) => '<th scope="col">' + (range
      ? '<label><input type="checkbox" data-column-check="' + column + '" aria-label="' + esc(t('selectColumn', value)) + '"' +
        (range.columns.has(column) ? ' checked' : '') + '>' + esc(value) + '</label>'
      : esc(value)) + '</th>').join('');
    const rows = table.rows.slice(0, rowLimit).map((row, index) => '<tr>' + (range
      ? '<td class="qil-row-check"><input type="checkbox" aria-label="' + esc(t('selectRow', index + 1)) +
        '" data-row-check="' + index + '"' + (range.rows.has(index) ? ' checked' : '') + '></td>'
      : '') + row.map((value, column) => '<td><button type="button" data-cell="' + index + ':' + column +
        '" class="' + (column === table.copyColumn ? 'qil-cell-code' : '') + '" aria-label="' +
        esc(t('copyColumn', table.headers[column]) + ' ' + value) + '">' + esc(value) + '</button></td>').join('') + '</tr>').join('');
    return '<div class="qil-grid-scroll" style="--qil-table-width:' + (table.headers.length > 4 ? table.headers.length * 79 : 0) +
      'px"><table class="qil-table"><thead><tr>' + (range ? '<th class="qil-row-check" scope="col"></th>' : '') +
      hdr + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (table.rows.length > rowLimit ? button('more-rows', t('tableMore')) : '') +
      (range ? '' : '<p class="qil-subtle">' + esc(t('cellHint')) + '</p>');
  }

  function renderPreview() {
    const item = selected();
    const matchColumn = matchedTableColumn(search.value, item);
    contentPane.classList.toggle('qil-has-results', Boolean(item));
    copyButton.hidden = !item;
    copyMatchButton.hidden = matchColumn === null;
    copyButton.disabled = Boolean(range && (!range.columns.size || !range.rows.size));
    if (!item) {
      preview.innerHTML = '<div class="qil-empty-panel"><span class="qil-empty-icon">' +
        icon(entries.length ? 'search' : 'clipboard-plus') + '</span><h3>' +
        esc(t(entries.length ? 'noResults' : 'emptyTitle')) + '</h3>' +
        (entries.length ? '' : '<p class="qil-subtle">' + esc(t('emptyBody')) + '</p>') + '</div>';
      paintIcons();
      return;
    }
    let label;
    let actions = '';
    let content;
    if (item.type === 'row') {
      const table = item.tableEntry.table;
      label = t('copyColumn', table.headers[table.copyColumn]);
      if (matchColumn !== null) find('[data-copy-match-label]').textContent = t('copyColumn', table.headers[matchColumn]);
      actions = '<span class="qil-subtle">' + esc(item.tableEntry.title) + '</span>' + button('edit', t('editTable'), 'pencil');
      content = '<div class="qil-record">' + item.values.map((value, column) =>
        '<div class="qil-field-value" data-field="' + column + '"><div><small>' + esc(table.headers[column]) +
        '</small>' + (column === table.copyColumn ? '<code>' + esc(value) + '</code>' : '<span>' + esc(value) + '</span>') +
        '</div><button type="button" class="qil-button qil-quiet">' + esc(t('copy')) + '</button></div>').join('') + '</div>';
    } else {
      actions = button('edit', t(editLabel(item.type)), 'pencil');
      if (item.type === 'link') actions += button('open-link', t('openLink'), 'external-link');
      if (item.type === 'table') actions += button('range', t(range ? 'endRange' : 'selectRange'));
      actions += '<details class="qil-menu"><summary class="qil-button qil-icon-button" aria-label="' + esc(t('more')) +
        '">' + icon('ellipsis') + '</summary><div>' +
        button('pin', t(item.pinned ? 'unpin' : 'pin'), 'pin') + button('delete', t('delete')) + '</div></details>';
      label = t({ text: 'copyText', link: 'copyLink', image: 'copyImage', markdown: 'copyMarkdown', table: range ? 'copyRange' : 'copyTable' }[item.type]);
      if (item.type === 'image') content = '<img class="qil-saved-image" src="' + imageURL(item.image) + '" alt="' + esc(item.title) + '">';
      else if (item.type === 'table') content = tableView(item);
      else if (item.type === 'markdown') content = '<div class="qil-prose qil-markdown">' + markdown.render(item.body) + '</div>';
      else if (item.type === 'link') content = '<p class="qil-link-value">' + esc(item.body) + '</p>';
      else content = '<div class="qil-prose"><p data-plain>' + esc(item.body) + '</p></div>';
    }
    find('[data-copy-label]').textContent = label;
    preview.innerHTML = '<div class="qil-preview-top"><h3 data-copy-title title="' + esc(t('doubleClickItem')) + '">' +
      esc(item.title) + '</h3><div class="qil-preview-actions">' +
      actions + '</div></div>' + content;
    paintIcons();
  }

  function imageURL(id) {
    return 'qil-image://library/' + encodeURIComponent(id ?? '');
  }

  async function copyValue(payload, caption, close = false, previousCopy) {
    const changeCount = await native('copy', { ...payload, close, ...(previousCopy === undefined ? {} : { previousCopy }) });
    if (!close) statusText(t('copied', caption));
    return changeCount;
  }

  async function copyItem(item, whole = false) {
    if (!item || (!whole && copyButton.disabled)) return;
    if (item.type === 'row') {
      const table = item.tableEntry.table;
      const payload = whole ? tablePayload(table.headers, [item.values]) : { text: item.values[table.copyColumn] };
      return copyValue(payload, item.title, true);
    }
    if (item.type === 'image') return copyValue({ image: item.image }, item.title, true);
    if (item.type !== 'table') return copyValue({ text: item.body }, item.title, true);
    const { headers, rows } = item.table;
    const selection = whole ? null : range;
    const columns = headers.map((_, index) => index).filter((index) => !selection || selection.columns.has(index));
    const selectedRows = rows.filter((_, index) => !selection || selection.rows.has(index));
    return copyValue(tablePayload(columns.map((index) => headers[index]),
      selectedRows.map((cells) => columns.map((index) => cells[index]))), item.title, true);
  }

  function copyCurrent() { return copyItem(selected()); }

  function copyMatch() {
    const item = selected();
    const column = matchedTableColumn(search.value, item);
    if (column !== null) return copyValue({ text: item.values[column] }, item.tableEntry.table.headers[column], true);
  }

  async function copyField(target, dismiss, remember = false) {
    const item = selected();
    const [row, column] = target.dataset.cell?.split(':').map(Number) ?? [null, Number(target.dataset.field)];
    const table = row === null ? item.tableEntry.table : item.table;
    const value = row === null ? item.values[column] : table.rows[row][column];
    const prior = dismiss ? fieldCopies.get(target) : undefined;
    if (dismiss) fieldCopies.delete(target);
    const copy = copyValue({ text: value }, table.headers[column], dismiss, prior && await prior);
    if (remember) fieldCopies.set(target, copy.catch(() => undefined));
    await copy;
  }

  function sourceText() {
    return richEditor && richChanged ? richEditor.getMarkdown() : fields.body.value;
  }

  function destroyRichEditor() {
    richEditor?.destroy();
    richEditor = null;
  }

  function editLabel(type) {
    return type === 'markdown' ? 'editMarkdown' : type === 'table' ? 'editTable' : 'edit';
  }

  function updateEditor() {
    const type = fields.type.value;
    find('[data-plain-field]').hidden = !['text', 'link'].includes(type);
    find('[data-content-label]').textContent = t(type === 'link' ? 'url' : 'body');
    find('[data-markdown-field]').hidden = type !== 'markdown';
    find('[data-image-field]').hidden = type !== 'image';
    tableField.hidden = type !== 'table';
    if (type === 'markdown' && !richEditor) {
      richChanged = false;
      richEditor = globalThis.createInlineMarkdownEditor({
        element: markdownMount, content: fields.body.value,
        renderMarkdown: (text) => markdown.render(text),
        onUpdate: () => { richChanged = true; markEdited(); },
      });
      richEditor.view.dom.setAttribute('aria-labelledby', 'qil-markdown-label');
    } else if (type !== 'markdown' && richEditor) {
      fields.body.value = sourceText();
      destroyRichEditor();
    }
    imagePreview.hidden = !draft?.image;
    if (draft?.image) imagePreview.src = imageURL(draft.image.id);
    else imagePreview.removeAttribute('src');
    imagePreview.alt = draft?.image?.name ?? '';
    find('[data-image-note]').textContent = draft?.image?.name || t('pasteImage');
  }

  function firstLine(text) {
    const line = text.trimStart().split(/[\r\n]/, 1)[0].trimEnd();
    return Array.from(line.slice(0, 140)).slice(0, 70).join('');
  }

  function suggestTitle(title) {
    if (fields.title.value.trim() && fields.title.value !== draft.suggestedTitle) return;
    fields.title.value = title;
    draft.suggestedTitle = title;
  }

  function markEdited() {
    if (!draft) return;
    draft.revision++;
    clearDuplicate();
    editorError();
  }

  function beginEdit(item = null, selection = '', tableRow = -1) {
    destroyRichEditor();
    draft = {
      entry: item,
      image: item?.image ? { id: item.image, name: item.title } : null,
      suggestedTitle: item ? null : firstLine(selection),
      revision: 0,
      typeChosen: Boolean(item),
    };
    clearDuplicate();
    const type = item?.type ?? (isWebURL(selection.trim()) ? 'link' : 'text');
    fields.type.value = type;
    fields.title.value = item?.title ?? draft.suggestedTitle;
    fields.body.value = item?.body ?? selection;
    tableEditor.load(item?.table);
    find('#qil-editor-title').textContent = t(item ? editLabel(item.type) : 'add');
    workspace.hidden = true;
    editor.hidden = false;
    native('editing', { active: true }).catch(report);
    editorError();
    updateEditor();
    focusContent(tableRow);
  }

  function focusContent(tableRow = -1) {
    if (richEditor) richEditor.view.focus();
    else if (fields.type.value === 'table') tableEditor.focus(tableRow);
    else if (fields.type.value === 'image') fields.title.focus();
    else fields.body.focus();
  }

  function focusPasteTarget() {
    const target = draft.pasteTarget;
    if (target?.isConnected && target.getClientRects().length) target.focus();
    else focusContent();
    return document.activeElement;
  }

  async function discardImage(image) {
    if (image?.temporary) await native('discardImage', { id: image.id });
  }

  async function closeEditor() {
    if (!draft) return;
    const old = draft;
    draft = null;
    destroyRichEditor();
    editor.hidden = true;
    workspace.hidden = false;
    search.focus();
    native('editing', { active: false }).catch(report);
    await discardImage(old.image);
  }

  async function applyImport(imported, destination = draft) {
    if (!imported) return;
    if (!draft || destination !== draft) {
      await discardImage(imported.image && { ...imported.image, temporary: true });
      return;
    }
    clearDuplicate();
    const type = imported.type;
    const content = imported.body ?? '';
    const table = type === 'table' ? parseTable(content) : null;
    const previousImage = draft.image;
    if (imported.image) draft.image = { ...imported.image, temporary: true };
    destroyRichEditor();
    fields.type.value = type;
    suggestTitle(imported.title || firstLine(content));
    if (table) tableEditor.load(table);
    else if (type !== 'image') fields.body.value = content;
    updateEditor();
    editorError();
    focusContent();
    if (imported.image) await discardImage(previousImage);
  }

  function pasteText(target, text) {
    if (target === richEditor?.view.dom) {
      richEditor.view.pasteText(text);
      return;
    }
    const { selectionStart: start, selectionEnd: end } = target;
    if (target.dataset.sheetRow !== undefined) {
      if (tableEditor.pasteCells(target, text, true)) {
        if (!fields.title.value.trim()) suggestTitle(firstLine(text));
        return;
      }
    } else if (target !== fields.title && target !== fields.body) {
      throw new Error('invalidRequest');
    }
    if (target.tagName === 'INPUT') text = text.replace(/[\r\n]+/g, ' ');
    if (target.maxLength >= 0 && target.value.length - (end - start) + text.length > target.maxLength) {
      throw new Error('titleTooLong');
    }
    target.setRangeText(text, start, end, 'end');
    target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
  }

  function acceptsImage() {
    return fields.type.value === 'image' ||
      (fields.type.value === 'text' && !fields.body.value && !draft.entry);
  }

  async function fillFromClipboard(imageOnly = false) {
    if (!draft || form.inert) return;
    const destination = draft;
    const target = focusPasteTarget();
    const revision = draft.revision;
    const imported = await native('paste', { preferText: !imageOnly && fields.type.value !== 'image', imageOnly });
    if (draft !== destination || revision !== draft.revision || target !== document.activeElement || form.inert) {
      if (imported?.image) await discardImage({ ...imported.image, temporary: true });
      return;
    }
    if (!imported) return editorError(t(imageOnly ? 'clipboardChanged' : 'noClipboard'));
    if (imported.image && !acceptsImage()) {
      await discardImage({ ...imported.image, temporary: true });
      return editorError(t('imageTarget'));
    }
    // A blank Markdown editor should parse the full source including headings.
    const blankMarkdown = target === richEditor?.view.dom && richEditor.isEmpty;
    if (!imported.image && !blankMarkdown) return pasteText(target, imported.body);
    await applyImport(blankMarkdown ? { ...imported, type: 'markdown' } : imported, destination);
    if (draft === destination) markEdited();
  }

  async function importFile(options) {
    const destination = draft;
    const imported = await native('pick', options);
    await applyImport(imported, destination);
    if (imported && draft === destination) markEdited();
  }

  function clearDuplicate() {
    if (draft) draft.duplicate = null;
    duplicatePrompt.hidden = true;
  }

  async function openDuplicate() {
    if (!draft?.duplicate || form.inert) return;
    const originalDraft = draft;
    const id = draft.duplicate.id;
    form.inert = true;
    try {
      const items = await native('load');
      if (draft !== originalDraft) return;
      if (!items.some((item) => item.id === id)) {
        clearDuplicate();
        editorError(t('existingMissing'));
        return;
      }
      capture = false;
      search.value = '';
      selectedId = id;
      range = null;
      rowLimit = 80;
      updateEntries(items);
      await closeEditor();
    } finally {
      form.inert = false;
    }
  }

  async function save(allowDuplicate = false) {
    if (!draft || form.inert) return;
    const savingDraft = draft;
    const title = fields.title.value.trim();
    if (!title) return editorError(t('titleRequired'));
    const type = fields.type.value;
    let body = '';
    if (type === 'text') body = fields.body.value;
    if (type === 'link') body = fields.body.value.trim();
    if (type === 'markdown') body = sourceText();
    if (['markdown', 'text', 'link'].includes(type) && !body.trim()) return editorError(t('bodyRequired'));
    if (type === 'link' && !isWebURL(body)) return editorError(t('invalidLink'));
    if (type === 'image' && !draft.image) return editorError(t('imageMissing'));
    const entry = {
      id: draft.entry?.id ?? crypto.randomUUID(),
      type, title, body, tags: draft.entry?.tags ?? '',
      pinned: draft.entry?.pinned ?? false, updatedAt: 0,
    };
    if (type === 'table') entry.table = tableEditor.value();
    if (type === 'image') entry.image = draft.image.id;
    const checkDuplicate = !savingDraft.entry && !(allowDuplicate && savingDraft.duplicate);
    clearDuplicate();
    form.inert = true;
    try {
      const next = await native('save', { entry, checkDuplicate });
      if (next.duplicate) {
        if (draft === savingDraft) {
          draft.duplicate = next.duplicate;
          find('[data-duplicate-message]').textContent = t('alreadySaved', next.duplicate.title);
          duplicatePrompt.hidden = false;
        }
        return;
      }
      if (type === 'image') savingDraft.image = null;
      if (draft !== savingDraft) return updateEntries(next);
      search.value = '';
      selectedId = entry.id.toUpperCase();
      range = null;
      rowLimit = 80;
      updateEntries(next);
      await closeEditor();
      if (capture) await native('close', { saved: true });
      else statusText(t('saved', title));
    } finally {
      form.inert = false;
      if (draft === savingDraft && draft.duplicate) find('[data-action="open-duplicate"]').focus();
    }
  }

  const actions = {
    'clear-search': () => {
      search.value = '';
      updateQuery();
      search.focus();
    },
    new: () => { capture = false; beginEdit(); },
    edit: () => {
      capture = false;
      const item = selected();
      if (item.type === 'row') beginEdit(item.tableEntry, '', item.rowIndex);
      else beginEdit(item);
    },
    cancel: async () => { if (!form.inert) { await closeEditor(); if (capture) await native('close'); } },
    save: () => save(),
    'open-duplicate': openDuplicate,
    'save-duplicate': () => save(true),
    'copy-current': copyCurrent,
    'copy-match': copyMatch,
    'pick-file': () => importFile(),
    'pick-image': () => importFile({ imageOnly: true }),
    'read-clipboard': () => fillFromClipboard(),
    'open-history': async () => {
      if (!draft || form.inert) return;
      focusPasteTarget();
      await native('openHistory');
    },
    'open-link': () => native('open', { url: selected().body }),
    'more-rows': () => { rowLimit += 80; renderPreview(); },
    range: () => {
      const table = selected().table;
      range = range ? null : {
        rows: new Set(table.rows.map((_, index) => index)),
        columns: new Set(table.headers.map((_, index) => index)),
      };
      renderPreview();
    },
    pin: async () => { const item = selected(); updateEntries(await native('pin', { id: item.id, pinned: !item.pinned })); },
    delete: async () => {
      const item = selected();
      if (await native('confirmDelete', { title: item.title })) {
        updateEntries(await native('delete', { id: item.id }));
        statusText(t('removed'));
      }
    },
  };

  root.addEventListener('click', (event) => {
    const target = event.target;
    const action = target.closest('[data-action]')?.dataset.action;
    const entry = target.closest('[data-entry]');
    if (entry) select(entry.dataset.entry);
    const field = target.closest('[data-cell], [data-field]');
    if (field && target.closest('button') && event.detail <= 1) copyField(field, false, event.detail === 1).catch(report);
    if (action && actions[action]) Promise.resolve().then(actions[action]).catch(report);
  });

  root.addEventListener('dblclick', (event) => {
    const entry = event.target.closest('[data-entry]');
    const title = event.target.closest('[data-copy-title]');
    const field = event.target.closest('[data-cell], [data-field]');
    if (entry || title) {
      event.preventDefault();
      copyItem(entry ? matches.find((item) => item.id === entry.dataset.entry) : selected(), true).catch(report);
    } else if (field) {
      event.preventDefault();
      copyField(field, true).catch(report);
    }
  });

  root.addEventListener('change', (event) => {
    const input = event.target;
    if (!range || !('rowCheck' in input.dataset || 'columnCheck' in input.dataset)) return;
    const [set, value] = 'rowCheck' in input.dataset
      ? [range.rows, Number(input.dataset.rowCheck)] : [range.columns, Number(input.dataset.columnCheck)];
    if (input.checked) set.add(value);
    else set.delete(value);
    copyButton.disabled = !range.columns.size || !range.rows.size;
  });

  function updateQuery() {
    statusText('');
    renderSearch(true);
  }

  search.addEventListener('input', updateQuery);
  for (const button of [historyButton, clipboardButton]) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
  }
  form.addEventListener('focusin', ({ target }) => {
    if (draft && target.matches('input, textarea, [contenteditable="true"]')) draft.pasteTarget = target;
  });
  form.addEventListener('input', (event) => {
    markEdited();
    if (!draft || event.target !== fields.body || draft.entry) return;
    suggestTitle(firstLine(fields.body.value));
    if (!draft.typeChosen && event.inputType === 'insertFromPaste') {
      fields.type.value = isWebURL(fields.body.value.trim()) ? 'link' : 'text';
      updateEditor();
    }
  });
  fields.type.addEventListener('change', () => {
    markEdited();
    draft.typeChosen = true;
    updateEditor();
    focusContent();
  });
  form.addEventListener('submit', (event) => { event.preventDefault(); save().catch(report); });
  form.addEventListener('paste', (event) => {
    if (!draft || event.clipboardData?.getData('text/plain') ||
        !Array.from(event.clipboardData?.items ?? []).some((item) => item.type.startsWith('image/'))) return;
    event.preventDefault();
    if (!acceptsImage()) return editorError(t('imageTarget'));
    fillFromClipboard(true).catch(report);
  }, { capture: true });

  root.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      (draft ? actions.cancel() : native('close')).catch(report);
    } else if (draft && event.metaKey && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      save().catch(report);
    } else if (!draft && event.altKey && !event.metaKey && !event.ctrlKey && event.key === 'Enter' && !copyMatchButton.hidden) {
      event.preventDefault();
      copyMatch()?.catch(report);
    } else if (!draft && event.target === search && matches.length) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const index = matches.findIndex((entry) => entry.id === selectedId);
        const next = index + (event.key === 'ArrowDown' ? 1 : -1);
        select(matches[(next + matches.length) % matches.length].id);
        list.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter' && !event.altKey) {
        event.preventDefault();
        copyCurrent().catch(report);
      }
    }
  }, { capture: true });

  async function receive(request) {
    try {
      localize(request.language);
      historyButton.hidden = !request.hasHistory;
      if (request.resumeDraft && draft) {
        focusPasteTarget();
        return;
      }
      if (draft?.revision && request.importError && !request.imported && !request.text) {
        editorError(t(request.importError));
        focusPasteTarget();
        return;
      }
      if (draft?.revision && !(await native('confirmReplace'))) {
        if (request.imported?.image) await discardImage({ ...request.imported.image, temporary: true });
        return;
      }
      await closeEditor();
      statusText('');
      search.value = '';
      range = null;
      rowLimit = 80;
      capture = request.mode === 'add' || request.mode === 'clipboard';
      if (capture) {
        beginEdit(null, request.text ?? '');
        if (request.imported) await applyImport(request.imported);
        if (request.importError) editorError(t(request.importError));
      } else {
        updateEntries(await native('load'));
        search.focus();
      }
    } catch (error) { report(error); }
  }

  // A second hotkey can arrive while the first request is loading the library.
  let requests = Promise.resolve();
  window.quickInfoReceive = (request) => (requests = requests.then(() => receive(request)));

  localize('en');
  paintIcons();
  new ResizeObserver(() => {
    const height = Math.ceil(root.querySelector('.qil-window').getBoundingClientRect().height);
    if (height) native('resize', { height }).catch(() => {});
  }).observe(root.querySelector('.qil-window'));
})();
