/* IYS website language: local preference → account metadata → device language. */
(() => {
    'use strict';

    const LANGUAGES = [
        { code: 'en', html: 'en', label: 'English' },
        { code: 'zh-Hans', html: 'zh-CN', label: '简体中文' },
        { code: 'zh-Hant', html: 'zh-TW', label: '繁體中文' },
        { code: 'ja', html: 'ja', label: '日本語' },
        { code: 'ko', html: 'ko', label: '한국어' },
        { code: 'de', html: 'de', label: 'Deutsch' },
        { code: 'es', html: 'es', label: 'Español' },
        { code: 'fr', html: 'fr', label: 'Français' },
        { code: 'it', html: 'it', label: 'Italiano' },
        { code: 'pt-BR', html: 'pt-BR', label: 'Português' },
    ];
    const CODES = new Set(LANGUAGES.map((item) => item.code));
    const STORE_KEY = 'iys.website.language';
    const META_KEY = 'website_language';
    const scriptURL = document.currentScript?.src || new URL('site-language.js', location.href).href;
    const baseURL = new URL('.', scriptURL);
    const assetVersion = new URL(scriptURL).searchParams.get('v') || '1';
    const SKIP_SELECTOR = 'script, style, noscript, code, kbd, pre, .notranslate';
    const ATTRIBUTES = ['placeholder', 'aria-label', 'title', 'alt'];

    let currentCode = 'en';
    let dict = {};
    let dictCode = 'en';
    let dictPromise = null;
    let pendingCode = null;
    let observer = null;
    let started = false;
    const textOriginals = new WeakMap();
    const attributeOriginals = new WeakMap();
    const originalTitle = document.title;

    function normalize(text) {
        return String(text || '').replace(/\s+/g, ' ').trim();
    }

    function isSupported(code) {
        return CODES.has(code);
    }

    function canonicalPreference(raw) {
        if (raw === 'auto' || raw === 'system' || raw === 'follow-system') return 'auto';
        if (!raw) return null;
        const lower = String(raw).toLowerCase().replace(/_/g, '-');
        if (lower === 'en' || lower.startsWith('en-')) return 'en';
        if (lower === 'zh-hans' || lower === 'zh-cn' || lower === 'zh-sg' || lower === 'zh') return 'zh-Hans';
        if (lower === 'zh-hant' || lower === 'zh-tw' || lower === 'zh-hk' || lower === 'zh-mo') return 'zh-Hant';
        if (lower === 'ja' || lower.startsWith('ja-')) return 'ja';
        if (lower === 'ko' || lower.startsWith('ko-')) return 'ko';
        if (lower === 'de' || lower.startsWith('de-')) return 'de';
        if (lower === 'es' || lower.startsWith('es-')) return 'es';
        if (lower === 'fr' || lower.startsWith('fr-')) return 'fr';
        if (lower === 'it' || lower.startsWith('it-')) return 'it';
        if (lower === 'pt-br' || lower === 'pt' || lower.startsWith('pt-')) return 'pt-BR';
        return null;
    }

    function systemLanguage() {
        const tags = Array.isArray(navigator.languages) && navigator.languages.length
            ? navigator.languages
            : [navigator.language || 'en'];
        for (const tag of tags) {
            const matched = canonicalPreference(tag);
            if (matched && matched !== 'auto') return matched;
        }
        return 'en';
    }

    function readPreference() {
        try {
            const raw = localStorage.getItem(STORE_KEY);
            return raw === 'auto' || isSupported(raw) ? raw : 'auto';
        } catch { return 'auto'; }
    }

    function writePreference(pref) {
        try { localStorage.setItem(STORE_KEY, pref); } catch { /* private mode or disabled storage */ }
    }

    function resolvedCode(pref = readPreference()) {
        return pref === 'auto' ? systemLanguage() : (isSupported(pref) ? pref : 'en');
    }

    function languageInfo(code) {
        return LANGUAGES.find((item) => item.code === code) || LANGUAGES[0];
    }

    function preferredLabel(pref) {
        if (pref === 'auto') return 'Follow system';
        return languageInfo(pref).label;
    }

    async function loadDict(code) {
        if (code === 'en') return {};
        if (dictCode === code && dictCode !== 'en') return dict;
        if (dictPromise && pendingCode === code) return dictPromise;
        pendingCode = code;
        dictPromise = fetch(new URL('i18n/' + code + '.json?v=' + encodeURIComponent(assetVersion), baseURL), { cache: 'force-cache' })
            .then((response) => response.ok ? response.json() : {})
            .catch(() => ({}));
        try {
            const data = await dictPromise;
            if (pendingCode === code) { pendingCode = null; dictPromise = null; }
            if (currentCode === code) { dict = data || {}; dictCode = code; }
            return data || {};
        } catch {
            if (pendingCode === code) { pendingCode = null; dictPromise = null; }
            return {};
        }
    }

    function translated(text) {
        if (currentCode === 'en') return text;
        const value = dict[normalize(text)];
        return typeof value === 'string' ? value : text;
    }

    function translateTextNode(node) {
        const raw = textOriginals.has(node) ? textOriginals.get(node) : node.nodeValue;
        if (!textOriginals.has(node)) textOriginals.set(node, raw);
        const value = translated(raw);
        const lead = raw.match(/^\s*/)?.[0] || '';
        const tail = raw.match(/\s*$/)?.[0] || '';
        const next = value === raw ? raw : lead + value.replace(/\s+/g, ' ').trim() + tail;
        if (node.nodeValue !== next) node.nodeValue = next;
    }

    function walkAndTranslate(root) {
        if (!root) return;
        if (root.nodeType === Node.TEXT_NODE) {
            if (root.parentElement && !root.parentElement.closest(SKIP_SELECTOR)) translateTextNode(root);
            return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
        if (root.nodeType === Node.ELEMENT_NODE && root.matches(SKIP_SELECTOR)) return;

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.parentElement || node.parentElement.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            },
        });
        let node;
        while ((node = walker.nextNode())) translateTextNode(node);

        const elements = root.nodeType === Node.ELEMENT_NODE ? [root, ...root.querySelectorAll('*')] : [...root.querySelectorAll('*')];
        for (const el of elements) {
            if (el.closest(SKIP_SELECTOR)) continue;
            let saved = attributeOriginals.get(el);
            if (!saved) { saved = {}; attributeOriginals.set(el, saved); }
            for (const name of ATTRIBUTES) {
                if (!el.hasAttribute(name)) continue;
                if (!(name in saved)) saved[name] = el.getAttribute(name);
                const source = saved[name];
                const value = translated(source);
                if (value !== source) el.setAttribute(name, value);
                else if (el.getAttribute(name) !== source) el.setAttribute(name, source);
            }
            if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type)) {
                if (!('value' in saved)) saved.value = el.value;
                const source = saved.value;
                const value = translated(source);
                if (el.value !== value) el.value = value;
            }
        }
        const nextTitle = translated(originalTitle);
        if (document.title !== nextTitle) document.title = nextTitle;
    }

    function applyCurrentLanguage() {
        const info = languageInfo(currentCode);
        document.documentElement.lang = info.html;
        document.documentElement.dir = 'ltr';
        if (!started) return;
        walkAndTranslate(document.body || document.documentElement);
    }

    function notify(pref) {
        window.dispatchEvent(new CustomEvent('iys-languagechange', {
            detail: { preference: pref, code: resolvedCode(pref) },
        }));
    }

    async function activate(pref) {
        const code = resolvedCode(pref);
        currentCode = code;
        document.documentElement.lang = languageInfo(code).html;
        if (code === 'en') {
            dict = {}; dictCode = 'en';
            applyCurrentLanguage();
            return;
        }
        const data = await loadDict(code);
        if (currentCode !== code) return;
        dict = data || {};
        dictCode = code;
        applyCurrentLanguage();
    }

    function refreshControls() {
        const pref = readPreference();
        document.querySelectorAll('[data-language-select]').forEach((select) => {
            if (select.value !== pref) select.value = pref;
        });
        document.querySelectorAll('[data-language-picker]').forEach((picker) => {
            paintLanguagePicker(picker, pref);
        });
    }

    function paintLanguagePicker(picker, pref = readPreference()) {
        const trigger = picker.querySelector('[data-language-trigger]');
        const label = picker.querySelector('[data-language-current]');
        const options = [...picker.querySelectorAll('[data-language-option]')];

        if (trigger) {
            trigger.setAttribute('aria-expanded', picker.classList.contains('is-open') ? 'true' : 'false');
        }
        options.forEach((option) => {
            const selected = option.dataset.languageOption === pref;
            option.setAttribute('aria-selected', selected ? 'true' : 'false');
            option.classList.toggle('is-selected', selected);
            option.tabIndex = -1;
        });

        if (!label) return;
        if (pref === 'auto') {
            label.textContent = translated('Follow system');
            label.classList.remove('notranslate');
            label.setAttribute('lang', languageInfo(currentCode).html);
        } else {
            label.textContent = languageInfo(pref).label;
            label.classList.add('notranslate');
            label.setAttribute('lang', languageInfo(pref).html);
        }
    }

    function closeLanguagePicker(picker, restoreFocus = false) {
        const trigger = picker.querySelector('[data-language-trigger]');
        const menu = picker.querySelector('[data-language-menu]');
        picker.classList.remove('is-open');
        if (menu) menu.hidden = true;
        if (menu) {
            menu.style.removeProperty('position');
            menu.style.removeProperty('top');
            menu.style.removeProperty('left');
            menu.style.removeProperty('width');
            menu.style.removeProperty('max-height');
        }
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) trigger?.focus();
    }

    function positionLanguagePicker(picker) {
        const trigger = picker.querySelector('[data-language-trigger]');
        const menu = picker.querySelector('[data-language-menu]');
        if (!trigger || !menu) return;

        // Fixed positioning keeps the menu clear of the Settings panel's
        // scroll container, including when the page is phone-width.
        const gap = 8;
        const margin = 12;
        const rect = trigger.getBoundingClientRect();
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
        const width = Math.min(rect.width, viewportWidth - margin * 2);
        const below = viewportHeight - rect.bottom - gap - margin;
        const above = rect.top - gap - margin;
        const openUp = below < 200 && above > below;
        const available = Math.min(420, openUp ? above : below);

        menu.style.position = 'fixed';
        menu.style.left = Math.max(margin, Math.min(rect.left, viewportWidth - width - margin)) + 'px';
        menu.style.width = width + 'px';
        menu.style.maxHeight = Math.max(120, available) + 'px';
        const menuHeight = menu.offsetHeight;
        const top = openUp
            ? Math.max(margin, rect.top - gap - menuHeight)
            : Math.min(rect.bottom + gap, Math.max(margin, viewportHeight - menuHeight - margin));
        menu.style.top = top + 'px';
    }

    function openLanguagePicker(picker) {
        const trigger = picker.querySelector('[data-language-trigger]');
        const menu = picker.querySelector('[data-language-menu]');
        if (!trigger || !menu) return;
        menu.hidden = false;
        picker.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        positionLanguagePicker(picker);
        const options = [...menu.querySelectorAll('[data-language-option]')];
        const selected = options.find((option) => option.getAttribute('aria-selected') === 'true') || options[0];
        selected?.focus();
    }

    function setStatus(text) {
        const el = document.querySelector('[data-status="language"]');
        if (el) el.textContent = text;
    }

    async function setPreference(pref, options = {}) {
        const next = canonicalPreference(pref) || 'auto';
        writePreference(next);
        await activate(next);
        refreshControls();
        notify(next);
        if (options.sync === false) return { preference: next, synced: false };
        const synced = await saveToAccount(next);
        if (next === 'auto') setStatus(translated('Follows your system language.'));
        else setStatus(translated(synced ? 'Saved to your IYS account.' : 'Saved on this device.'));
        return { preference: next, synced };
    }

    function waitForClient(timeout = 2200) {
        return new Promise((resolve) => {
            const startedAt = Date.now();
            const timer = setInterval(() => {
                if (window.iysSupabase) { clearInterval(timer); resolve(window.iysSupabase); }
                else if (Date.now() - startedAt > timeout) { clearInterval(timer); resolve(null); }
            }, 60);
        });
    }

    async function saveToAccount(pref) {
        const client = await waitForClient();
        if (!client || !client.auth) return false;
        try {
            const session = await client.auth.getSession();
            if (!session?.data?.session?.user) return false;
            const { error } = await client.auth.updateUser({ data: { [META_KEY]: pref } });
            return !error;
        } catch { return false; }
    }

    async function syncFromAccount() {
        const client = await waitForClient();
        if (!client || !client.auth) return;
        try {
            const session = await client.auth.getSession();
            const remote = canonicalPreference(session?.data?.session?.user?.user_metadata?.[META_KEY]);
            if (remote && readPreference() !== remote) {
                writePreference(remote);
                await activate(remote);
                refreshControls();
                notify(remote);
            }
            client.auth.onAuthStateChange((_event, nextSession) => {
                const next = canonicalPreference(nextSession?.user?.user_metadata?.[META_KEY]);
                if (next && readPreference() !== next) {
                    writePreference(next);
                    activate(next).then(() => { refreshControls(); notify(next); });
                }
            });
        } catch { /* offline: keep the local/system language */ }
    }

    function bindLanguageControls() {
        const selects = document.querySelectorAll('[data-language-select]');
        selects.forEach((select) => {
            select.value = readPreference();
            if (select.dataset.languageBound === '1') return;
            select.dataset.languageBound = '1';
            select.addEventListener('change', async () => {
                await setPreference(select.value, { sync: true });
            });
        });

        document.querySelectorAll('[data-language-picker]').forEach((picker) => {
            if (picker.dataset.languageBound === '1') return;
            picker.dataset.languageBound = '1';
            const trigger = picker.querySelector('[data-language-trigger]');
            const menu = picker.querySelector('[data-language-menu]');
            if (!trigger || !menu) return;

            trigger.addEventListener('click', () => {
                if (picker.classList.contains('is-open')) closeLanguagePicker(picker, true);
                else openLanguagePicker(picker);
            });

            trigger.addEventListener('keydown', (event) => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                event.preventDefault();
                openLanguagePicker(picker);
            });

            menu.addEventListener('click', (event) => {
                const option = event.target.closest('[data-language-option]');
                if (!option) return;
                closeLanguagePicker(picker, true);
                setPreference(option.dataset.languageOption, { sync: true });
            });

            menu.addEventListener('keydown', (event) => {
                const options = [...menu.querySelectorAll('[data-language-option]')];
                const index = options.indexOf(document.activeElement);
                if (!options.length) return;

                if (event.key === 'Escape') {
                    event.preventDefault();
                    closeLanguagePicker(picker, true);
                    return;
                }

                let nextIndex = null;
                if (event.key === 'ArrowDown') nextIndex = (index + 1 + options.length) % options.length;
                else if (event.key === 'ArrowUp') nextIndex = (index - 1 + options.length) % options.length;
                else if (event.key === 'Home') nextIndex = 0;
                else if (event.key === 'End') nextIndex = options.length - 1;
                if (nextIndex === null) return;

                event.preventDefault();
                options[nextIndex].focus();
            });

            document.addEventListener('pointerdown', (event) => {
                if (picker.classList.contains('is-open') && !picker.contains(event.target)) {
                    closeLanguagePicker(picker);
                }
            });

            picker.addEventListener('focusout', (event) => {
                if (!picker.contains(event.relatedTarget)) closeLanguagePicker(picker);
            });

            const keepPickerPositioned = (event) => {
                if (!picker.classList.contains('is-open')) return;
                if (event?.type === 'scroll' && event.target && menu.contains(event.target)) return;
                positionLanguagePicker(picker);
            };
            window.addEventListener('scroll', keepPickerPositioned, true);
            window.addEventListener('resize', keepPickerPositioned);
        });

        refreshControls();
    }

    function start() {
        if (started) return;
        started = true;
        bindLanguageControls();
        observer = new MutationObserver((records) => {
            if (currentCode === 'en') return;
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === Node.TEXT_NODE) walkAndTranslate(node);
                    else if (node.nodeType === Node.ELEMENT_NODE) walkAndTranslate(node);
                }
            }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        applyCurrentLanguage();
        syncFromAccount();
    }

    async function init() {
        await activate(readPreference());
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
        else start();
    }

    window.addEventListener('storage', (event) => {
        if (event.key !== STORE_KEY) return;
        const pref = readPreference();
        activate(pref).then(() => { refreshControls(); notify(pref); if (started) bindLanguageControls(); });
    });

    window.IYSI18n = {
        languages: LANGUAGES,
        normalize,
        canonicalPreference,
        systemLanguage,
        getPreference: readPreference,
        getLanguage: () => currentCode,
        resolve: resolvedCode,
        t: translated,
        setPreference,
        syncFromAccount,
        apply: applyCurrentLanguage,
    };

    init();
})();
