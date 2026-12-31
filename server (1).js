// AQLJON relay server
// ESP32 va telefon ilovasi shu serverga ulanadi, server ikkisi orasida
// xabarlarni (buyruq va javoblarni) uzatadi.
//
// ESP32  --WebSocket-->  bu server  <--WebSocket--  Telefon ilovasi
//
// Ishlash tartibi:
// 1) ESP32 ulanganda: {"role":"device","key":"AQLJON-SECRET-123"} yuboradi.
// 2) Telefon ulanganda: {"role":"phone","key":"AQLJON-SECRET-123"} yuboradi.
// 3) "key" ikkalasida bir xil bo'lishi kerak - bu sizning maxfiy kodingiz,
//    uni ESP32 kodida ham, telefon ilovasida ham bir xil qilib qo'yasiz.
// 4) Shundan keyin kim-kimga xabar yuborsa, server ikkinchi tomonga
//    o'zgarishsiz jo'natadi.

const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 10000;
const app = express();
app.get('/', (req, res) => res.send('AQLJON relay ishlayapti'));

const server = app.listen(PORT, () => {
  console.log('Server ' + PORT + '-portda ishga tushdi');
});

const wss = new WebSocketServer({ server });

// key -> { device: ws|null, phone: ws|null }
const rooms = new Map();

function getRoom(key) {
  if (!rooms.has(key)) rooms.set(key, { device: null, phone: null });
  return rooms.get(key);
}

wss.on('connection', (ws) => {
  let myRole = null;
  let myKey = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (e) {
      return; // noto'g'ri formatdagi xabarni e'tiborsiz qoldiramiz
    }

    // Birinchi xabar har doim ro'yxatdan o'tish bo'lishi kerak
    if (msg.type === 'register' && (msg.role === 'device' || msg.role === 'phone') && msg.key) {
      myRole = msg.role;
      myKey = msg.key;
      const room = getRoom(myKey);
      room[myRole] = ws;
      ws.send(JSON.stringify({ type: 'registered', role: myRole }));

      // ikkala tomon ham ulangan bo'lsa, bir-biriga xabar beramiz
      if (room.device && room.phone) {
        room.device.send(JSON.stringify({ type: 'peer_status', phone_online: true }));
        room.phone.send(JSON.stringify({ type: 'peer_status', device_online: true }));
      }
      return;
    }

    // Oddiy xabar: boshqa tomonga uzatamiz
    if (!myRole || !myKey) return; // ro'yxatdan o'tmagan - e'tiborsiz qoldiramiz
    const room = getRoom(myKey);
    const target = myRole === 'device' ? room.phone : room.device;
    if (target && target.readyState === 1) {
      target.send(JSON.stringify(msg));
    }
  });

  ws.on('close', () => {
    if (!myRole || !myKey) return;
    const room = getRoom(myKey);
    if (room[myRole] === ws) room[myRole] = null;
    const other = myRole === 'device' ? room.phone : room.device;
    if (other && other.readyState === 1) {
      other.send(JSON.stringify({ type: 'peer_status', [myRole + '_online']: false }));
    }
  });
});
