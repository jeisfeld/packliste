'use strict';

(() => {
    const install = document.querySelector('#install-app');
    const help = document.querySelector('#install-help');
    const standalone = window.matchMedia('(display-mode: standalone)');
    let prompt;
    let installed = false;

    function updateButton() {
        install.hidden = installed || standalone.matches || !window.isSecureContext;
    }

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        prompt = event;
        updateButton();
    });
    window.addEventListener('appinstalled', () => {
        prompt = null;
        installed = true;
        updateButton();
    });
    standalone.addEventListener('change', updateButton);
    install.addEventListener('click', async () => {
        if (!prompt) {
            help.showModal();
            return;
        }
        const available = prompt;
        prompt = null;
        install.disabled = true;
        try {
            await available.prompt();
        } catch {
            help.showModal();
        } finally {
            install.disabled = false;
        }
    });
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./service-worker.js').catch(() => {
            // The browser menu remains available when worker registration fails.
        });
    }
    updateButton();
})();
