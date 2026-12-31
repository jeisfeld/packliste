'use strict';

const setup = document.querySelector('#setup');
const login = document.querySelector('#login');
const workspace = document.querySelector('#workspace');
const statusMessage = document.querySelector('#status');
const logout = document.querySelector('#logout');
const menu = document.querySelector('#main-menu');
const menuPanel = menu.querySelector('.main-menu-panel');
const settingsOpen = document.querySelector('#open-settings');
const menuToggle = menu.querySelector('summary');
const adminOpen = document.querySelector('#open-admin');
const passwordOpen = document.querySelector('#open-password');
const passwordDialog = document.querySelector('#password-dialog');
const admin = document.querySelector('#admin');
const accountStatus = document.querySelector('#account-status');
const accountList = document.querySelector('#accounts');
let csrf = '';
let currentAccount = null;
let disconnected = false;
let recovering = false;
let connectionVersion = 0;
const storage = window.packlisteOffline;
const sessionChannel = typeof BroadcastChannel === 'function'
    ? new BroadcastChannel(`packliste-session:${new URL('./', location.href).pathname}`) : null;

function updateMenu() {
    menu.hidden = !Array.from(menuPanel.querySelectorAll('button')).some(button => !button.hidden);
    if (menu.hidden) menu.open = false;
}

new MutationObserver(updateMenu).observe(menuPanel, {attributes: true, attributeFilter: ['hidden'], subtree: true});
menuPanel.addEventListener('click', event => {
    if (!event.target.closest('button')) return;
    menu.open = false;
    if (!document.querySelector('dialog[open]')) menuToggle.focus();
});
document.addEventListener('click', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
});
menu.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        menuToggle.focus();
        event.preventDefault();
    }
});
adminOpen.addEventListener('click', () => {
    accountStatus.textContent = '';
    admin.showModal();
});
passwordOpen.addEventListener('click', () => passwordDialog.showModal());
for (const dialog of [admin, passwordDialog, document.querySelector('#packing-settings')]) {
    dialog?.addEventListener('close', () => {
        if (!menu.hidden && document.activeElement === document.body) menuToggle.focus();
    });
}

async function request(payload) {
    let response;
    const signal = AbortSignal.timeout(10000);
    try {
        response = await fetch('api/index.php', payload === undefined ? {signal} : {
            method: 'POST',
            headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf},
            body: JSON.stringify(payload),
            signal,
        });
        if ([502, 503, 504].includes(response.status)) throw new Error('Server nicht erreichbar.');
    } catch {
        const error = new Error('Packliste ist gerade nicht erreichbar.');
        error.unavailable = true;
        throw error;
    }
    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error('Packliste ist gerade nicht verfügbar.');
    }
    if (!response.ok) {
        throw new Error(result.error ?? 'Die Anfrage ist fehlgeschlagen.');
    }
    return result;
}

window.packlisteSession = () => request();

async function showOffline() {
    const token = ++connectionVersion;
    const username = await storage.activeUser().catch(() => null);
    if (token !== connectionVersion) return;
    disconnected = true;
    currentAccount = username;
    for (const id of ['logout', 'open-password', 'import-lists', 'duplicate-report', 'open-admin']) {
        document.querySelector(`#${id}`).hidden = true;
    }
    admin.close();
    passwordDialog.close();
    setup.hidden = true;
    login.hidden = true;
    workspace.hidden = !username;
    document.querySelector('#open-overview').hidden = !username;
    if (settingsOpen) settingsOpen.hidden = !username;
    document.querySelector('#identity').textContent = username ? `Angemeldet als ${username}` : '';
    if (username) {
        window.packingWorkspace.open(username, false, {offline: true, cache: true});
        statusMessage.textContent = '';
    } else {
        window.packingWorkspace.reset();
        statusMessage.textContent = 'Offline ist keine Packliste verfügbar. Stelle eine Verbindung her und öffne online eine Liste.';
    }
}

async function recover() {
    if (recovering) return;
    recovering = true;
    try {
        await update();
    } catch (error) {
        if (error.unavailable) await showOffline();
        else statusMessage.textContent = error.message;
    } finally {
        recovering = false;
    }
}

function mayDiscardPending() {
    return storage.pending(currentAccount).catch(() => 0).then(count =>
        !count || window.confirm('Es gibt noch nicht synchronisierte Häkchen. Beim Abmelden werden sie auf diesem Gerät verworfen. Trotzdem fortfahren?'));
}

