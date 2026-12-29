/*
 * IYS Playground online rooms.
 * Uses Supabase Realtime broadcast + presence only. Nothing is written to a table.
 * The first player creates the room and is the host; guests join with a 5-letter code.
 */
(() => {
    'use strict';

    const PREFIX = 'iys-playground-room-v1-';
    const QUICK_PREFIX = 'iys-playground-quick-v1-';
    const QUICK_HELLO_MS = 700;
    const QUICK_PEER_TTL_MS = 4200;
    const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const CODE_LENGTH = 5;
    const ASSET_VERSION = '20261116d';
    const BASE_URL = new URL('.', document.currentScript?.src || location.href);
    let sdkPromise = null;

    function loadScript(name) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = new URL(`${name}?v=${ASSET_VERSION}`, BASE_URL).href;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Could not load the online room service.'));
            document.head.append(script);
        });
    }

    function ensureSdk() {
        if (window.supabase && window.IYS_SUPABASE_URL && window.IYS_SUPABASE_KEY) return Promise.resolve();
        if (!sdkPromise) {
            sdkPromise = (async () => {
                if (!window.supabase) await loadScript('supabase.js');
                if (!window.IYS_SUPABASE_URL || !window.IYS_SUPABASE_KEY) await loadScript('supabase-config.js');
                if (!window.supabase || !window.IYS_SUPABASE_URL || !window.IYS_SUPABASE_KEY) {
                    throw new Error('The online room service is unavailable.');
                }
            })().catch((error) => {
                sdkPromise = null;
                throw error;
            });
        }
        return sdkPromise;
    }

    function makeClient() {
        return window.supabase.createClient(window.IYS_SUPABASE_URL, window.IYS_SUPABASE_KEY, {
            auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
    }

    function makeCode() {
        const values = new Uint32Array(CODE_LENGTH);
        crypto.getRandomValues(values);
        return [...values].map((value) => ALPHABET[value % ALPHABET.length]).join('');
    }

    function normalizeCode(value) {
        return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
    }

    function makeClientId() {
        if (crypto.randomUUID) return crypto.randomUUID();
        const values = new Uint32Array(4);
        crypto.getRandomValues(values);
        return [...values].map((value) => value.toString(16).padStart(8, '0')).join('');
    }

    function normalizeProfile(profile) {
        const source = profile && typeof profile === 'object' ? profile : {};
        const tier = String(source.tier || '').toLowerCase();
        let avatar = '';
        const rawAvatar = String(source.avatar || '').trim();
        if (rawAvatar) {
            try {
                const url = new URL(rawAvatar, location.href);
                if (url.protocol === 'https:' || url.protocol === 'http:') avatar = url.href.slice(0, 2048);
            } catch { /* use the initials avatar instead */ }
        }
        return {
            name: String(source.name || '').trim().slice(0, 48),
            avatar,
            tier: ['vip', 'svip', 'iysvip'].includes(tier) ? tier : '',
        };
    }

    function profileFromPresence(presence) {
        const metas = [];
        if (Array.isArray(presence?.metas)) metas.push(...presence.metas);
        if (Array.isArray(presence)) metas.push(...presence);
        if (presence?.profile) metas.push(presence);
        for (let i = metas.length - 1; i >= 0; i -= 1) {
            if (metas[i]?.profile) {
                const profile = normalizeProfile(metas[i].profile);
                if (profile.name) return profile;
            }
        }
        return null;
    }

    function releaseClient(client, channel) {
        if (!client || !channel) return;
        try {
            client.removeChannel(channel).then(() => {
                try { client.realtime.disconnect(); } catch { /* already gone */ }
            }).catch(() => {});
        } catch {
            try { client.realtime.disconnect(); } catch { /* already gone */ }
        }
    }

    function openRoom({ create, gameId, code, maxPlayers, handlers, profile }) {
        return ensureSdk().then(() => new Promise((resolve, reject) => {
            const client = makeClient();
            const isHost = Boolean(create);
            const selfId = makeClientId();
            const selfProfile = normalizeProfile(profile);
            const roomCode = isHost ? makeCode() : normalizeCode(code);
            if (isHost && !crypto.getRandomValues) throw new Error('This browser cannot create a room.');
            if (!roomCode || roomCode.length !== CODE_LENGTH) {
                reject(new Error('Enter a 5-character room code.'));
                return;
            }

            const channel = client.channel(`${PREFIX}${gameId}-${roomCode}`, {
                config: {
                    broadcast: { self: false },
                    presence: { key: selfId },
                },
            });

            let roster = isHost ? [selfId] : [];
            let hostId = isHost ? selfId : null;
            let locked = false;
            let full = false;
            let subscribed = false;
            let joined = isHost;
            let left = false;
            let hostGone = false;
            let knownPresence = new Set();
            let joinTimer = 0;
            let eventsArmed = false;
            const queuedEvents = [];
            let profiles = {};
            if (isHost) profiles[selfId] = selfProfile;

            const room = {
                code: roomCode,
                gameId,
                selfId,
                isHost,
                hostId,
                players: roster.slice(),
                selfIndex: isHost ? 0 : -1,
                profiles: { ...profiles },
                locked: false,
                full: false,
                maxPlayers,
                send,
                hostSend,
                lock,
                leave,
                arm,
            };

            function info() {
                return {
                    code: roomCode,
                    gameId,
                    selfId,
                    isHost,
                    hostId,
                    players: roster.slice(),
                    profiles: { ...profiles },
                    selfIndex: roster.indexOf(selfId),
                    locked,
                    full,
                    maxPlayers,
                };
            }

            function syncRoomFields() {
                room.players = roster.slice();
                room.profiles = { ...profiles };
                room.selfIndex = roster.indexOf(selfId);
                room.hostId = hostId;
                room.locked = locked;
                room.full = full;
            }

            function publishLobby() {
                if (!isHost || left || !subscribed) return;
                full = roster.length >= maxPlayers;
                syncRoomFields();
                channel.send({
                    type: 'broadcast',
                    event: 'room-lobby',
                    payload: {
                        from: selfId, players: roster.slice(), profiles: { ...profiles },
                        locked, full, maxPlayers,
                    },
                }).catch(() => {});
                handlers.onLobby?.(info());
            }

            function presenceIds() {
                return new Set(Object.keys(channel.presenceState() || {}));
            }

            function syncHostPresence() {
                if (!isHost || left || !subscribed) return;
                const presence = channel.presenceState() || {};
                const ids = new Set(Object.keys(presence));
                const seenProfiles = {};
                for (const id of ids) {
                    const found = profileFromPresence(presence[id]);
                    if (found) seenProfiles[id] = found;
                }
                function refreshProfiles() {
                    const next = {};
                    for (const id of roster) {
                        next[id] = (id === selfId ? selfProfile : null)
                            || seenProfiles[id] || profiles[id] || { name: '', avatar: '', tier: '' };
                    }
                    profiles = next;
                }
                if (!locked) {
                    roster = roster.filter((id) => ids.has(id));
                    if (!roster.includes(selfId)) roster.unshift(selfId);
                    for (const id of ids) {
                        if (roster.length >= maxPlayers) break;
                        if (!roster.includes(id)) roster.push(id);
                    }
                    refreshProfiles();
                    publishLobby();
                } else {
                    let lost = false;
                    for (const id of roster) {
                        if (id !== selfId && knownPresence.has(id) && !ids.has(id)) {
                            lost = true;
                            handlers.onPlayerLeave?.(id);
                        }
                    }
                    for (const id of roster) {
                        if (seenProfiles[id]) profiles[id] = seenProfiles[id];
                    }
                    if (!lost) publishLobby();
                }
                knownPresence = ids;
            }

            function failJoin(error) {
                if (joined || left) return;
                left = true;
                clearTimeout(joinTimer);
                handlers.onError?.(error.message);
                try { client.removeChannel(channel).then(() => { try { client.realtime.disconnect(); } catch { /* already gone */ } }); } catch { /* already gone */ }
                reject(error);
            }

            function markHostGone() {
                if (isHost || left || hostGone) return;
                if (!joined) {
                    clearTimeout(joinTimer);
                    left = true;
                    try { client.removeChannel(channel).then(() => { try { client.realtime.disconnect(); } catch { /* already gone */ } }); } catch { /* already gone */ }
                    reject(new Error('The room closed before you joined.'));
                    return;
                }
                hostGone = true;
                left = true;
                handlers.onHostLeft?.();
                try { client.removeChannel(channel).then(() => { try { client.realtime.disconnect(); } catch { /* already gone */ } }); } catch { /* already gone */ }
            }

            function consumeLobby(payload) {
                if (isHost || left || !payload || typeof payload.from !== 'string') return;
                if (!hostId) hostId = payload.from;
                if (payload.from !== hostId) return;
                roster = Array.isArray(payload.players) ? payload.players.slice() : [];
                locked = Boolean(payload.locked);
                full = Boolean(payload.full);
                const incoming = payload.profiles && typeof payload.profiles === 'object' ? payload.profiles : {};
                const nextProfiles = {};
                for (const id of roster) {
                    const received = normalizeProfile(incoming[id]);
                    nextProfiles[id] = received.name
                        ? received
                        : (id === selfId ? selfProfile : { name: '', avatar: '', tier: '' });
                }
                profiles = nextProfiles;
                syncRoomFields();
                const included = roster.includes(selfId);
                if (!joined) {
                    if (included) {
                        joined = true;
                        clearTimeout(joinTimer);
                        handlers.onLobby?.(info());
                        resolve(room);
                    } else if (locked) {
                        failJoin(new Error('This room has already started.'));
                    } else if (full) {
                        failJoin(new Error('This room is full.'));
                    } else {
                        handlers.onLobby?.(info());
                    }
                    return;
                }
                handlers.onLobby?.(info());
            }

            function send(kind, payload = {}) {
                if (left) return Promise.resolve();
                return channel.send({
                    type: 'broadcast',
                    event: 'room-message',
                    payload: { ...payload, kind, from: selfId },
                });
            }

            function hostSend(kind, payload = {}) {
                if (!isHost || left) return Promise.resolve();
                return send(kind, payload);
            }

            // A quick match starts the game the instant both players are in the
            // room. Keep early game events (especially the first turn/state)
            // until the page has attached its game controller to this room.
            function arm() {
                if (eventsArmed || left) return;
                eventsArmed = true;
                const queued = queuedEvents.splice(0);
                for (const item of queued) handlers.onEvent?.(item.kind, item.payload);
            }

            async function lock(value) {
                if (!isHost || left) return;
                locked = Boolean(value);
                syncRoomFields();
                publishLobby();
            }

            async function leave() {
                if (left) return;
                left = true;
                clearTimeout(joinTimer);
                try {
                    if (isHost && subscribed) {
                        await channel.send({ type: 'broadcast', event: 'room-closed', payload: { from: selfId } });
                    }
                } catch { /* the presence timeout still ends the room */ }
                try { await client.removeChannel(channel); } catch { /* already gone */ }
                try { client.realtime.disconnect(); } catch { /* already disconnected */ }
            }

            channel.on('presence', { event: 'sync' }, () => {
                if (left) return;
                if (isHost) syncHostPresence();
                else if (hostId && !presenceIds().has(hostId)) markHostGone();
            });

            channel.on('broadcast', { event: 'room-lobby' }, (message) => consumeLobby(message?.payload));
            channel.on('broadcast', { event: 'room-join' }, () => {
                if (isHost && subscribed && !left) syncHostPresence();
            });
            channel.on('broadcast', { event: 'room-closed' }, (message) => {
                if (!isHost && (!hostId || message?.payload?.from === hostId)) markHostGone();
            });
            channel.on('broadcast', { event: 'room-message' }, (message) => {
                if (left || !message?.payload) return;
                const item = { kind: message.payload.kind, payload: message.payload };
                if (!eventsArmed) {
                    if (queuedEvents.length < 100) queuedEvents.push(item);
                    return;
                }
                handlers.onEvent?.(item.kind, item.payload);
            });

            if (!isHost) joinTimer = setTimeout(() => failJoin(new Error('Room not found. Check the code and try again.')), 6500);

            channel.subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    try { await channel.track({ host: isHost, profile: selfProfile }); } catch { /* presence will retry */ }
                    subscribed = true;
                    if (isHost) {
                        syncHostPresence();
                        syncRoomFields();
                        resolve(room);
                    } else {
                        channel.send({ type: 'broadcast', event: 'room-join', payload: { from: selfId } }).catch(() => {});
                    }
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    const error = new Error('The online room connection failed.');
                    if (!joined && !isHost) failJoin(error);
                    else if (isHost && !subscribed) {
                        left = true;
                        reject(error);
                    } else if (!left) {
                        handlers.onError?.(error.message);
                    }
                }
            });
        }));
    }

    /*
     * Quick match puts every searcher into one broadcast channel per game.
     * Searchers announce themselves with a short heartbeat, so stale Realtime
     * presence entries can never be mistaken for a waiting player. Sorted
     * client IDs are paired off; the lower ID in each pair opens a normal
     * two-player room and advertises its room code to its partner only.
     */
    function quickMatch({ gameId, handlers = {}, profile }) {
        let settle = null;
        const promise = new Promise((resolve, reject) => { settle = { resolve, reject }; });
        if (!gameId) {
            const error = new Error('Quick match needs a game.');
            return { promise: Promise.reject(error), cancel() {} };
        }

        let settled = false;
        let attemptNumber = 0;
        let phase = 'idle';
        let connectionErrors = 0;
        const selfId = makeClientId();
        const peers = new Map();
        let queueClient = null;
        let queueChannel = null;
        let expectedHostId = '';
        let currentRoom = null;
        let sendInviteTimer = 0;
        let hostWaitTimer = 0;
        let inviteWaitTimer = 0;
        let retryTimer = 0;
        let helloTimer = 0;
        let peerTimer = 0;
        let pairTimer = 0;

        function clearTimers() {
            clearTimeout(sendInviteTimer);
            clearTimeout(hostWaitTimer);
            clearTimeout(inviteWaitTimer);
            clearTimeout(retryTimer);
            clearTimeout(helloTimer);
            clearTimeout(peerTimer);
            clearTimeout(pairTimer);
            sendInviteTimer = 0;
            hostWaitTimer = 0;
            inviteWaitTimer = 0;
            retryTimer = 0;
            helloTimer = 0;
            peerTimer = 0;
            pairTimer = 0;
        }

        function releaseQueue() {
            const client = queueClient;
            const channel = queueChannel;
            queueClient = null;
            queueChannel = null;
            releaseClient(client, channel);
        }

        function announceLeaving() {
            const channel = queueChannel;
            if (!channel) return;
            try {
                channel.send({
                    type: 'broadcast',
                    event: 'quick-leave',
                    payload: { gameId, from: selfId },
                }).catch(() => {});
            } catch { /* the heartbeat timeout will also clear us */ }
        }

        function dispose(leaveRoom = false) {
            announceLeaving();
            clearTimers();
            releaseQueue();
            if (leaveRoom && currentRoom) {
                const room = currentRoom;
                currentRoom = null;
                try { room.leave(); } catch { /* already gone */ }
            }
        }

        function finishWith(room) {
            if (settled) {
                try { room.leave(); } catch { /* already gone */ }
                return;
            }
            settled = true;
            announceLeaving();
            clearTimers();
            releaseQueue();
            currentRoom = null;
            settle.resolve(room);
        }

        function failWith(error) {
            if (settled) return;
            settled = true;
            dispose(true);
            settle.reject(error);
        }

        function retrySoon(attempt, delay = 900) {
            clearTimeout(retryTimer);
            retryTimer = setTimeout(() => {
                if (!settled && attempt === attemptNumber) beginAttempt();
            }, delay);
        }

        function schedulePairing() {
            if (pairTimer || settled || phase !== 'searching') return;
            const attempt = attemptNumber;
            pairTimer = setTimeout(() => {
                pairTimer = 0;
                if (settled || attempt !== attemptNumber || phase !== 'searching') return;
                const ids = [...peers.keys(), selfId].sort();
                const index = ids.indexOf(selfId);
                if (index < 0) return;
                if (index % 2 === 0) {
                    expectedHostId = '';
                    clearTimeout(inviteWaitTimer);
                    inviteWaitTimer = 0;
                    const partner = ids[index + 1];
                    if (partner) startHosting(attempt, partner);
                } else {
                    waitForHost(attempt, ids[index - 1]);
                }
            }, 60);
        }

        function startDiscovery(attempt, channel) {
            clearTimeout(helloTimer);
            clearTimeout(peerTimer);
            clearTimeout(pairTimer);
            helloTimer = 0;
            peerTimer = 0;
            pairTimer = 0;
            const hello = () => {
                if (settled || attempt !== attemptNumber || queueChannel !== channel) return;
                if (phase !== 'searching' && phase !== 'hosting') return;
                channel.send({
                    type: 'broadcast',
                    event: 'quick-hello',
                    payload: { gameId, from: selfId },
                }).catch(() => {});
                helloTimer = setTimeout(hello, QUICK_HELLO_MS);
            };
            const prune = () => {
                if (settled || attempt !== attemptNumber || queueChannel !== channel) return;
                const cutoff = Date.now() - QUICK_PEER_TTL_MS;
                let changed = false;
                for (const [id, seen] of peers) {
                    if (seen < cutoff) {
                        peers.delete(id);
                        changed = true;
                    }
                }
                if (changed) schedulePairing();
                if (phase === 'searching' || phase === 'hosting') {
                    peerTimer = setTimeout(prune, QUICK_HELLO_MS);
                }
            };
            hello();
            peerTimer = setTimeout(prune, QUICK_HELLO_MS);
            schedulePairing();
        }

        function waitForHost(attempt, hostId) {
            if (phase !== 'searching') return;
            if (expectedHostId === hostId && inviteWaitTimer) return;
            expectedHostId = hostId;
            clearTimeout(inviteWaitTimer);
            inviteWaitTimer = setTimeout(() => {
                if (settled || attempt !== attemptNumber || phase !== 'searching') return;
                beginAttempt();
            }, 6500);
        }

        function startHosting(attempt, partnerId) {
            if (settled || attempt !== attemptNumber || phase !== 'searching') return;
            phase = 'hosting';
            clearTimeout(inviteWaitTimer);
            inviteWaitTimer = 0;

            openRoom({
                create: true,
                gameId,
                maxPlayers: 2,
                handlers: quickRoomHandlers(attempt),
                profile,
            }).then((room) => {
                if (settled || attempt !== attemptNumber || phase !== 'hosting') {
                    try { room.leave(); } catch { /* already gone */ }
                    return;
                }
                currentRoom = room;

                function invite() {
                    if (settled || attempt !== attemptNumber || phase !== 'hosting' || !queueChannel) return;
                    queueChannel.send({
                        type: 'broadcast',
                        event: 'quick-invite',
                        payload: {
                            gameId,
                            from: selfId,
                            targetId: partnerId,
                            code: room.code,
                        },
                    }).catch(() => {});
                    sendInviteTimer = setTimeout(invite, 650);
                }
                invite();

                hostWaitTimer = setTimeout(() => {
                    if (settled || attempt !== attemptNumber || phase !== 'hosting') return;
                    phase = 'searching';
                    const stale = currentRoom;
                    currentRoom = null;
                    if (stale) {
                        try { stale.leave(); } catch { /* already gone */ }
                    }
                    beginAttempt();
                }, 10000);
            }).catch(() => {
                if (settled || attempt !== attemptNumber) return;
                // Keep the queue frozen until the retry replaces this attempt.
                // Otherwise a discovery update could open a second host room.
                phase = 'retrying';
                retrySoon(attempt, 1100);
            });
        }

        function joinQuickRoom(attempt, hostId, code) {
            if (settled || attempt !== attemptNumber || phase !== 'searching') return;
            phase = 'joining';
            announceLeaving();
            clearTimers();
            releaseQueue();
            openRoom({
                create: false,
                gameId,
                code,
                handlers: quickRoomHandlers(attempt),
                profile,
            }).then((room) => {
                if (settled || attempt !== attemptNumber || phase !== 'joining') {
                    try { room.leave(); } catch { /* already gone */ }
                    return;
                }
                phase = 'matched';
                finishWith(room);
            }).catch(() => {
                if (settled || attempt !== attemptNumber) return;
                phase = 'searching';
                retrySoon(attempt, 900);
            });
        }

        function quickRoomHandlers(attempt) {
            return {
                onLobby(info) {
                    handlers.onLobby?.(info);
                    if (!settled && attempt === attemptNumber && phase === 'hosting' && info.players.length >= 2) {
                        phase = 'matched';
                        finishWith(currentRoom);
                    }
                },
                onEvent(kind, payload) { handlers.onEvent?.(kind, payload); },
                onHostLeft() { handlers.onHostLeft?.(); },
                onPlayerLeave(id) { handlers.onPlayerLeave?.(id); },
                onError(message) { handlers.onError?.(message); },
            };
        }

        function beginAttempt() {
            if (settled) return;
            clearTimers();
            releaseQueue();
            phase = 'searching';
            expectedHostId = '';
            peers.clear();
            const attempt = ++attemptNumber;
            const client = makeClient();
            const channel = client.channel(`${QUICK_PREFIX}${gameId}`, {
                config: {
                    broadcast: { self: false },
                },
            });
            queueClient = client;
            queueChannel = channel;

            channel.on('broadcast', { event: 'quick-hello' }, (message) => {
                if (settled || attempt !== attemptNumber || phase !== 'searching') return;
                const payload = message?.payload;
                if (!payload || payload.gameId !== gameId) return;
                if (typeof payload.from !== 'string' || !payload.from || payload.from === selfId) return;
                peers.set(payload.from, Date.now());
                schedulePairing();
            });
            channel.on('broadcast', { event: 'quick-invite' }, (message) => {
                if (settled || attempt !== attemptNumber || phase !== 'searching') return;
                const payload = message?.payload;
                if (!payload || payload.gameId !== gameId || payload.targetId !== selfId) return;
                if (expectedHostId && payload.from !== expectedHostId) return;
                if (typeof payload.from !== 'string' || !payload.from) return;
                const code = normalizeCode(payload.code);
                if (code.length !== CODE_LENGTH) return;
                joinQuickRoom(attempt, payload.from, code);
            });
            channel.on('broadcast', { event: 'quick-leave' }, (message) => {
                if (settled || attempt !== attemptNumber || phase !== 'searching') return;
                const payload = message?.payload;
                if (!payload || payload.gameId !== gameId) return;
                if (typeof payload.from !== 'string' || !payload.from || payload.from === selfId) return;
                if (peers.delete(payload.from)) schedulePairing();
            });
            channel.subscribe((status) => {
                // Once a guest accepts an invite (or a host opens its room), the
                // queue channel is only being torn down. A late status callback
                // must not fail a room that is already connecting.
                if (settled || attempt !== attemptNumber || phase !== 'searching') return;
                if (status === 'SUBSCRIBED') {
                    connectionErrors = 0;
                    startDiscovery(attempt, channel);
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    connectionErrors += 1;
                    if (connectionErrors >= 3) {
                        failWith(new Error('Quick match is unavailable right now. Check your connection and try again.'));
                    } else if (phase === 'searching') {
                        retrySoon(attempt, 900 * connectionErrors);
                    }
                }
            });
        }

        function cancel() {
            if (settled) return;
            settled = true;
            dispose(true);
            const error = new Error('Quick match canceled.');
            error.name = 'AbortError';
            settle.reject(error);
        }

        beginAttempt();
        return { promise, cancel };
    }

    window.IYSPlaygroundRooms = {
        createRoom({ gameId, maxPlayers = 8, handlers = {}, profile }) {
            return openRoom({ create: true, gameId, maxPlayers, handlers, profile });
        },
        joinRoom({ gameId, code, handlers = {}, profile }) {
            return openRoom({ create: false, gameId, code, handlers, profile });
        },
        quickMatch,
        normalizeCode,
        codeLength: CODE_LENGTH,
    };
})();
