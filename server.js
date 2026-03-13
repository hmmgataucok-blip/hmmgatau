const WebSocket = require('ws');
const PORT = process.env.PORT || 3000;

const wss = new WebSocket.Server({ port: PORT });

// rooms[gameId] = Set of WebSocket clients
const rooms = {};

function cleanRooms() {
    for (const gameId in rooms) {
        for (const client of rooms[gameId]) {
            if (client.readyState !== WebSocket.OPEN) {
                rooms[gameId].delete(client);
            }
        }
        if (rooms[gameId].size === 0) delete rooms[gameId];
    }
}

wss.on('connection', (ws) => {
    ws.gameId   = null;
    ws.username = null;

    ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }

        // ── JOIN: masuk ke room berdasarkan gameId
        if (msg.type === 'join' && msg.gameId && msg.username) {
            ws.gameId   = msg.gameId;
            ws.username = msg.username;

            if (!rooms[ws.gameId]) rooms[ws.gameId] = new Set();
            rooms[ws.gameId].add(ws);

            // Kasih tahu semua di room bahwa ada yang join
            broadcast(ws.gameId, {
                type     : 'system',
                text     : `${ws.username} joined the script chat`,
                users    : getRoomUsers(ws.gameId),
            }, null);

            // Kirim balik daftar user ke yang baru join
            ws.send(JSON.stringify({
                type  : 'system',
                text  : `Connected to script chat (${rooms[ws.gameId].size} online)`,
                users : getRoomUsers(ws.gameId),
            }));
            return;
        }

        // ── CHAT: relay pesan ke semua di room yang sama
        if (msg.type === 'chat' && ws.gameId && ws.username && msg.text) {
            // Batasi panjang pesan
            const text = String(msg.text).slice(0, 120);
            broadcast(ws.gameId, {
                type     : 'chat',
                username : ws.username,
                text,
                ts       : Date.now(),
            }, null); // null = kirim ke semua termasuk pengirim
            return;
        }
    });

    ws.on('close', () => {
        if (ws.gameId && rooms[ws.gameId]) {
            rooms[ws.gameId].delete(ws);
            broadcast(ws.gameId, {
                type  : 'system',
                text  : `${ws.username} left the script chat`,
                users : getRoomUsers(ws.gameId),
            }, ws);
        }
        cleanRooms();
    });

    ws.on('error', () => ws.terminate());
});

function broadcast(gameId, data, exclude) {
    if (!rooms[gameId]) return;
    const payload = JSON.stringify(data);
    for (const client of rooms[gameId]) {
        if (client !== exclude && client.readyState === WebSocket.OPEN) {
            client.send(payload);
        }
    }
}

function getRoomUsers(gameId) {
    if (!rooms[gameId]) return [];
    return [...rooms[gameId]]
        .filter(c => c.readyState === WebSocket.OPEN)
        .map(c => c.username);
}

console.log(`Relay server running on port ${PORT}`);