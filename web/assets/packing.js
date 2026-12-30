'use strict';

window.packingWorkspace = (() => {
    const endpoint = 'api/lists.php';
    const listElement = document.querySelector('#packing-lists');
    const detailElement = document.querySelector('#packing-list');
    const status = document.querySelector('#packing-status');
    const allExports = document.querySelector('#export-all');
    const editor = document.querySelector('#packing-editor');
    const editorForm = editor.querySelector('form');
    const editorFields = editor.querySelector('#editor-fields');
    const importDialog = document.querySelector('#packing-import');
    const importForm = importDialog.querySelector('form');
    const importFile = document.querySelector('#import-file');
    const importReset = document.querySelector('#import-reset');
    const previewElement = document.querySelector('#import-preview');
    const confirmImport = document.querySelector('#preview-confirm');
    let csrf = '';
    let owner = null;
    let generation = 0;
    let lists = [];
    let list = null;
    let mode = 'pack';
    let openOnly = false;
    let busy = false;
    let editorAction;
    let pendingImport;

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function button(text, click, {primary = false, label, key, disabled = false} = {}) {
        const node = element('button', text, primary ? '' : 'secondary');
        node.type = 'button';
        node.disabled = disabled;
        if (label) node.setAttribute('aria-label', label);
        if (key) node.dataset.focus = key;
        node.addEventListener('click', click);
        return node;
    }

    function actions(...nodes) {
        const row = element('div', undefined, 'packing-actions');
        row.append(...nodes);
        return row;
    }

    async function request(params = {}, payload, download = false) {
        const query = new URLSearchParams(params);
        const headers = {'X-CSRF-Token': csrf};
        const options = {headers};
        if (payload !== undefined) {
            options.method = 'POST';
            headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(payload);
        }
        let response;
        try {
            response = await fetch(query.size ? `${endpoint}?${query}` : endpoint, options);
        } catch {
            throw new Error('Verbindung fehlgeschlagen. Prüfe deine Internetverbindung.');
        }
        if (response.ok && download) return response.blob();
        let data;
        try {
            data = await response.json();
        } catch {
            throw new Error('Die Listen konnten gerade nicht geladen oder gespeichert werden.');
        }
        if (!response.ok) {
            const error = new Error(data.error ?? 'Die Anfrage ist fehlgeschlagen.');
            error.status = response.status;
            throw error;
        }
        return data;
    }

    async function refresh(id, token) {
        const overview = await request();
        const selected = overview.lists.find(entry => entry.id === id) ?? overview.lists[0];
        let current = null;
        if (selected) {
            try {
                current = (await request({list: selected.id})).list;
            } catch (error) {
                if (error.status !== 404) throw error;
                const refreshed = await request();
                if (token === generation) {
                    csrf = refreshed.csrf;
                    lists = refreshed.lists;
                    list = null;
                    render();
                }
                return;
            }
        }
        if (token !== generation) return;
        csrf = overview.csrf;
        lists = overview.lists;
        list = current;
        render();
    }

    function focus(key) {
        const controls = Array.from(document.querySelectorAll('[data-focus]'));
        const counterpart = key?.replace(/^(up|down)-/, direction => direction === 'up-' ? 'down-' : 'up-');
        const find = value => controls.find(node => node.dataset.focus === value && !node.disabled);
        const control = find(key) ?? find(counterpart);
        (control ?? detailElement.querySelector('h2'))?.focus({preventScroll: true});
    }

    async function select(id, key) {
        if (busy) return;
        const token = generation;
        busy = true;
        status.textContent = 'Listen werden geladen …';
        try {
            await refresh(id, token);
            if (token === generation) {
                status.textContent = '';
                if (key && window.matchMedia('(max-width: 47.99rem)').matches) {
                    detailElement.querySelector('h2')?.focus();
                } else if (key) {
                    focus(key);
                }
            }
        } catch (error) {
            if (token === generation) status.textContent = error.message;
        } finally {
            if (token === generation) busy = false;
        }
    }

    async function save(payload, options = {}) {
        if (busy) return false;
        const token = generation;
        busy = true;
        const {key, dialog, selectResult = true, message = 'Gespeichert.', edit = false} = options;
        const feedback = dialog?.querySelector('.feedback');
        status.textContent = 'Wird gespeichert …';
        if (feedback) feedback.textContent = 'Wird gespeichert …';
        let saved = false;
        try {
            const result = await request({}, payload);
            if (token !== generation) return false;
            saved = true;
            if (edit) mode = 'edit';
            if (dialog) dialog.close();
            const id = selectResult ? (result.id ?? result.ids?.[0] ?? list?.id) : list?.id;
            await refresh(id, token);
            if (token === generation) {
                status.textContent = message;
                focus(key);
            }
        } catch (error) {
            if (token === generation) {
                status.textContent = saved ? `${message} Ansicht konnte nicht aktualisiert werden. Lade die Seite neu.` : error.message;
                if (feedback && !saved) feedback.textContent = error.message;
            }
        } finally {
            if (token === generation) busy = false;
        }
        return saved;
    }

    function input(name, label, value = '', type = 'text', options = {}) {
        const wrapper = element('label', label);
        const control = element(type === 'textarea' || type === 'select' ? type : 'input');
        control.name = name;
        if (type !== 'textarea' && type !== 'select') control.type = type;
        if (type === 'select') {
            for (const choice of options.choices) {
                const option = element('option', choice.name);
                option.value = choice.id;
                control.append(option);
            }
        }
        control.value = value;
        control.required = options.required ?? true;
        if (options.maxLength) control.maxLength = options.maxLength;
        if (type === 'number') {
            control.min = '1';
            control.max = '4294967295';
            control.step = '1';
            control.inputMode = 'numeric';
        }
        wrapper.append(control);
        return wrapper;
    }

    function editDialog(title, fields, payload, options) {
        if (busy) return;
        editor.querySelector('h2').textContent = title;
        editor.querySelector('.feedback').textContent = '';
        editorFields.replaceChildren(...fields);
        editorAction = {payload, options};
        editor.showModal();
        editorFields.querySelector('input, select, textarea')?.focus();
    }

    function editName(title, name, payload, options) {
        editDialog(title, [input('name', 'Name', name, 'text', {maxLength: 255})], payload, options);
    }

    function editItem(group, item) {
        const fields = [
            input('name', 'Name', item?.name, 'text', {maxLength: 255}),
            input('quantity', 'Menge', item?.quantity ?? 1, 'number'),
            input('note', 'Notiz (optional)', item?.note, 'textarea', {required: false}),
        ];
        if (item) fields.push(input('category', 'Gruppe', group.id, 'select', {choices: list.categories}));
        editDialog(item ? 'Artikel bearbeiten' : 'Artikel hinzufügen', fields,
            {action: item ? 'edit-item' : 'create-item', list: list.id, category: group.id, item: item?.id},
            {key: item ? `edit-${item.id}` : `add-${group.id}`});
    }

    function remove(text, payload, key) {
        if (!busy && window.confirm(text)) save(payload, {key, message: 'Gelöscht.'});
    }

    function ordering(row, scope, id, index, length, name, payload) {
        row.dataset.sortScope = scope;
        row.dataset.sortId = id;
        const move = (direction, key, target) => save({...payload, direction, target}, {key, selectResult: false});
        const grip = element('span', '⠿', 'packing-grip');
        grip.setAttribute('aria-hidden', 'true');
        grip.title = 'Zum Sortieren ziehen';
        grip.addEventListener('pointerdown', event => {
            if (busy || !event.isPrimary || event.button !== 0 || length < 2) return;
            event.preventDefault();
            grip.setPointerCapture(event.pointerId);
            let targetRow;
            let position;
            const key = `up-${id}`;
            const track = pointer => {
                const candidate = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('[data-sort-scope]');
                targetRow?.removeAttribute('data-drop');
                targetRow = candidate?.dataset.sortScope === scope && candidate !== row ? candidate : null;
                if (targetRow) {
                    const bounds = targetRow.getBoundingClientRect();
                    position = pointer.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
                    targetRow.dataset.drop = position;
                }
            };
            const end = pointer => {
                grip.removeEventListener('pointermove', track);
                grip.removeEventListener('pointerup', end);
                grip.removeEventListener('pointercancel', end);
                grip.removeEventListener('lostpointercapture', end);
                targetRow?.removeAttribute('data-drop');
                if (pointer.type === 'pointerup' && targetRow) move(position, key, targetRow.dataset.sortId);
            };
            grip.addEventListener('pointermove', track);
            grip.addEventListener('pointerup', end);
            grip.addEventListener('pointercancel', end);
            grip.addEventListener('lostpointercapture', end);
        });
        return actions(grip,
            button('↑', () => move('up', `up-${id}`), {label: `${name} nach oben`, key: `up-${id}`, disabled: index === 0}),
            button('↓', () => move('down', `down-${id}`), {label: `${name} nach unten`, key: `down-${id}`, disabled: index === length - 1}));
    }

    function renderSidebar() {
        listElement.replaceChildren();
        allExports.hidden = lists.length === 0;
        for (const [index, entry] of lists.entries()) {
            const row = element('li', undefined, 'packing-list-entry');
            const key = `list-${entry.id}`;
            const chooser = button(entry.name, () => select(entry.id, key), {key});
            if (entry.id === list?.id) chooser.setAttribute('aria-current', 'true');
            row.append(chooser, element('small', `${entry.packed} / ${entry.total} gepackt`));
            if (lists.length > 1) {
                row.append(ordering(row, 'lists', entry.id, index, lists.length, entry.name, {action: 'move-list', list: entry.id}));
            }
            listElement.append(row);
        }
    }

    function exportMenu(id) {
        const menu = element('details');
        menu.append(element('summary', 'Liste exportieren'),
            actions(button('JSON', () => download('json', id)), button('CSV', () => download('csv', id))));
        return menu;
    }

    function renderGroup(group, index) {
        const section = element('section', undefined, 'packing-group');
        section.append(element('h3', group.name));
        if (mode === 'edit') {
            section.append(ordering(section, 'groups', group.id, index, list.categories.length, group.name,
                {action: 'move-category', list: list.id, category: group.id}));
            section.append(actions(
                button('Gruppe umbenennen', () => editName('Gruppe umbenennen', group.name,
                    {action: 'rename-category', list: list.id, category: group.id}, {key: `rename-${group.id}`}),
                {key: `rename-${group.id}`}),
                button('Gruppe löschen', () => remove(`Gruppe „${group.name}“ mit allen Artikeln löschen?`,
                    {action: 'delete-category', list: list.id, category: group.id})),
                button('Artikel hinzufügen', () => editItem(group), {primary: true, key: `add-${group.id}`})));
        }
        const items = element('ul', undefined, 'packing-items');
        const visible = mode === 'pack' && openOnly ? group.items.filter(item => !item.packed) : group.items;
        if (visible.length === 0) section.append(element('p', mode === 'pack' && openOnly ? 'Keine offenen Artikel.' : 'Keine Artikel.', 'hint'));
        for (const item of visible) {
            const row = element('li', undefined, 'packing-item');
            const title = element('strong', item.name);
            const quantity = element('span', `× ${item.quantity}`, 'packing-quantity');
            if (mode === 'pack') {
                const label = element('label', undefined, 'packing-check');
                const checkbox = element('input');
                checkbox.type = 'checkbox';
                checkbox.checked = item.packed;
                const key = `pack-${item.id}`;
                checkbox.dataset.focus = key;
                checkbox.addEventListener('change', async () => {
                    const packed = checkbox.checked;
                    checkbox.checked = item.packed;
                    if (busy) return;
                    checkbox.disabled = true;
                    try {
                        await save({action: 'pack-item', list: list.id, item: item.id, packed}, {key});
                    } finally {
                        checkbox.disabled = false;
                    }
                });
                label.append(checkbox, title, quantity);
                row.append(label);
            } else {
                row.append(actions(title, quantity), actions(
                    button('Bearbeiten', () => editItem(group, item), {label: `${item.name} bearbeiten`, key: `edit-${item.id}`}),
                    button('Löschen', () => remove(`Artikel „${item.name}“ löschen?`,
                        {action: 'delete-item', list: list.id, item: item.id}, `add-${group.id}`), {label: `${item.name} löschen`})));
            }
            if (item.note) row.append(element('p', item.note, 'packing-note'));
            items.append(row);
        }
        section.append(items);
        return section;
    }

    function renderDetail() {
        detailElement.replaceChildren();
        const title = element('h2', list?.name ?? (lists.length ? 'Liste auswählen' : 'Noch keine Packlisten'));
        title.tabIndex = -1;
        detailElement.append(title);
        if (!list) {
            if (!lists.length) detailElement.append(element('p', 'Erstelle eine Liste oder importiere eine vorhandene Datei.'));
            return;
        }
        const pack = button('Packen', () => switchMode('pack'), {key: 'mode-pack'});
        const edit = button('Bearbeiten', () => switchMode('edit'), {key: 'mode-edit'});
        pack.setAttribute('aria-pressed', mode === 'pack');
        edit.setAttribute('aria-pressed', mode === 'edit');
        detailElement.append(actions(pack, edit, exportMenu(list.id)));
        if (mode === 'edit') {
            detailElement.append(actions(
                button('Liste umbenennen', () => editName('Liste umbenennen', list.name,
                    {action: 'rename-list', list: list.id}, {key: 'rename-list'}), {key: 'rename-list'}),
                button('Duplizieren', () => editName('Liste duplizieren', `${Array.from(list.name).slice(0, 247).join('')} (Kopie)`, {action: 'duplicate-list', list: list.id}, {edit: true})),
                button('Liste löschen', () => remove(`Liste „${list.name}“ mit allen Gruppen und Artikeln löschen?`,
                    {action: 'delete-list', list: list.id})),
                button('Gruppe hinzufügen', () => editName('Gruppe hinzufügen', '',
                    {action: 'create-category', list: list.id}, {key: 'new-category'}), {primary: true, key: 'new-category'})));
        } else {
            const items = list.categories.flatMap(group => group.items);
            const packed = items.filter(item => item.packed).length;
            const progress = element('progress');
            progress.max = items.length || 1;
            progress.value = packed;
            const label = `${packed} von ${items.length} Artikeln gepackt`;
            progress.setAttribute('aria-label', label);
            const filter = button(openOnly ? 'Alle anzeigen' : 'Nur offene anzeigen', () => {
                openOnly = !openOnly;
                renderDetail();
                focus('filter');
            }, {key: 'filter'});
            detailElement.append(progress, element('p', label), actions(filter,
                button('Häkchen zurücksetzen', () => {
                    if (window.confirm('Alle Häkchen dieser Liste zurücksetzen?')) {
                        save({action: 'reset-list', list: list.id}, {key: 'reset', message: 'Häkchen zurückgesetzt.'});
                    }
                }, {disabled: packed === 0, key: 'reset'})));
        }
        if (!list.categories.length) detailElement.append(element('p', 'Diese Liste enthält noch keine Gruppen.', 'hint'));
        let groupsShown = 0;
        list.categories.forEach((group, index) => {
            if (mode === 'pack' && openOnly && group.items.every(item => item.packed)) return;
            detailElement.append(renderGroup(group, index));
            groupsShown++;
        });
        if (mode === 'pack' && openOnly && list.categories.length && groupsShown === 0) {
            detailElement.append(element('p', 'Keine offenen Artikel.', 'hint'));
        }
    }

    function switchMode(next) {
        mode = next;
        renderDetail();
        focus(`mode-${next}`);
    }

    function render() {
        renderSidebar();
        renderDetail();
    }

    async function download(format, id) {
        if (busy) return;
        const token = generation;
        try {
            const blob = await request({export: format, ...(id ? {list: id} : {})}, undefined, true);
            if (token !== generation) return;
            const url = URL.createObjectURL(blob);
            const anchor = element('a');
            anchor.href = url;
            anchor.download = `packlisten.${format}`;
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            status.textContent = 'Export erstellt.';
        } catch (error) {
            if (token === generation) status.textContent = error.message;
        }
    }

    function clearPreview() {
        pendingImport = null;
        previewElement.hidden = true;
        previewElement.replaceChildren();
        confirmImport.hidden = true;
        importDialog.querySelector('.feedback').textContent = '';
    }

    function renderPreview(data) {
        const details = element('ul');
        for (const entry of data.preview) {
            const row = element('li', entry.name);
            const groups = element('ul');
            for (const group of entry.groups) {
                const groupRow = element('li');
                const more = element('details');
                const summary = element('summary', `${group.name} · ${group.packed} / ${group.total} gepackt`);
                more.append(summary);
                more.addEventListener('toggle', () => {
                    if (!more.open || more.children.length > 1) return;
                    const items = element('ul');
                    for (const item of group.items) {
                        items.append(element('li', `${item.name} × ${item.quantity}${item.packed ? ' · gepackt' : ''}`));
                    }
                    more.append(items);
                });
                groupRow.append(more);
                groups.append(groupRow);
            }
            row.append(groups);
            details.append(row);
        }
        previewElement.append(element('h3', `Vorschau · ${data.preview.length} Listen`), details);
        if (data.missingPacked) {
            previewElement.append(element('p', `Artikel ohne Packstatus (${data.missingPacked}) werden offen importiert.`));
        }
        previewElement.hidden = false;
        confirmImport.hidden = false;
    }

    editorForm.addEventListener('submit', event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(editorForm));
        if ('quantity' in fields) fields.quantity = Number(fields.quantity);
        save({...editorAction.payload, ...fields}, {...editorAction.options, dialog: editor});
    });
    for (const dialog of [editor, importDialog]) {
        dialog.querySelector('[data-close]').addEventListener('click', () => { if (!busy) dialog.close(); });
        dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    }
    document.querySelector('#new-list').addEventListener('click', () => editName('Neue Liste', '',
        {action: 'create-list'}, {edit: true}));
    document.querySelector('#import-lists').addEventListener('click', () => {
        if (busy) return;
        importForm.reset();
        clearPreview();
        importDialog.showModal();
    });
    for (const control of [importFile, importReset]) control.addEventListener('change', clearPreview);
    importForm.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        clearPreview();
        const file = importFile.files[0];
        const reset = importReset.checked;
        const format = file?.name.split('.').pop()?.toLowerCase();
        const feedback = importDialog.querySelector('.feedback');
        if (!file || !['json', 'csv'].includes(format)) {
            feedback.textContent = 'Bitte eine .json- oder .csv-Datei auswählen.';
            return;
        }
        if (file.size > 4 * 1024 * 1024) {
            feedback.textContent = 'Die Datei darf höchstens 4 MiB groß sein.';
            return;
        }
        const token = generation;
        busy = true;
        feedback.textContent = 'Datei wird geprüft …';
        try {
            let content;
            try {
                content = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
            } catch {
                throw new Error('Die Datei konnte nicht als UTF-8 gelesen werden.');
            }
            const data = await request({}, {action: 'preview-import', format, content, reset});
            if (token !== generation || importFile.files[0] !== file || importReset.checked !== reset) return;
            pendingImport = {format, content, reset, receipt: data.receipt};
            feedback.textContent = '';
            renderPreview(data);
            confirmImport.focus();
        } catch (error) {
            if (token === generation) feedback.textContent = error.message;
        } finally {
            if (token === generation) busy = false;
        }
    });
    confirmImport.addEventListener('click', () => {
        if (pendingImport && !busy) save({action: 'import', ...pendingImport}, {dialog: importDialog, message: 'Listen importiert.'});
    });
    allExports.querySelectorAll('[data-export]').forEach(control => {
        control.addEventListener('click', () => download(control.dataset.export));
    });

    return {
        open(username) {
            if (owner === username) return;
            this.reset();
            owner = username;
            select(null);
        },
        reset() {
            generation++;
            owner = null;
            busy = false;
            csrf = '';
            lists = [];
            list = null;
            mode = 'pack';
            openOnly = false;
            status.textContent = '';
            for (const dialog of [editor, importDialog]) if (dialog.open) dialog.close();
            editorFields.replaceChildren();
            editorAction = null;
            importForm.reset();
            clearPreview();
            render();
        },
    };
})();
