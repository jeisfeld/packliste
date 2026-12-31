'use strict';

window.packingWorkspace = (() => {
    const endpoint = 'api/lists.php';
    const overviewId = 'overview';
    const defaultHideDelay = 5;
    const overviewElement = document.querySelector('#packing-overview');
    const overviewHeading = document.querySelector('#overview-heading');
    const emptyOverview = document.querySelector('#no-packing-lists');
    const openOverview = document.querySelector('#open-overview');
    const openSettings = document.querySelector('#open-settings');
    const settings = document.querySelector('#packing-settings');
    const hideDelayField = settings?.querySelector('#hide-delay');
    const listElement = document.querySelector('#packing-lists');
    const detailElement = document.querySelector('#packing-list');
    const status = document.querySelector('#packing-status');
    const syncStatus = document.querySelector('#sync-status');
    const storage = window.packlisteOffline;
    const itemActions = document.querySelector('#item-actions');
    const allItems = document.querySelector('#all-items');
    const newList = document.querySelector('#new-list');
    const startImport = document.querySelector('#import-lists');
    const allExports = document.querySelector('#export-all');
    const editor = document.querySelector('#packing-editor');
    const editorForm = editor.querySelector('form');
    const editorFields = editor.querySelector('#editor-fields');
    const conflicts = editor.querySelector('#editor-conflicts');
    const collapsedGroups = new Set();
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
    let preferredMode = 'pack';
    let openOnly = false;
    let showItemButtons = false;
    let hideDelay = defaultHideDelay;
    let busy = false;
    let editorAction;
    let pendingImport;
    let offline = false;
    let cacheEnabled = false;
    let syncing;
    let syncMessage = '';
    let waitingNotice = false;
    let polling = false;
    const activePointers = new Set();
    let waitingTimer;

    function setBusy(value) {
        busy = value;
        openOverview.disabled = value;
        if (openSettings) openSettings.disabled = value;
        newList.disabled = value || offline;
        startImport.disabled = value || offline;
    }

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

    async function request(params = {}, payload, download = false, token = csrf) {
        const query = new URLSearchParams(params);
        const headers = {'X-CSRF-Token': token};
        const options = {headers};
        if (!payload || payload.action === 'pack-item') options.signal = AbortSignal.timeout(10000);
        if (payload !== undefined) {
            options.method = 'POST';
            headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(payload);
        }
        let response;
        try {
            response = await fetch(query.size ? `${endpoint}?${query}` : endpoint, options);
        } catch {
            notify('connection-lost');
            throw new Error('Verbindung fehlgeschlagen. Prüfe deine Internetverbindung.');
        }
        if ([502, 503, 504].includes(response.status)) notify('connection-lost');
        if (response.status === 401 || response.status === 403) notify('verify-session');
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
            error.matches = data.matches;
            throw error;
        }
        return data;
    }

    function notify(event) {
        window.dispatchEvent(new Event(`packliste:${event}`));
    }

    function clearWaitingNotice() {
        window.clearTimeout(waitingTimer);
        waitingTimer = undefined;
        waitingNotice = false;
    }

    async function updateSyncStatus() {
        const token = generation;
        const {pending, dropped} = cacheEnabled ? await storage.syncStatus(owner).catch(() => ({})) : {};
        if (token !== generation) return;
        if (!pending) {
            clearWaitingNotice();
        } else if (offline) {
            waitingNotice = true;
        } else if (!waitingNotice && waitingTimer === undefined) {
            waitingTimer = window.setTimeout(() => {
                waitingTimer = undefined;
                if (token !== generation) return;
                waitingNotice = true;
                updateSyncStatus();
            }, 750);
        }
        const connection = offline ? 'Offline · nur Häkchen können geändert werden.' : '';
        const waiting = pending && waitingNotice ? `${pending} ${pending === 1 ? 'Änderung wartet' : 'Änderungen warten'} auf Synchronisierung.` : '';
        const notice = dropped
            ? `${dropped} ${dropped === 1 ? 'Änderung konnte' : 'Änderungen konnten'} nicht übernommen werden. Artikel oder Liste nicht mehr vorhanden.`
            : '';
        syncStatus.textContent = [connection, waiting, notice, syncMessage].filter(Boolean).join(' ');
        if (dropped) syncStatus.append(button('Schließen', async () => {
            try {
                await storage.dismissNotices(owner);
                await updateSyncStatus();
            } catch {
                status.textContent = 'Der Hinweis konnte nicht entfernt werden.';
            }
        }, {label: 'Synchronisierungshinweis schließen'}));
        syncStatus.hidden = !syncStatus.textContent;
    }

    function synchronize() {
        if (syncing || busy || offline || !cacheEnabled) return;
        const user = owner;
        const token = generation;
        syncing = (async () => {
            try {
                if (!await storage.pending(user) || token !== generation) return;
                await updateSyncStatus();
                const verified = await window.packlisteSession();
                if (verified.user?.username !== user || !verified.offlineAccess) {
                    notify('verify-session');
                    return;
                }
                csrf = verified.csrf;
                const dropped = await storage.sync(user, async change => {
                    if (token !== generation || offline) throw new Error('Synchronisierung unterbrochen.');
                    await request({}, {action: 'pack-item', list: change.list, item: change.item, packed: change.packed},
                        false, verified.csrf);
                });
                if (token !== generation) return;
                syncMessage = !dropped && waitingNotice ? 'Häkchen synchronisiert.' : '';
                if (!busy) {
                    const focused = document.activeElement?.dataset.focus;
                    await select(list?.id ?? overviewId, false, {sync: false, announce: false});
                    if (focused && token === generation) focus(focused);
                }
            } catch (error) {
                if (token === generation && !offline) syncMessage = 'Synchronisierung unterbrochen. Die Änderungen bleiben gespeichert.';
                if (error.unavailable) notify('connection-lost');
            } finally {
                syncing = null;
                if (token === generation) await updateSyncStatus();
            }
        })();
    }

    const recentChecks = new Map();

    function clearRecentCheck(id) {
        window.clearTimeout(recentChecks.get(id)?.timer);
        recentChecks.delete(id);
    }

    function showAsOpen(item) {
        return !item.packed || recentChecks.get(item.id)?.listId === list.id;
    }

    function remainingUndoTime(entry) {
        return entry.checkedAt + hideDelay * 1000 - performance.now();
    }

    function expireRecentCheck(id, entry) {
        entry.timer = window.setTimeout(() => {
            if (recentChecks.get(id) !== entry) return;
            recentChecks.delete(id);
            if (list?.id !== entry.listId || !openOnly || !isPackingMode()
                || !list.categories.some(group => group.items.some(item => item.id === id && item.packed))) return;
            const active = document.activeElement;
            const hadFocus = detailElement.contains(active);
            renderDetail();
            if (hadFocus) focus(active.dataset.focus === `pack-${id}` ? 'filter' : active.dataset.focus);
        }, Math.max(0, remainingUndoTime(entry)));
    }

    async function setPacked(item, packed, key) {
        if (busy) return;
        const listId = list.id;
        const undoing = !packed ? recentChecks.get(item.id) : null;
        if (undoing) window.clearTimeout(undoing.timer);

        const showPendingUndo = () => {
            clearRecentCheck(item.id);
            if (!packed || hideDelay === 0 || !isPackingMode() || !openOnly || list?.id !== listId
                || !list.categories.some(group => group.items.some(row => row.id === item.id && row.packed))) return;
            const entry = {listId, checkedAt: performance.now()};
            recentChecks.set(item.id, entry);
            expireRecentCheck(item.id, entry);
        };

        const token = generation;
        const useCache = cacheEnabled;
        if (useCache) setBusy(true);
        try {
            if (!useCache) {
                await save({action: 'pack-item', list: listId, item: item.id, packed}, {key, beforeRender: showPendingUndo});
                return;
            }
            const cached = await storage.queue(owner, listId, item.id, packed);
            if (token !== generation) return;
            list = cached;
            showPendingUndo();
            syncMessage = '';
            renderDetail();
            focus(key);
            status.textContent = '';
            await updateSyncStatus();
        } catch (error) {
            if (token === generation) status.textContent = error.message || 'Das Häkchen konnte nicht gespeichert werden.';
        } finally {
            if (undoing && recentChecks.get(item.id) === undoing) expireRecentCheck(item.id, undoing);
            if (useCache && token === generation) {
                setBusy(false);
                synchronize();
            }
        }
    }

    function viewStorageKey(setting) {
        return `packliste:${setting}:${new URL('./', location.href).pathname}:${owner}`;
    }

    function isPackingMode() {
        return offline || preferredMode === 'pack';
    }

    function validHideDelay(value) {
        return Number.isInteger(value) && value >= 0 && value <= 5;
    }

    function restorePackingOptions() {
        try {
            const saved = JSON.parse(localStorage.getItem(viewStorageKey('packing-options')));
            preferredMode = saved?.mode === 'edit' ? 'edit' : 'pack';
            openOnly = saved?.openOnly === true;
            showItemButtons = saved?.showItemButtons === true;
            hideDelay = validHideDelay(saved?.hideDelay) ? saved.hideDelay : defaultHideDelay;
        } catch {
            // Use the defaults if browser storage is unavailable or invalid.
        }
    }

    function rememberPackingOptions() {
        try {
            localStorage.setItem(viewStorageKey('packing-options'), JSON.stringify({
                mode: preferredMode, openOnly, showItemButtons, hideDelay,
            }));
        } catch {
            // The controls still work for the current session.
        }
    }

    function changeHideDelay(next) {
        if (!validHideDelay(next) || next === hideDelay) return;
        hideDelay = next;
        rememberPackingOptions();
        let refreshDetail = false;
        for (const [id, entry] of recentChecks) {
            if (remainingUndoTime(entry) <= 0) {
                clearRecentCheck(id);
                if (list?.id === entry.listId) refreshDetail = true;
            } else {
                window.clearTimeout(entry.timer);
                expireRecentCheck(id, entry);
            }
        }
        if (refreshDetail && openOnly && isPackingMode()) renderDetail();
    }

    function preferMode(next) {
        preferredMode = next;
        rememberPackingOptions();
    }

    function lastView() {
        try {
            return localStorage.getItem(viewStorageKey('last-list'));
        } catch {
            return null;
        }
    }

    function rememberView(id) {
        try {
            localStorage.setItem(viewStorageKey('last-list'), id ?? overviewId);
        } catch {
            // List selection still works when browser storage is unavailable.
        }
    }

    async function refresh(id, token, beforeRender) {
        if (offline) {
            const saved = await storage.saved(owner);
            if (token !== generation) return;
            lists = saved.sort((a, b) => a.name.localeCompare(b.name, 'de'));
            list = lists.find(entry => entry.id === id) ?? null;
            if (list || id === overviewId) rememberView(list?.id);
            render();
            return;
        }
        const overview = await request();
        const selected = id === 'all' ? {id} : overview.lists.find(entry => entry.id === id);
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
                    if (cacheEnabled) await storage.prune(owner, new Set(lists.map(entry => entry.id))).catch(() => {});
                    if (token !== generation) return;
                    rememberView(null);
                    render();
                }
                return;
            }
        }
        if (token !== generation) return;
        csrf = overview.csrf;
        lists = overview.lists;
        if (cacheEnabled) {
            try {
                await storage.prune(owner, new Set(lists.map(entry => entry.id)));
                if (current && current.id !== 'all') current = await storage.saveList(owner, current);
            } catch {
                if (token === generation) {
                    cacheEnabled = false;
                    syncMessage = 'Diese Liste konnte nicht für die Offline-Nutzung gespeichert werden.';
                }
            }
        }
        if (token !== generation) return;
        list = current;
        rememberView(current?.id);
        beforeRender?.();
        render();
    }

    function currentHeading() {
        return list ? detailElement.querySelector('h1') : overviewHeading;
    }

    function focus(key) {
        const controls = Array.from(document.querySelectorAll('[data-focus]'));
        const counterpart = key?.replace(/^(up|down)-/, direction => direction === 'up-' ? 'down-' : 'up-');
        const find = value => controls.find(node => node.dataset.focus === value && !node.disabled && !node.closest('[hidden]'));
        const control = find(key) ?? find(counterpart);
        (control ?? currentHeading())?.focus({preventScroll: true});
    }

    async function select(id, focusHeading = true, {sync = true, announce = true} = {}) {
        if (busy) return;
        const token = generation;
        setBusy(true);
        if (announce) status.textContent = 'Listen werden geladen …';
        try {
            await refresh(id, token);
            if (token === generation) {
                if (announce) status.textContent = '';
                if (focusHeading) currentHeading()?.focus();
                return true;
            }
        } catch (error) {
            if (token === generation) status.textContent = error.message;
        } finally {
            if (token === generation) {
                setBusy(false);
                await updateSyncStatus();
                if (sync) synchronize();
            }
        }
    }

    function canPoll() {
        return owner && list && list.id !== 'all' && !document.hidden && !offline && !busy && !syncing && !activePointers.size
            && !document.querySelector('dialog[open], #main-menu[open]')
            && !detailElement.querySelector('details[open]');
    }

    async function pollList() {
        if (polling || !canPoll()) return;
        const previous = list;
        const token = generation;
        const stillCurrent = () => token === generation && list === previous && canPoll();
        polling = true;
        try {
            const response = await request({list: previous.id, revision: previous.revision});
            if (!stillCurrent()) return;
            csrf = response.csrf;
            if (response.unchanged) return;

            let updated = response.list;
            if (cacheEnabled) {
                try {
                    // Overlay queued Häkchen even when the response comes from another device.
                    updated = await storage.saveList(owner, updated);
                } catch {
                    return;
                }
            }
            if (!stillCurrent()) return;
            const active = document.activeElement;
            const hadFocus = detailElement.contains(active);
            list = updated;
            renderDetail();
            if (hadFocus) focus(active.dataset.focus);
        } catch (error) {
            if (error.status === 404 && stillCurrent()) {
                await select(overviewId, false, {announce: false});
                if (token === generation) status.textContent = 'Diese Liste ist nicht mehr verfügbar.';
            }
            // The next check retries transient failures without interrupting packing.
        } finally {
            polling = false;
        }
    }

    async function refreshNow() {
        if (busy || offline) return;
        const token = generation;
        synchronize();
        if (syncing) await syncing;
        if (token !== generation || busy || offline) return;
        const focused = document.activeElement?.dataset.focus;
        const refreshed = await select(list?.id ?? overviewId, false, {announce: false});
        if (refreshed && token === generation) {
            status.textContent = 'Ansicht aktualisiert.';
            if (focused) focus(focused);
        }
    }

    async function save(payload, options = {}) {
        if (busy || offline) return false;
        const token = generation;
        setBusy(true);
        const {key, dialog, selectResult = true, message = 'Gespeichert.', edit = false, beforeRender} = options;
        const feedback = dialog?.querySelector('.feedback');
        const silent = payload.action === 'pack-item';
        status.textContent = silent ? '' : 'Wird gespeichert …';
        if (feedback) feedback.textContent = 'Wird gespeichert …';
        let saved = false;
        try {
            if (syncing) await syncing;
            if (token !== generation || offline) return false;
            const result = await request({}, payload);
            if (token !== generation) return false;
            saved = true;
            if (edit) preferMode('edit');
            if (dialog) dialog.close();
            const id = selectResult ? (result.id ?? result.ids?.[0] ?? list?.id) : list?.id;
            await refresh(id, token, beforeRender);
            if (token === generation) {
                status.textContent = silent ? '' : message;
                if (edit || payload.action === 'import' || payload.action === 'delete-list') currentHeading()?.focus();
                else focus(key);
            }
        } catch (error) {
            if (token === generation) {
                status.textContent = saved ? `${message} Ansicht konnte nicht aktualisiert werden. Lade die Seite neu.` : error.message;
                if (feedback && !saved) feedback.textContent = error.message;
                if (dialog === editor && !saved && Array.isArray(error.matches)) {
                    showConflictChoices(payload, error.matches, options);
                }
            }
        } finally {
            if (token === generation) setBusy(false);
        }
        return saved;
    }

    function clearConflicts() {
        conflicts.hidden = true;
        conflicts.replaceChildren();
    }

    function showConflictChoices(payload, matches, options) {
        clearConflicts();
        const choices = element('ul');
        for (const match of matches) {
            const row = element('li');
            row.append(element('span', `${match.name} · ${match.category}`));
            if (payload.action === 'create-item' && match.category_id !== payload.category) {
                row.append(button('Hierher verschieben', () => save({...payload, moveExisting: match.id},
                    {...options, message: 'Artikel verschoben.'}), {label: `${match.name} aus ${match.category} hierher verschieben`}));
            }
            choices.append(row);
        }
        const label = payload.action === 'copy-item' ? 'Trotzdem kopieren' : 'Trotzdem neu anlegen';
        conflicts.append(choices, button(label, () => save({...payload, allowDuplicate: true}, options)));
        conflicts.hidden = false;
        conflicts.querySelector('button').focus();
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
        clearConflicts();
        editorForm.querySelector('button[type=submit]').disabled = false;
        editorFields.replaceChildren(...fields);
        editorAction = {payload, options};
        editor.showModal();
        editorFields.querySelector('input, select, textarea')?.focus();
    }

    function suggestName(field, kind) {
        const control = field.querySelector('input');
        const results = element('div', undefined, 'name-suggestions');
        results.id = 'name-suggestions';
        results.hidden = true;
        results.setAttribute('role', 'listbox');
        results.setAttribute('aria-label', 'Namensvorschläge');
        control.autocomplete = 'off';
        control.setAttribute('role', 'combobox');
        control.setAttribute('aria-autocomplete', 'list');
        control.setAttribute('aria-controls', results.id);
        control.setAttribute('aria-expanded', 'false');
        let timer;
        let version = 0;
        let active = -1;
        function close() {
            results.hidden = true;
            results.replaceChildren();
            control.setAttribute('aria-expanded', 'false');
            control.removeAttribute('aria-activedescendant');
            active = -1;
        }
        function choose(name) {
            control.value = name;
            version++;
            close();
            control.focus();
            clearConflicts();
        }
        control.addEventListener('input', () => {
            window.clearTimeout(timer);
            close();
            const prefix = control.value.trim();
            const token = ++version;
            if (!prefix) return;
            timer = window.setTimeout(async () => {
                try {
                    const {suggestions} = await request({suggest: kind, prefix});
                    if (token !== version || !control.isConnected || !editor.open || document.activeElement !== control) return;
                    suggestions.filter(name => name !== control.value).forEach((name, index) => {
                        const option = button(name, () => choose(name));
                        option.setAttribute('role', 'option');
                        option.setAttribute('aria-selected', 'false');
                        option.id = `name-option-${index}`;
                        option.tabIndex = -1;
                        option.addEventListener('pointerdown', event => event.preventDefault());
                        results.append(option);
                    });
                    results.hidden = results.childElementCount === 0;
                    control.setAttribute('aria-expanded', String(!results.hidden));
                } catch {
                    // Name entry remains available if suggestions cannot be loaded.
                }
            }, 120);
        });
        control.addEventListener('blur', () => { version++; close(); });
        control.addEventListener('keydown', event => {
            if (results.hidden) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                version++;
                close();
            } else if (event.key === 'Enter' && active >= 0) {
                event.preventDefault();
                choose(results.children[active].textContent);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const options = Array.from(results.children);
                const step = event.key === 'ArrowDown' ? 1 : -1;
                active = active === -1 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length;
                options.forEach((option, index) => option.setAttribute('aria-selected', String(index === active)));
                control.setAttribute('aria-activedescendant', options[active].id);
                options[active].scrollIntoView({block: 'nearest'});
            }
        });
        const wrapper = element('div', undefined, 'name-field');
        wrapper.append(field, results);
        return wrapper;
    }

    function editName(title, name, payload, options) {
        const field = input('name', 'Name', name, 'text', {maxLength: 255});
        editDialog(title, [payload.action === 'create-category' ? suggestName(field, 'category') : field], payload, options);
    }

    function editItem(group, item) {
        const name = input('name', 'Name', item?.name, 'text', {maxLength: 255});
        const fields = [item ? name : suggestName(name, 'item')];
        const quantity = input('quantity', 'Menge (optional)', item && item.quantity !== 1 ? item.quantity : '', 'number', {required: false});
        quantity.querySelector('input').placeholder = '1';
        const note = input('note', 'Notiz (optional)', item?.note, 'textarea', {required: false});
        if (item) {
            fields.push(quantity, note, input('category', 'Gruppe', group.id, 'select', {choices: list.categories}));
        } else {
            const extra = element('details');
            extra.append(element('summary', 'Menge oder Notiz hinzufügen'), quantity, note);
            fields.push(extra);
        }
        editDialog(item ? 'Artikel bearbeiten' : 'Artikel hinzufügen', fields,
            {action: item ? 'edit-item' : 'create-item', list: list.id, category: group.id, item: item?.id},
            {key: item ? `menu-${item.id}` : `add-${group.id}`});
    }

    function moveItem(group, item) {
        const choices = list.categories.filter(entry => entry.id !== group.id);
        editDialog('Artikel verschieben', [input('category', 'Zielgruppe', choices[0]?.id, 'select', {choices})],
            {action: 'move-item', list: list.id, item: item.id},
            {key: `menu-${item.id}`, message: 'Artikel verschoben.'});
    }

    function copyEntry(group, item) {
        if (item) {
            copyItem(group.name, [{item: item.id, list: list.id, name: list.name, note: item.note, quantity: item.quantity}],
                `menu-${item.id}`);
            return;
        }
        const targets = lists.filter(entry => entry.id !== list.id);
        if (!targets.length || busy) return;
        editDialog('Gruppe in andere Liste kopieren', [input('targetList', 'Zielliste', targets[0].id, 'select', {choices: targets})],
            {action: 'copy-category', list: list.id, category: group.id}, {key: `copy-${group.id}`, message: 'Gruppe kopiert.'});
    }

    function copyItem(groupName, sources, key) {
        if (busy || lists.length < 2) return;
        const template = sources.length > 1 ? input('template', 'Vorlage', '0', 'select', {choices: sources.map((source, index) => ({
            id: index,
            name: `${source.name}${source.quantity > 1 ? ` × ${source.quantity}` : ''}${source.note ? ` · ${source.note.slice(0, 60)}` : ''}`,
        }))}) : null;
        const targetListField = input('targetList', 'Zielliste', '', 'select', {choices: []});
        const listControl = targetListField.querySelector('select');
        const templateControl = template?.querySelector('select');
        const targetGroup = element('div');
        const payload = {action: 'copy-item'};
        editDialog('Artikel in andere Liste kopieren', [...(template ? [template] : []), targetListField, targetGroup], payload,
            {key, message: 'Artikel kopiert.', selectResult: false});
        const submit = editorForm.querySelector('button[type=submit]');
        let version = 0;
        async function loadGroups() {
            const id = listControl.value;
            const token = ++version;
            targetGroup.replaceChildren(element('p', 'Zielgruppen werden geladen …', 'hint'));
            submit.disabled = true;
            try {
                const {list: target} = await request({list: id});
                if (token !== version || !targetGroup.isConnected || !editor.open) return;
                const choices = [...target.categories, {id: '', name: `Neue Gruppe „${groupName}“`}];
                const matching = target.categories.find(entry => entry.name.trim().toLocaleLowerCase('de') === groupName.trim().toLocaleLowerCase('de'));
                const field = input('targetCategory', 'Zielgruppe', matching?.id ?? (target.categories[0]?.id ?? ''), 'select',
                    {choices, required: false});
                targetGroup.replaceChildren(field);
                submit.disabled = false;
            } catch (error) {
                if (token === version && targetGroup.isConnected) {
                    targetGroup.replaceChildren(element('p', error.message, 'feedback'));
                }
            }
        }
        function selectTemplate() {
            const source = sources[Number(templateControl?.value ?? 0)];
            payload.list = source.list;
            payload.item = source.item;
            const previous = listControl.value;
            const targets = lists.filter(entry => entry.id !== source.list);
            listControl.replaceChildren(...targets.map(entry => {
                const option = element('option', entry.name);
                option.value = entry.id;
                return option;
            }));
            if (targets.some(entry => entry.id === previous)) listControl.value = previous;
            loadGroups();
        }
        listControl.addEventListener('change', loadGroups);
        templateControl?.addEventListener('change', selectTemplate);
        selectTemplate();
    }

    function itemMenu(row, group, item) {
        const deleteItem = () => {
            if (busy || !window.confirm(`Artikel „${item.name}“ löschen?`)) return;
            if (itemActions.open) itemActions.close();
            save({action: 'delete-item', list: list.id, item: item.id},
                {key: `add-${group.id}`, message: 'Artikel gelöscht.'});
        };
        const openEditor = operation => {
            itemActions.close();
            operation();
        };
        const show = () => {
            if (busy || itemActions.open) return;
            itemActions.querySelector('h2').textContent = item.name;
            itemActions.querySelector('.packing-actions').replaceChildren(
                button('Bearbeiten', () => openEditor(() => editItem(group, item))),
                button('Verschieben', () => openEditor(() => moveItem(group, item)), {disabled: list.categories.length < 2}),
                button('Kopieren', () => openEditor(() => copyEntry(group, item)), {disabled: lists.length < 2}),
                button('Löschen', deleteItem));
            itemActions.showModal();
        };
        let timer;
        let start;
        let openedAt = -Infinity;
        const cancel = () => {
            window.clearTimeout(timer);
            start = null;
        };
        row.addEventListener('pointerdown', event => {
            openedAt = -Infinity;
            if (busy || !event.isPrimary || event.pointerType !== 'touch' || event.target.closest('button')) return;
            start = event;
            timer = window.setTimeout(() => {
                if (!row.isConnected || busy) return;
                openedAt = performance.now();
                show();
            }, 550);
        });
        row.addEventListener('pointermove', event => {
            if (start && (Math.abs(event.clientX - start.clientX) > 10 || Math.abs(event.clientY - start.clientY) > 10)) cancel();
        });
        for (const type of ['pointerup', 'pointercancel', 'pointerleave']) row.addEventListener(type, cancel);
        row.addEventListener('contextmenu', event => {
            event.preventDefault();
            cancel();
            openedAt = performance.now();
            show();
        });
        row.addEventListener('click', event => {
            if (event.detail > 0 && performance.now() - openedAt < 1200) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);
        if (showItemButtons) {
            const edit = button('✎', () => editItem(group, item),
                {label: `${item.name} bearbeiten`, key: `menu-${item.id}`});
            const remove = button('×', deleteItem, {label: `${item.name} löschen`});
            edit.classList.add('item-menu-trigger');
            remove.classList.add('item-menu-trigger');
            edit.title = 'Bearbeiten';
            remove.title = 'Löschen';
            const icons = element('div', undefined, 'item-icon-actions');
            const more = button('⋯', show, {label: `Weitere Aktionen für ${item.name}`});
            more.classList.add('item-menu-trigger');
            more.setAttribute('aria-haspopup', 'dialog');
            icons.append(edit, remove, more);
            return icons;
        }
        const trigger = button('⋯', show, {label: `Aktionen für ${item.name}`, key: `menu-${item.id}`});
        trigger.classList.add('item-menu-trigger');
        trigger.setAttribute('aria-haspopup', 'dialog');
        return trigger;
    }

    function remove(text, payload, key) {
        if (!busy && window.confirm(text)) save(payload, {key, message: 'Gelöscht.'});
    }

    function ordering(row, scope, id, index, length, name, payload) {
        row.dataset.sortScope = scope;
        row.dataset.sortId = id;
        const move = (direction, key, target) => save({...payload, direction, target}, {key, selectResult: false});
        const compact = scope === 'lists';
        const grip = element('span', '⠿', 'packing-grip');
        const key = `sort-${id}`;
        if (compact) {
            grip.tabIndex = length > 1 ? 0 : -1;
            grip.dataset.focus = key;
            grip.setAttribute('role', 'group');
            grip.setAttribute('aria-label', `${name} mit Pfeil nach oben oder unten sortieren`);
            grip.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
            grip.addEventListener('keydown', event => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                const up = event.key === 'ArrowUp';
                if (up ? index > 0 : index < length - 1) move(up ? 'up' : 'down', key);
            });
        } else {
            grip.setAttribute('aria-hidden', 'true');
        }
        grip.title = 'Zum Sortieren ziehen';
        grip.addEventListener('pointerdown', event => {
            if (busy || !event.isPrimary || event.button !== 0 || length < 2) return;
            event.preventDefault();
            grip.setPointerCapture(event.pointerId);
            let targetRow;
            let position;
            let pointer = event;
            let frame;
            const updateTarget = () => {
                const candidate = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('[data-sort-scope]');
                targetRow?.removeAttribute('data-drop');
                targetRow = candidate?.dataset.sortScope === scope && candidate !== row ? candidate : null;
                if (targetRow) {
                    const bounds = targetRow.getBoundingClientRect();
                    position = pointer.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
                    targetRow.dataset.drop = position;
                }
            };
            const scroll = () => {
                if (!compact) return;
                const bounds = listElement.getBoundingClientRect();
                const {clientX: x, clientY: y} = pointer;
                if (x >= bounds.left && x <= bounds.right && y >= bounds.top - 10 && y <= bounds.bottom + 10) {
                    const delta = y < bounds.top + 16 ? -7 : y > bounds.bottom - 16 ? 7 : 0;
                    if (delta) {
                        listElement.scrollTop += delta;
                        updateTarget();
                    }
                }
                frame = requestAnimationFrame(scroll);
            };
            const track = current => {
                pointer = current;
                updateTarget();
            };
            if (compact) frame = requestAnimationFrame(scroll);
            const end = pointer => {
                cancelAnimationFrame(frame);
                grip.removeEventListener('pointermove', track);
                grip.removeEventListener('pointerup', end);
                grip.removeEventListener('pointercancel', end);
                grip.removeEventListener('lostpointercapture', end);
                targetRow?.removeAttribute('data-drop');
                if (pointer.type === 'pointerup' && targetRow) move(position, compact ? key : `up-${id}`, targetRow.dataset.sortId);
            };
            grip.addEventListener('pointermove', track);
            grip.addEventListener('pointerup', end);
            grip.addEventListener('pointercancel', end);
            grip.addEventListener('lostpointercapture', end);
        });
        if (compact) return grip;
        return actions(grip,
            button('↑', () => move('up', `up-${id}`), {label: `${name} nach oben`, key: `up-${id}`, disabled: index === 0}),
            button('↓', () => move('down', `down-${id}`), {label: `${name} nach unten`, key: `down-${id}`, disabled: index === length - 1}));
    }

    function renderOverview() {
        listElement.replaceChildren();
        newList.hidden = offline;
        if (refreshOverview) refreshOverview.hidden = offline;
        allItems.hidden = offline;
        allExports.hidden = offline || lists.length === 0;
        emptyOverview.hidden = lists.length > 0;
        emptyOverview.textContent = offline
            ? 'Noch keine Liste offline verfügbar. Öffne eine Liste, wenn du online bist.'
            : 'Erstelle eine Liste oder importiere eine vorhandene Datei über das Hauptmenü.';
        for (const [index, entry] of lists.entries()) {
            const row = element('li', undefined, 'packing-list-entry');
            const chooser = button(entry.name, () => select(entry.id));
            chooser.title = entry.name;
            row.append(chooser);
            if (!offline) row.append(ordering(row, 'lists', entry.id, index, lists.length, entry.name, {action: 'move-list', list: entry.id}));
            listElement.append(row);
        }
    }

    function exportMenu(id) {
        const menu = element('details', undefined, 'export-menu');
        const summary = element('summary', 'Export');
        summary.setAttribute('aria-label', 'Liste exportieren');
        menu.append(summary,
            actions(button('JSON', () => download('json', id)), button('CSV', () => download('csv', id))));
        return menu;
    }

    function groupShell(group, count) {
        const key = `${list.id}:${group.id}`;
        const section = element('section', undefined, 'packing-group');
        const header = element('div', undefined, 'packing-group-header');
        const title = element('h3');
        const body = element('div', undefined, 'packing-group-body');
        body.id = `group-${group.id}`;
        body.hidden = collapsedGroups.has(key);
        const toggle = button('', () => {
            body.hidden = !body.hidden;
            if (body.hidden) collapsedGroups.add(key);
            else collapsedGroups.delete(key);
            sync();
        });
        toggle.classList.add('group-toggle');
        toggle.setAttribute('aria-controls', body.id);
        const marker = element('span', '', 'group-chevron');
        marker.setAttribute('aria-hidden', 'true');
        toggle.append(marker, element('span', group.name));
        if (count) toggle.append(element('small', count, 'group-count'));
        function sync() {
            toggle.setAttribute('aria-expanded', String(!body.hidden));
            marker.textContent = body.hidden ? '▸' : '▾';
        }
        sync();
        title.append(toggle);
        header.append(title);
        section.append(header, body);
        return {section, header, body};
    }

    function renderGroup(group, index) {
        const count = group.items.filter(item => !item.packed).length;
        const {section, header, body} = groupShell(group, `${count} offen`);
        const add = button('+ Artikel', () => {
            if (body.hidden) header.querySelector('.group-toggle').click();
            editItem(group);
        }, {label: `Artikel zu ${group.name} hinzufügen`, key: `add-${group.id}`});
        if (!offline) header.append(add);
        if (!isPackingMode()) {
            if (list.categories.length > 1) {
                header.after(ordering(section, 'groups', group.id, index, list.categories.length, group.name,
                    {action: 'move-category', list: list.id, category: group.id}));
            }
            body.append(actions(
                button('Gruppe umbenennen', () => editName('Gruppe umbenennen', group.name,
                    {action: 'rename-category', list: list.id, category: group.id}, {key: `rename-${group.id}`}),
                {key: `rename-${group.id}`}),
                button('Gruppe kopieren', () => copyEntry(group),
                    {disabled: lists.length < 2, key: `copy-${group.id}`}),
                button('Gruppe löschen', () => remove(`Gruppe „${group.name}“ mit allen Artikeln löschen?`,
                    {action: 'delete-category', list: list.id, category: group.id}))));
        }
        const items = element('ul', undefined, 'packing-items');
        const visible = isPackingMode() && openOnly ? group.items.filter(showAsOpen) : group.items;
        if (group.items.length === 0 && (!isPackingMode() || !openOnly)) {
            body.append(element('p', 'Keine Artikel.', 'hint'));
        }
        for (const item of visible) {
            const row = element('li', undefined, 'packing-item');
            const title = element('strong', item.name);
            const content = element('div', undefined, 'packing-item-content');
            const label = element(isPackingMode() ? 'label' : 'div', undefined, 'packing-check');
            if (isPackingMode()) {
                const checkbox = element('input');
                checkbox.type = 'checkbox';
                checkbox.checked = item.packed;
                if (openOnly && item.packed) checkbox.title = 'Erneut antippen, um das Häkchen rückgängig zu machen';
                const key = `pack-${item.id}`;
                checkbox.dataset.focus = key;
                checkbox.addEventListener('change', async () => {
                    const packed = checkbox.checked;
                    checkbox.checked = item.packed;
                    if (busy) return;
                    checkbox.disabled = true;
                    try {
                        await setPacked(item, packed, key);
                    } finally {
                        checkbox.disabled = false;
                    }
                });
                label.append(checkbox);
            }
            label.append(title);
            if (item.quantity > 1) label.append(element('span', `× ${item.quantity}`, 'packing-quantity'));
            content.append(label);
            if (item.note) content.append(element('p', item.note, 'packing-note'));
            row.append(content);
            if (!offline) row.append(itemMenu(row, group, item));
            items.append(row);
        }
        if (visible.length) body.append(items);
        return section;
    }

    function renderAllItems() {
        if (!list.categories.some(group => group.items.length)) {
            detailElement.append(element('p', 'Deine Listen enthalten noch keine Artikel.', 'hint'));
        }
        for (const group of list.categories) {
            const {section, body} = groupShell(group, '');
            const rows = element('ul', undefined, 'packing-items');
            for (const [index, item] of group.items.entries()) {
                const row = element('li', undefined, 'catalog-row');
                const details = element('details', undefined, 'catalog-item');
                details.append(element('summary', item.name));
                const sources = element('ul', undefined, 'catalog-sources');
                for (const source of item.sources) {
                    const occurrence = element('li');
                    const name = `${source.name}${source.quantity > 1 ? ` × ${source.quantity}` : ''}`;
                    occurrence.append(button(name, () => {
                        preferMode('pack');
                        select(source.list);
                    }));
                    if (source.note) occurrence.append(element('p', source.note, 'packing-note'));
                    sources.append(occurrence);
                }
                details.append(sources);
                const key = `catalog-copy-${group.id}-${index}`;
                row.append(details, button('In Liste', () => copyItem(group.name, item.sources, key),
                    {label: `${item.name} in eine Liste kopieren`, key, disabled: lists.length < 2}));
                rows.append(row);
            }
            body.append(rows);
            detailElement.append(section);
        }
    }

    const reportDialog = document.querySelector('#duplicates-dialog');
    const reportStatus = document.querySelector('#duplicates-status');
    const reportResults = document.querySelector('#duplicates-results');
    let reportVersion = 0;

    async function showDuplicateReport() {
        const token = ++reportVersion;
        reportResults.replaceChildren();
        reportStatus.textContent = 'Dubletten werden gesucht …';
        reportDialog.showModal();
        try {
            const {duplicates} = await request({report: 'duplicates'});
            if (!reportDialog.open || token !== reportVersion) return;
            reportStatus.textContent = duplicates.length ? '' : 'Keine Artikel in mehreren Gruppen gefunden.';
            for (const entry of duplicates) {
                const row = element('li');
                const locations = element('ul');
                for (const source of entry.sources) {
                    const place = element('li');
                    place.append(button(`${source.listName} · ${source.category}`, () => {
                        reportDialog.close();
                        select(source.list);
                    }));
                    locations.append(place);
                }
                row.append(element('strong', entry.name), locations);
                reportResults.append(row);
            }
        } catch (error) {
            if (reportDialog.open && token === reportVersion) reportStatus.textContent = error.message;
        }
    }

    function duplicateSummary() {
        if (!list.duplicates?.length) return;
        const details = element('details', undefined, 'duplicate-summary');
        details.append(element('summary', `Dubletten (${list.duplicates.length})`));
        const rows = element('ul');
        for (const entries of list.duplicates) {
            const names = entries.map(entry => entry.category).join(', ');
            rows.append(element('li', `${entries[0].name} · ${names}`));
        }
        details.append(rows);
        detailElement.append(details);
    }

    function renderDetail() {
        detailElement.replaceChildren();
        if (!list) return;
        const title = element('h1', list.name);
        title.id = 'list-heading';
        title.tabIndex = -1;
        const heading = element('div', undefined, 'packing-detail-heading');
        heading.append(title);
        if (!offline) {
            const refreshButton = button('↻', refreshNow, {label: 'Aktualisieren', key: 'refresh-list'});
            refreshButton.title = 'Aktualisieren';
            const tools = actions(refreshButton);
            tools.classList.add('packing-heading-tools');
            if (list.id !== 'all') tools.append(exportMenu(list.id));
            heading.append(tools);
        }
        detailElement.append(heading);
        if (list.id === 'all') {
            renderAllItems();
            return;
        }
        const pack = button('Packen', () => switchMode('pack'), {key: 'mode-pack'});
        const edit = button('Bearbeiten', () => switchMode('edit'), {key: 'mode-edit'});
        pack.setAttribute('aria-pressed', isPackingMode());
        edit.setAttribute('aria-pressed', !isPackingMode());
        const itemTools = button('Aktionen', () => {
            showItemButtons = !showItemButtons;
            rememberPackingOptions();
            renderDetail();
            focus('item-tools');
        }, {key: 'item-tools', label: 'Artikelaktionen'});
        itemTools.setAttribute('aria-pressed', showItemButtons);
        const modeBar = actions(pack, edit, itemTools);
        modeBar.classList.add('packing-mode-bar');
        if (!offline) detailElement.append(modeBar);
        if (!isPackingMode()) {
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
            const filter = button(openOnly ? 'Alle anzeigen' : 'Nur offene', () => {
                openOnly = !openOnly;
                rememberPackingOptions();
                renderDetail();
                focus('filter');
            }, {key: 'filter', label: openOnly ? 'Alle anzeigen' : 'Nur offene anzeigen'});
            const progressRow = element('div', undefined, 'packing-progress');
            progressRow.append(progress, element('span', label));
            const packingBar = actions(filter);
            if (!offline) packingBar.append(button('Zurücksetzen', () => {
                    if (window.confirm('Alle Häkchen dieser Liste zurücksetzen?')) {
                        save({action: 'reset-list', list: list.id}, {key: 'reset', message: 'Häkchen zurückgesetzt.'});
                    }
                }, {disabled: packed === 0, key: 'reset', label: 'Häkchen zurücksetzen'}));
            packingBar.classList.add('packing-filter-bar');
            detailElement.append(progressRow, packingBar);
        }
        duplicateSummary();
        if (!list.categories.length) detailElement.append(element('p', 'Diese Liste enthält noch keine Gruppen.', 'hint'));
        const filtering = isPackingMode() && openOnly;
        const visibleGroups = list.categories.map((group, index) => ({group, index}))
            .filter(({group}) => !filtering || group.items.some(showAsOpen));
        visibleGroups.forEach(({group, index}) => detailElement.append(renderGroup(group, index)));
        if (filtering && list.categories.length && !visibleGroups.length) {
            detailElement.append(element('p', 'Keine offenen Artikel.', 'hint'));
        }
    }

    function switchMode(next) {
        preferMode(next);
        render();
        focus(`mode-${next}`);
    }

    function render(ready = true) {
        overviewElement.classList.toggle('offline-view', offline);
        overviewElement.hidden = !ready || list !== null;
        detailElement.hidden = !ready || list === null;
        if (ready && !list) openOverview.setAttribute('aria-current', 'page');
        else openOverview.removeAttribute('aria-current');
        if (!list) renderOverview();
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
                        items.append(element('li', `${item.name}${item.quantity > 1 ? ` × ${item.quantity}` : ''}${item.packed ? ' · gepackt' : ''}`));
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

    editorForm.addEventListener('invalid', event => {
        const details = event.target.closest('details');
        if (details) details.open = true;
    }, true);
    editorForm.addEventListener('input', clearConflicts);
    editorForm.addEventListener('submit', event => {
        event.preventDefault();
        clearConflicts();
        const fields = Object.fromEntries(new FormData(editorForm));
        delete fields.template;
        if (fields.targetCategory === '') fields.targetCategory = null;
        if ('quantity' in fields) fields.quantity = fields.quantity === '' ? 1 : Number(fields.quantity);
        save({...editorAction.payload, ...fields}, {...editorAction.options, dialog: editor});
    });
    for (const dialog of [editor, importDialog]) {
        dialog.querySelector('[data-close]').addEventListener('click', () => { if (!busy) dialog.close(); });
        dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    }
    document.querySelector('#duplicate-report').addEventListener('click', showDuplicateReport);
    openOverview.addEventListener('click', () => select(overviewId));
    if (settings && hideDelayField) {
        openSettings?.addEventListener('click', () => {
            hideDelayField.value = String(hideDelay);
            settings.showModal();
        });
        hideDelayField.addEventListener('change', () => changeHideDelay(Number(hideDelayField.value)));
    }
    const refreshOverview = document.querySelector('#refresh-overview');
    refreshOverview?.addEventListener('click', refreshNow);
    detailElement.addEventListener('pointerdown', event => activePointers.add(event.pointerId));
    for (const kind of ['pointerup', 'pointercancel']) {
        window.addEventListener(kind, event => activePointers.delete(event.pointerId), true);
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) activePointers.clear();
        else pollList();
    });
    window.setInterval(pollList, 10000);
    allItems.addEventListener('click', () => select('all'));
    newList.addEventListener('click', () => editName('Neue Liste', '',
        {action: 'create-list'}, {edit: true}));
    startImport.addEventListener('click', () => {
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
        setBusy(true);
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
            if (token === generation) setBusy(false);
        }
    });
    confirmImport.addEventListener('click', () => {
        if (pendingImport && !busy) save({action: 'import', ...pendingImport}, {dialog: importDialog, message: 'Listen importiert.'});
    });
    allExports.querySelectorAll('[data-export]').forEach(control => {
        control.addEventListener('click', () => download(control.dataset.export));
    });

    return {
        open(username, focusHeading = false, access = {}) {
            const sameUser = owner === username;
            const returningOnline = sameUser && offline && !access.offline;
            if (sameUser && offline === Boolean(access.offline) && cacheEnabled === Boolean(access.cache)) {
                if (access.csrf) csrf = access.csrf;
                synchronize();
                return;
            }
            if (!sameUser) this.reset();
            else {
                generation++;
                window.clearTimeout(waitingTimer);
                waitingTimer = undefined;
                setBusy(false);
            }
            owner = username;
            if (!sameUser) restorePackingOptions();
            offline = Boolean(access.offline);
            cacheEnabled = Boolean(access.cache);
            if (access.csrf) csrf = access.csrf;
            if (offline) {
                for (const dialog of [editor, importDialog, itemActions, reportDialog]) if (dialog.open) dialog.close();
            }
            // Keep the user's online view if it wasn't available while disconnected.
            const id = returningOnline && !list ? lastView() : (list?.id ?? lastView());
            select(id, focusHeading);
        },
        retrySync: synchronize,
        reset() {
            generation++;
            owner = null;
            offline = false;
            cacheEnabled = false;
            clearWaitingNotice();
            recentChecks.forEach((_, id) => clearRecentCheck(id));
            syncMessage = '';
            syncStatus.textContent = '';
            syncStatus.hidden = true;
            setBusy(false);
            csrf = '';
            lists = [];
            list = null;
            preferredMode = 'pack';
            openOnly = false;
            showItemButtons = false;
            hideDelay = defaultHideDelay;
            status.textContent = '';
            if (settings?.open) settings.close();
            for (const dialog of [editor, importDialog, itemActions, reportDialog]) if (dialog.open) dialog.close();
            editorFields.replaceChildren();
            collapsedGroups.clear();
            clearConflicts();
            reportVersion++;
            reportResults.replaceChildren();
            editorAction = null;
            importForm.reset();
            clearPreview();
            render(false);
        },
    };
})();
