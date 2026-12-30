'use strict';

const setup = document.querySelector('#setup');
const login = document.querySelector('#login');
const workspace = document.querySelector('#workspace');
const statusMessage = document.querySelector('#status');
const logout = document.querySelector('#logout');
const menu = document.querySelector('#main-menu');
const menuPanel = menu.querySelector('.main-menu-panel');
const menuToggle = menu.querySelector('summary');
const adminOpen = document.querySelector('#open-admin');
const passwordOpen = document.querySelector('#open-password');
const passwordDialog = document.querySelector('#password-dialog');
const admin = document.querySelector('#admin');
const accountStatus = document.querySelector('#account-status');
const accountList = document.querySelector('#accounts');
let csrf = '';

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
for (const dialog of [admin, passwordDialog]) {
    dialog.addEventListener('close', () => {
        if (!menu.hidden && document.activeElement === document.body) menuToggle.focus();
    });
}

async function request(payload) {
    const response = await fetch('api/index.php', payload === undefined ? {} : {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf},
        body: JSON.stringify(payload),
    });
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

async function update(message = '', focus = false) {
    const state = await request();
    csrf = state.csrf;
    setup.hidden = !state.setupAvailable;
    login.hidden = state.user !== null || state.setupAvailable;
    workspace.hidden = state.user === null;
    logout.hidden = state.user === null;
    adminOpen.hidden = state.user?.role !== 'admin';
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
        window.packingWorkspace.open(state.user.username, focus);
    } else {
        window.packingWorkspace.reset();
    }
    statusMessage.textContent = message;
    if (focus && !state.user) (state.setupAvailable ? setup : login).querySelector('h1').focus();
}

function bindForm(selector, action, message, focus = false) {
    const form = document.querySelector(selector);
    const feedback = form.querySelector('.feedback');
    const button = form.querySelector('button');
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(form));
        if (action === 'login') fields.remember = form.elements.remember.checked;
        button.disabled = true;
        feedback.textContent = 'Bitte warten …';
        try {
            await request({action, ...fields});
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

bindForm('#setup form', 'setup-admin', 'Administratorkonto angelegt. Du kannst dich jetzt anmelden.', true);
bindForm('#login form', 'login', '', true);
bindForm('#password-form', 'change-password', 'Passwort geändert. Bitte melde dich erneut an.', true);
bindForm('#create-form', 'create-account', 'Konto angelegt.');
logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
        await request({action: 'logout'});
        await update('Du bist abgemeldet.', true);
    } catch (error) {
        statusMessage.textContent = error.message;
    } finally {
        logout.disabled = false;
    }
});
update().catch(error => { statusMessage.textContent = error.message; });
