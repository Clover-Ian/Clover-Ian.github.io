/*
 * IYS Playground online rooms.
 * Uses Supabase Realtime broadcast + presence only. Nothing is written to a table.
 * The first player creates the room and is the host; guests join with a 5-letter code.
 */
(() => {
    'use strict';

    const PREFIX = 'iys-playground-room-v1-';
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

    function openRoom({ create, gameId, code, maxPlayers, handlers }) {
        return ensureSdk().then(() => new Promise((resolve, reject) => {
            const client = makeClient();
            const isHost = Boolean(create);
            const selfId = makeClientId();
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

            const room = {
                code: roomCode,
                gameId,
                selfId,
                isHost,
                hostId,
                players: roster.slice(),
                selfIndex: isHost ? 0 : -1,
                locked: false,
                full: false,
                maxPlayers,
                send,
                hostSend,
                lock,
                leave,
            };

            function info() {
                return {
                    code: roomCode,
                    gameId,
                    selfId,
                    isHost,
                    hostId,
                    players: roster.slice(),
                    selfIndex: roster.indexOf(selfId),
                    locked,
                    full,
                    maxPlayers,
                };
            }

            function syncRoomFields() {
                room.players = roster.slice();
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
                    payload: { from: selfId, players: roster.slice(), locked, full, maxPlayers },
                }).catch(() => {});
                handlers.onLobby?.(info());
            }

            function presenceIds() {
                return new Set(Object.keys(channel.presenceState() || {}));
            }

            function syncHostPresence() {
                if (!isHost || left || !subscribed) return;
                const ids = presenceIds();
                if (!locked) {
                    roster = roster.filter((id) => ids.has(id));
                    if (!roster.includes(selfId)) roster.unshift(selfId);
                    for (const id of ids) {
                        if (roster.length >= maxPlayers) break;
                        if (!roster.includes(id)) roster.push(id);
                    }
                    publishLobby();
                } else {
                    let lost = false;
                    for (const id of roster) {
                        if (id !== selfId && knownPresence.has(id) && !ids.has(id)) {
                            lost = true;
                            handlers.onPlayerLeave?.(id);
                        }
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
                handlers.onEvent?.(message.payload.kind, message.payload);
            });

            if (!isHost) joinTimer = setTimeout(() => failJoin(new Error('Room not found. Check the code and try again.')), 6500);

            channel.subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    try { await channel.track({ host: isHost }); } catch { /* presence will retry */ }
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

    window.IYSPlaygroundRooms = {
        createRoom({ gameId, maxPlayers = 8, handlers = {} }) {
            return openRoom({ create: true, gameId, maxPlayers, handlers });
        },
        joinRoom({ gameId, code, handlers = {} }) {
            return openRoom({ create: false, gameId, code, handlers });
        },
        normalizeCode,
        codeLength: CODE_LENGTH,
    };
})();
