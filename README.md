# Cockroach Pair Web

WhatsApp bot ke liye pairing-code website — QR ki zaroorat nahi. User apna
number likhta hai, 8 harf ka code milta hai, WhatsApp mein code likhne se
pair ho jata hai aur ek chhota SESSION_ID milta hai.

## Chalane ka tareeqa

```bash
npm install
npm start
```

Phir browser mein kholo: `http://localhost:3000`

Port badalne ke liye: `PORT=8080 npm start`

Docker se:

```bash
docker build -t cockroach-pair-web .
docker run -p 3000:3000 cockroach-pair-web
```

## API

### POST /api/pair

Request: `{ "number": "923001234567" }` (country code ke sath, baghair `+` ke)

Response: `{ "code": "ABCD1234", "requestId": "a1b2c3d4e5f6a7b8" }`

Server har request ke liye ek alag temporary auth folder mein naya Baileys
socket banata hai aur 3 minute tak pair hone ka intezar karta hai. Pair
hote hi session save ho jata hai, socket band ho jata hai aur temporary
folder delete ho jata hai.

### GET /api/status?id=<requestId>

Response: `{ "status": "waiting" | "ready" | "timeout", "sessionId": "<id>" | null }`

Page har 3 second baad ye check karta hai. `ready` par `sessionId` milta
hai.

### GET /api/retrieve?q=<sessionId>

Response: `{ "message": { ...creds object... } }`

Bot is se apna session le sakta hai, misal:

```js
const res = await axios.get('https://pair.example.com/api/retrieve?q=' + sessionId);
const creds = res.data.message; // JSON object (creds.json jaisa)
// creds ko apne bot ki auth folder mein creds.json likh do, ya useMultiFileAuthState se use karo
```

## Notes

- Session creds sirf `/api/retrieve` se milte hain — logs ya kisi aur
  response mein kabhi nahi aate.
- Phone number sirf pairing attempt ke doran memory mein rehta hai, save
  nahi hota.
- `sessions/` aur `tmp-auth/` git mein nahi jate (`.gitignore`).
- SESSION_ID kisi ko mat do — is se us WhatsApp account ka bot access
  mil jata hai.
