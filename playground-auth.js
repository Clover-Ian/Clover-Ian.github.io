/*
 * IYS Playground account gate.
 * The games themselves are only loaded after a real Supabase Auth session is
 * present. The page starts locked in HTML, so invites and game links cannot
 * bypass the gate while the account check is still running.
 */
(() => {
    'use strict';

    const body = document.body;
    const gate = document.getElementById('pg-auth-gate');
    const statusEl = document.getElementById('pg-auth-status');
    const actions = document.getElementById('pg-auth-actions');
    const signInLink = document.getElementById('pg-auth-signin');
    const signUpLink = document.getElementById('pg-auth-signup');
    const retryButton = document.getElementById('pg-auth-retry');
    const account = document.getElementById('pg-account');
    const accountName = document.getElementById('pg-account-name');
    const signOutButton = document.getElementById('pg-account-signout');
    const client = window.iysSupabase;

    const GAME_SCRIPTS = [
        'playground-rooms.js?v=20261229e',
        'playground.js?v=20261229e',
    ];

    let ready = false;
    let loading = null;
    let reloading = false;

    function returnPath() {
        const file = window.location.pathname.split('/').pop() || 'IYS Playground.html';
        return file + window.location.search + window.location.hash;
    }

    function setGate(options = {}) {
        const { message = '', showActions = false, showRetry = false, title = 'Sign in to play.' } = options;
        body.classList.add('pg-auth-locked');
        gate.hidden = false;
        document.getElementById('pg-auth-title').textContent = title;
        statusEl.textContent = message;
        actions.hidden = !showActions;
        retryButton.hidden = !showRetry;
        retryButton.textContent = 'Try again';
        retryButton.disabled = false;
    }

    function showSignedOut() {
        setGate({
            message: 'You are signed out. Sign in or create an IYS account to play.',
            showActions: true,
        });
        actions.hidden = false;
    }

    function showCheckProblem() {
        setGate({
            message: "We couldn't check your IYS account. Check your connection, then try again.",
            showActions: true,
            showRetry: true,
        });
    }

    function showLoadProblem() {
        setGate({
            message: "Your account is signed in, but the games couldn't load. Check your connection, then reload.",
            showRetry: true,
        });
        retryButton.textContent = 'Reload Playground';
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.async = false;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Could not load ${src}`));
            document.body.append(script);
        });
    }

    function loadGames() {
        if (!loading) {
            loading = (async () => {
                for (const src of GAME_SCRIPTS) await loadScript(src);
                if (!window.IYSPlayground) throw new Error('Playground did not start.');
            })().catch((error) => {
                loading = null;
                throw error;
            });
        }
        return loading;
    }

    function withTimeout(promise, ms) {
        return Promise.race([
            promise,
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out checking the account.')), ms)),
        ]);
    }

    function nameFor(user) {
        const display = String(user?.user_metadata?.display_name || '').trim();
        return display || String(user?.email || '').trim() || 'IYS account';
    }

    function showAccount(user) {
        const name = nameFor(user);
        accountName.textContent = name;
        accountName.title = user?.email || name;
        signOutButton.setAttribute('aria-label', `Sign out of ${name}`);
        account.hidden = false;
    }

    async function unlock(session) {
        const user = session?.user;
        if (!user) {
            showSignedOut();
            return;
        }

        setGate({ message: 'Opening your games…' });
        try {
            await loadGames();
        } catch (error) {
            console.error('[playground] Unable to load the games.', error);
            showLoadProblem();
            return;
        }

        // A sign-out can happen in another tab while the game scripts load.
        try {
            const latest = await withTimeout(client.auth.getSession(), 8000);
            if (!latest?.data?.session?.user) {
                showSignedOut();
                return;
            }
            showAccount(latest.data.session.user);
        } catch (error) {
            console.error('[playground] Could not confirm the account after loading.', error);
            showCheckProblem();
            return;
        }

        ready = true;
        gate.hidden = true;
        body.classList.remove('pg-auth-locked');
    }

    async function checkAccount() {
        if (!client) {
            console.error('[playground] Supabase Auth is unavailable.');
            showCheckProblem();
            return;
        }
        try {
            const { data, error } = await withTimeout(client.auth.getSession(), 12000);
            if (error) throw error;
            if (data?.session?.user) {
                await unlock(data.session);
                return;
            }
            showSignedOut();
        } catch (error) {
            console.error('[playground] Account check failed.', error);
            showCheckProblem();
        }
    }

    function wireSignOut() {
        signOutButton.addEventListener('click', async () => {
            if (reloading) return;
            reloading = true;
            signOutButton.disabled = true;
            signOutButton.textContent = 'Signing out…';
            try { await client.auth.signOut({ scope: 'local' }); } catch { /* local storage is still cleared */ }
            try {
                localStorage.removeItem('iys.account.cache');
                sessionStorage.removeItem('iys.nav.synced');
            } catch { /* storage can be unavailable */ }
            try { account.hidden = true; } catch { /* page is leaving */ }
            window.location.reload();
        });
    }

    function wireGateLinks() {
        const here = returnPath();
        const next = `?next=${encodeURIComponent(here)}`;
        signInLink.href = `IYS Account Sign In.html${next}`;
        signUpLink.href = `IYS Account Sign Up.html${next}`;
        retryButton.addEventListener('click', () => window.location.reload());
    }

    function preserveLockedStyles() {
        // The HTML starts locked. This guarantees that even if a cached page or
        // an early invite link is parsed first, no game is visible before the
        // session check finishes.
        if (!ready) body.classList.add('pg-auth-locked');
    }

    preserveLockedStyles();
    wireGateLinks();
    wireSignOut();

    if (client?.auth?.onAuthStateChange) {
        try {
            client.auth.onAuthStateChange((event) => {
                if (event === 'SIGNED_OUT' && ready && !reloading) {
                    reloading = true;
                    window.location.reload();
                }
            });
        } catch { /* the initial session check still gates the page */ }
    }

    checkAccount();
})();
