// Cockroach Pair Web — fresh Baileys pairing-code website.
// Written from scratch. No code copied from any bot repo.
// Flow: user enters a WhatsApp number -> we request an 8-char pairing
// code -> user enters it in WhatsApp (Linked Devices -> "Link with phone
// number instead") -> pairing completes -> we save the session creds and
// show a short SESSION_ID the user can paste into their bot.
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    Browsers,
    DisconnectReason
} = require('@whiskeysockets/baileys');

const app = express();
const PORT = process.env.PORT || 3000;
const PAIR_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes to enter the code

const SESSIONS_DIR = path.join(__dirname, 'sessions');
const TMP_DIR = path.join(__dirname, 'tmp-auth');
fs.mkdirSync(SESSIONS_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// requestId -> { status: 'waiting'|'ready'|'timeout', sessionId, createdAt }
// The phone number is never stored here — only the pairing state.
const requests = new Map();

function randomId(bytes = 8) {
    return crypto.randomBytes(bytes).toString('hex');
}

function cleanNumber(raw) {
    if (typeof raw !== 'string') return null;
    const digits = raw.replace(/[\s\-()+]/g, '');
    if (!/^\d{10,15}$/.test(digits)) return null;
    return digits;
}

function removeDir(dir) {
    fs.rm(dir, { recursive: true, force: true }, () => {});
}

// Drop finished request records after 10 minutes.
setInterval(() => {
    const now = Date.now();
    for (const [id, req] of requests) {
        if (now - req.createdAt > 10 * 60 * 1000) requests.delete(id);
    }
}, 60 * 1000);

app.post('/api/pair', async (req, res) => {
    const number = cleanNumber(req.body && req.body.number);
    if (!number) {
        return res.status(400).json({ error: 'Sahi WhatsApp number likho (country code ke sath, misal 923001234567).' });
    }

    const requestId = randomId(8);
    const tmpDir = path.join(TMP_DIR, requestId);
    const record = { status: 'waiting', sessionId: null, createdAt: Date.now() };
    requests.set(requestId, record);

    let sock = null;
    let done = false;

    const finish = (status, sessionId) => {
        if (done) return;
        done = true;
        record.status = status;
        record.sessionId = sessionId || null;
        if (sock) { try { sock.end(); } catch (e) { /* ignore */ } sock = null; }
        removeDir(tmpDir);
    };

    const timer = setTimeout(() => finish('timeout', null), PAIR_TIMEOUT_MS);

    try {
        const { state, saveCreds } = await useMultiFileAuthState(tmpDir);
        sock = makeWASocket({
            auth: state,
            browser: Browsers.ubuntu('Chrome'),
            printQRInTerminal: false
        });
        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect } = update;
            if (connection === 'open') {
                // Pairing complete — creds.json is written by saveCreds.
                try {
                    const credsPath = path.join(tmpDir, 'creds.json');
                    const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
                    const sessionId = randomId(8);
                    fs.writeFileSync(path.join(SESSIONS_DIR, sessionId + '.json'), JSON.stringify(creds));
                    clearTimeout(timer);
                    finish('ready', sessionId);
                } catch (e) {
                    console.error('[' + requestId + '] save session failed:', e.message);
                    clearTimeout(timer);
                    finish('timeout', null);
                }
            } else if (connection === 'close') {
                const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
                    ? lastDisconnect.error.output.statusCode : null;
                if (code === DisconnectReason.loggedOut || code === 401) {
                    clearTimeout(timer);
                    finish('timeout', null);
                }
                // other closes: Baileys reconnects on its own; timer still runs
            }
        });

        const code = await sock.requestPairingCode(number);
        console.log('[' + requestId + '] pairing code issued');
        return res.json({ code, requestId });
    } catch (e) {
        console.error('[' + requestId + '] pair failed:', e.message);
        clearTimeout(timer);
        finish('timeout', null);
        return res.status(500).json({ error: 'Pair code nahi ban saka. Number check kar ke dobara try karo.' });
    }
});

app.get('/api/status', (req, res) => {
    const record = requests.get(String(req.query.id || ''));
    if (!record) return res.status(404).json({ error: 'Request nahi mili.' });
    return res.json({ status: record.status, sessionId: record.sessionId });
});

app.get('/api/retrieve', (req, res) => {
    const id = String(req.query.q || '');
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) {
        return res.status(400).json({ error: 'Ghalat session id.' });
    }
    const file = path.join(SESSIONS_DIR, id + '.json');
    try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return res.json({ message: data });
    } catch (e) {
        return res.status(404).json({ error: 'Session nahi mili.' });
    }
});

app.listen(PORT, () => {
    console.log('Cockroach Pair Web chal rahi hai — port ' + PORT);
});
