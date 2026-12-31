'use strict';

window.packlisteOffline = (() => {
    const scope = new URL('./', location.href).pathname;
    const stores = ['device', 'lists', 'changes'];
    let database;
    let flushing;

    function result(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function transact(mode, operation) {
        if (!database) {
            const opening = indexedDB.open(`packliste-offline:${scope}`, 1);
            opening.onupgradeneeded = () => stores.forEach(name => opening.result.createObjectStore(name));
            database = result(opening).catch(error => {
                database = null;
                throw error;
            });
        }
        const db = await database;
        const tx = db.transaction(stores, mode);
        const done = new Promise((resolve, reject) => {
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error ?? new Error('Lokaler Speicher konnte nicht aktualisiert werden.'));
        });
        const tables = Object.fromEntries(stores.map(name => [name, tx.objectStore(name)]));
        try {
            const [value] = await Promise.all([operation(tables), done]);
            return value;
        } catch (error) {
            try { tx.abort(); } catch { /* The transaction has already ended. */ }
            throw error;
        }
    }

    async function own(mode, user, operation) {
        return transact(mode, async tables => {
            const device = await result(tables.device.get('active'));
            if (!device?.enabled || device.user !== user) throw new Error('Offline-Speicher ist für diese Anmeldung nicht verfügbar.');
            return operation(tables);
        });
    }

    function itemIn(list, id) {
        for (const group of list.categories) {
            const item = group.items.find(entry => entry.id === id);
            if (item) return item;
        }
        return null;
    }

    return {
        async configure(user, enabled) {
            return transact('readwrite', async tables => {
                const previous = await result(tables.device.get('active'));
                if (user && previous?.user !== user) {
                    tables.lists.clear();
                    tables.changes.clear();
                }
                const dropped = user && user !== previous?.user ? 0 : (previous?.dropped ?? 0);
                tables.device.put({user: user ?? previous?.user ?? null, enabled: Boolean(user && enabled), dropped}, 'active');
                return Boolean(user && enabled);
            });
        },

        async forget(user) {
            return transact('readwrite', async tables => {
                const device = await result(tables.device.get('active'));
                if (device?.user !== user) return;
                stores.forEach(name => tables[name].clear());
            });
        },

        async activeUser() {
            const device = await transact('readonly', tables => result(tables.device.get('active')));
            return device?.enabled ? device.user : null;
        },

        async deviceUser() {
            const device = await transact('readonly', tables => result(tables.device.get('active')));
            return device?.user ?? null;
        },

        async saved(user) {
            return own('readonly', user, tables => result(tables.lists.getAll()));
        },

        async saveList(user, list) {
            return own('readwrite', user, async tables => {
                const cached = await result(tables.lists.get(list.id));
                if (cached && Number(cached.revision) > Number(list.revision)) return cached;
                for (const pending of await result(tables.changes.getAll())) {
                    if (pending.list === list.id) {
                        const item = itemIn(list, pending.item);
                        if (item) item.packed = pending.packed;
                    }
                }
                tables.lists.put(list, list.id);
                return list;
            });
        },

        async prune(user, ids) {
            return own('readwrite', user, async tables => {
                const keys = await result(tables.lists.getAllKeys());
                for (const id of keys) {
                    if (!ids.has(id)) tables.lists.delete(id);
                }
            });
        },

        async queue(user, listId, itemId, packed) {
            return own('readwrite', user, async tables => {
                const list = await result(tables.lists.get(listId));
                const item = list && itemIn(list, itemId);
                if (!item) throw new Error('Diese Liste ist noch nicht auf diesem Gerät gespeichert.');
                const change = {list: listId, item: itemId, packed, version: crypto.randomUUID()};
                item.packed = packed;
                tables.lists.put(list, listId);
                tables.changes.put(change, itemId);
                return list;
            });
        },

        async pending(user) {
            return transact('readonly', async tables => {
                const device = await result(tables.device.get('active'));
                return device?.user === user ? result(tables.changes.count()) : 0;
            });
        },

        async syncStatus(user) {
            return own('readonly', user, async tables => {
                const device = await result(tables.device.get('active'));
                return {pending: await result(tables.changes.count()), dropped: device.dropped ?? 0};
            });
        },

        async dismissNotices(user) {
            return own('readwrite', user, async tables => {
                const device = await result(tables.device.get('active'));
                tables.device.put({...device, dropped: 0}, 'active');
            });
        },

        async sync(user, send) {
            if (flushing) return flushing;
            async function drain() {
                let dropped = 0;
                for (;;) {
                    const changes = await own('readonly', user, tables => result(tables.changes.getAll()));
                    if (!changes.length) return dropped;
                    for (const change of changes) {
                        let missing = false;
                        try {
                            await send(change);
                        } catch (error) {
                            if (error.status !== 404) throw error;
                            missing = true;
                        }
                        await own('readwrite', user, async tables => {
                            const queued = await result(tables.changes.get(change.item));
                            if (queued?.version !== change.version) return;
                            tables.changes.delete(change.item);
                            if (missing) {
                                const device = await result(tables.device.get('active'));
                                tables.device.put({...device, dropped: (device.dropped ?? 0) + 1}, 'active');
                                dropped++;
                            }
                        });
                    }
                }
            }
            // Serialize sync across windows so an older value cannot overtake a newer one.
            flushing = navigator.locks ? navigator.locks.request(`packliste-offline:${scope}`, drain) : drain();
            try {
                return await flushing;
            } finally {
                flushing = null;
            }
        },
    };
})();