async function update(message = '', focus = false) {
    const token = ++connectionVersion;
    const state = await request();
    if (token !== connectionVersion) return;
    const username = state.user?.username ?? null;
    const previous = await storage.deviceUser().catch(() => null);
    const pending = previous && (!state.offlineAccess || username !== previous)
        ? await storage.pending(previous).catch(() => 0) : 0;
    const switched = Boolean(previous && username && previous !== username);
    if (token !== connectionVersion) return;
    const cache = await storage.configure(username, state.offlineAccess).catch(() => false);
    if (token !== connectionVersion) return;
    if (switched || (previous && !username && currentAccount)) sessionChannel?.postMessage('changed');
    disconnected = false;
    currentAccount = username;
    csrf = state.csrf;
    setup.hidden = !state.setupAvailable;
    login.hidden = state.user !== null || state.setupAvailable;
    workspace.hidden = state.user === null;
    logout.hidden = state.user === null;
    adminOpen.hidden = state.user?.role !== 'admin';
    if (settingsOpen) settingsOpen.hidden = !username;
    for (const id of ['open-overview', 'open-password', 'import-lists', 'duplicate-report']) {
        document.querySelector(`#${id}`).hidden = state.user === null;
    }
    if (!state.user && passwordDialog.open) passwordDialog.close();
    if (adminOpen.hidden && admin.open) admin.close();
    document.querySelector('#identity').textContent = state.user ? `Angemeldet als ${state.user.username}` : '';
    accountList.replaceChildren();
    for (const account of state.accounts ?? []) {
        const row = document.createElement('li');
        const text = document.createElement('div');
        const name = document.createElement('strong');
        const metadata = document.createElement('span');
        name.textContent = account.username;
        metadata.className = 'metadata';
        metadata.textContent = account.role === 'admin' ? 'Administrator' : (Number(account.active) ? 'Aktiv' : 'Deaktiviert');
        text.append(name, metadata);
        row.append(text);
        if (account.role !== 'admin') {
            const button = document.createElement('button');
            const active = Boolean(Number(account.active));
            button.type = 'button';
            button.className = 'secondary';
            button.dataset.account = account.username;
            button.textContent = active ? 'Deaktivieren' : 'Aktivieren';
            button.setAttribute('aria-label', `${account.username} ${button.textContent.toLowerCase()}`);
            button.addEventListener('click', async () => {
                if (active && !window.confirm(`Konto „${account.username}“ deaktivieren und alle Anmeldungen widerrufen?`)) return;
                button.disabled = true;
                accountStatus.textContent = 'Wird gespeichert …';
                try {
                    await request({action: 'set-active', username: account.username, active: !active});
                    await update();
                    accountStatus.textContent = 'Kontostatus gespeichert.';
                    Array.from(accountList.querySelectorAll('button'))
                        .find(candidate => candidate.dataset.account === account.username)?.focus();
                } catch (error) {
                    accountStatus.textContent = error.message;
                } finally {
                    button.disabled = false;
                }
            });
            row.append(button);
        }
        accountList.append(row);
    }
    if (state.user) {
        window.packingWorkspace.open(username, focus, {cache, csrf});
    } else {
        window.packingWorkspace.reset();
    }
    statusMessage.textContent = pending && switched
        ? 'Beim Kontowechsel wurden nicht synchronisierte Häkchen des vorherigen Kontos auf diesem Gerät verworfen.'
        : message || (pending ? 'Für die Synchronisierung melde dich mit demselben Konto an und wähle „Auf diesem Gerät angemeldet bleiben“.' : '');
    if (focus && !state.user) (state.setupAvailable ? setup : login).querySelector('h1').focus();
}

function bindForm(selector, action, message, focus = false) {
    const form = document.querySelector(selector);
    const feedback = form.querySelector('.feedback');
    const button = form.querySelector('button[type=submit]');
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (action === 'change-password' && !await mayDiscardPending()) return;
        const fields = Object.fromEntries(new FormData(form));
        if (action === 'login') fields.remember = form.elements.remember.checked;
        button.disabled = true;
        feedback.textContent = 'Bitte warten …';
        try {
            await request({action, ...fields});
            if (action === 'change-password') {
                await storage.forget(currentAccount).catch(() => {});
                sessionChannel?.postMessage('changed');
            }
            form.reset();
            feedback.textContent = '';
            await update(action === 'create-account' ? '' : message, focus);
            if (action === 'create-account') feedback.textContent = message;
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    });
}

const loginPassword = document.querySelector('#login-password');
const toggleLoginPassword = document.querySelector('#toggle-login-password');

if (loginPassword && toggleLoginPassword) {
    const setVisible = visible => {
        loginPassword.type = visible ? 'text' : 'password';
        toggleLoginPassword.textContent = visible ? 'Verbergen' : 'Anzeigen';
        toggleLoginPassword.setAttribute('aria-label', visible ? 'Passwort verbergen' : 'Passwort anzeigen');
    };
    toggleLoginPassword.addEventListener('click', () => setVisible(loginPassword.type === 'password'));
    login.querySelector('form').addEventListener('submit', () => setVisible(false));
}

bindForm('#setup form', 'setup-admin', 'Administratorkonto angelegt. Du kannst dich jetzt anmelden.', true);
bindForm('#login form', 'login', '', true);
bindForm('#password-form', 'change-password', 'Passwort geändert. Bitte melde dich erneut an.', true);
bindForm('#create-form', 'create-account', 'Konto angelegt.');
logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
        if (!await mayDiscardPending()) return;
        await request({action: 'logout'});
        await storage.forget(currentAccount).catch(() => {});
        sessionChannel?.postMessage('changed');
        await update('Du bist abgemeldet.', true);
    } catch (error) {
        if (error.unavailable) await showOffline();
        else statusMessage.textContent = error.message;
    } finally {
        logout.disabled = false;
    }
});
window.addEventListener('online', recover);
window.addEventListener('offline', showOffline);
window.addEventListener('packliste:connection-lost', showOffline);
window.addEventListener('packliste:verify-session', recover);
sessionChannel?.addEventListener('message', recover);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recover();
});
window.setInterval(() => {
    if (document.hidden) return;
    if (disconnected) {
        if (navigator.onLine) recover();
    } else {
        window.packingWorkspace.retrySync();
    }
}, 15000);
recover();
