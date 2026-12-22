require('dotenv').config();

const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { initDatabase } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS || '*';

let ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
if (!ADMIN_PASSWORD) {
  ADMIN_PASSWORD = crypto.randomBytes(12).toString('base64url');
  console.warn('===============================================================');
  console.warn('[ADMIN] ADMIN_PASSWORD is not set in .env.');
  console.warn(`[ADMIN] Temporary startup password: ${ADMIN_PASSWORD}`);
  console.warn('[ADMIN] Set ADMIN_PASSWORD in .env for a persistent password.');
  console.warn('===============================================================');
}

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

let db = null;
let settingsCache = { announcement: '', maintenanceMode: false };

const onlineUsers = new Map();     // socketId -> { socketId, userId, name, avatar, roomCode, connectedAt }
const rooms = new Map();           // code -> room object
const chatCooldowns = new Map();   // scopedKey -> lastMsgTimestamp
const adminTokens = new Map();     // token -> expiresAt

const app = express();
app.use(express.json({ limit: '100kb' }));

const corsOptions = {
  origin: ALLOWED_ORIGINS === '*'
    ? '*'
    : ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
};
app.use(cors(corsOptions));

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

app.get('/admin', (_req, res) => res.sendFile(path.join(publicDir, 'admin.html')));
app.get('/privacy-policy', (_req, res) => res.sendFile(path.join(publicDir, 'privacy-policy.html')));
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dbDriver: db ? db.driver : 'initializing',
    online: onlineUsers.size,
    rooms: rooms.size,
    maintenanceMode: settingsCache.maintenanceMode
  });
});

// ==================== HELPERS ====================
function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 30; i++) {
    code = `XO-${Math.floor(1000 + Math.random() * 9000)}`;
    if (!rooms.has(code)) return code;
  }
  return `XO-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function cleanText(raw, maxLen = 240) {
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanName(raw) {
  return cleanText(raw, 20) || 'لاعب';
}

function checkWinner(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every(Boolean)) return { winner: 'draw', line: null };
  return null;
}

function safeRoomPayload(room) {
  return {
    code: room.code,
    name: room.name,
    isPublic: room.isPublic,
    hostId: room.hostId,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      symbol: p.symbol
    })),
    board: room.board,
    turn: room.turn,
    starter: room.starter,
    gameOver: room.gameOver,
    result: room.result,
    scores: room.scores,
    messages: room.messages
  };
}

function getPublicRoomsList() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.isPublic && room.players.length < 2) {
      const host = room.players[0];
      list.push({
        code: room.code,
        name: room.name,
        hostName: host ? host.name : 'لاعب',
        hostAvatar: host ? host.avatar : '🎮',
        playerCount: room.players.length
      });
    }
  }
  return list;
}

function broadcastPresenceAndRooms() {
  io.emit('presence:update', {
    onlineCount: onlineUsers.size,
    announcement: settingsCache.announcement,
    maintenanceMode: settingsCache.maintenanceMode
  });
  io.emit('rooms:public', getPublicRoomsList());
}

function pushRoomSystemMessage(room, text) {
  const msg = { id: uid('sys'), type: 'system', text, ts: Date.now() };
  room.messages.push(msg);
  if (room.messages.length > 100) room.messages.shift();
  io.to(room.code).emit('room:chat', { code: room.code, msg });
}

function removeSocketFromRoom(socket) {
  const user = onlineUsers.get(socket.id);
  if (!user || !user.roomCode) return;

  const code = user.roomCode;
  user.roomCode = null;
  socket.leave(code);

  const room = rooms.get(code);
  if (!room) return;

  room.players = room.players.filter((p) => p.socketId !== socket.id);
  if (room.players.length === 0) {
    rooms.delete(code);
  } else {
    if (room.hostId === user.userId) room.hostId = room.players[0].id;
    room.board = Array(9).fill(null);
    room.gameOver = false;
    room.result = null;
    room.turn = 'X';
    room.starter = 'X';
    pushRoomSystemMessage(room, `غادر ${user.name} الغرفة.`);
    io.to(code).emit('room:state', safeRoomPayload(room));
  }
  broadcastPresenceAndRooms();
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const expiresAt = adminTokens.get(token);
  if (!token || !expiresAt || Date.now() > expiresAt) {
    adminTokens.delete(token);
    return res.status(401).json({ error: 'غير مصرح. يرجى تسجيل الدخول.' });
  }
  next();
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch((err) => {
    console.error('[API ERROR]', err.message);
    res.status(500).json({ error: 'خطأ داخلي في الخادم' });
  });
}

// ==================== ADMIN REST API ====================
app.post('/api/admin/login', (req, res) => {
  const password = String(req.body?.password || '');
  if (!safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
  }
  const token = crypto.randomBytes(24).toString('base64url');
  adminTokens.set(token, Date.now() + 12 * 60 * 60 * 1000);
  res.json({ token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = req.headers.authorization.slice(7).trim();
  adminTokens.delete(token);
  res.json({ ok: true });
});

app.get('/api/admin/overview', requireAdmin, asyncHandler(async (_req, res) => {
  const [stats, globalMessages, reports, bannedUsers, openReportsCount] = await Promise.all([
    db.getStats(),
    db.getGlobalMessages(80),
    db.getReports(100),
    db.getBannedUsers(),
    db.getOpenReportsCount()
  ]);

  const users = Array.from(onlineUsers.values()).map((u) => ({
    socketId: u.socketId,
    userId: u.userId,
    name: u.name,
    avatar: u.avatar,
    roomCode: u.roomCode,
    connectedAt: u.connectedAt
  }));

  const activeRooms = Array.from(rooms.values()).map((r) => ({
    code: r.code,
    name: r.name,
    isPublic: r.isPublic,
    playerCount: r.players.length,
    players: r.players.map((p) => `${p.name} (${p.symbol})`),
    scores: r.scores,
    messageCount: r.messages.length
  }));

  res.json({
    dbDriver: db.driver,
    stats: {
      ...stats,
      onlineCount: users.length,
      activeRoomsCount: activeRooms.length,
      openReportsCount
    },
    users,
    activeRooms,
    globalMessages,
    reports,
    bannedUsers,
    announcement: settingsCache.announcement,
    maintenanceMode: settingsCache.maintenanceMode
  });
}));

app.delete('/api/admin/messages/:id', requireAdmin, asyncHandler(async (req, res) => {
  const id = req.params.id;
  const deleted = await db.deleteGlobalMessage(id);
  if (deleted) io.emit('chat:global:deleted', { id });
  res.json({ ok: true });
}));

app.post('/api/admin/messages/clear', requireAdmin, asyncHandler(async (_req, res) => {
  const sysMsg = {
    id: uid('sys'),
    type: 'system',
    text: 'تم مسح سجل المحادثة العالمية من قِبل الإدارة.',
    ts: Date.now()
  };
  await db.clearGlobalMessages(sysMsg);
  io.emit('chat:global:history', [sysMsg]);
  res.json({ ok: true });
}));

app.post('/api/admin/users/:userId/kick', requireAdmin, (req, res) => {
  const targetId = req.params.userId;
  const reason = cleanText(req.body?.reason || 'تم إخراجك من قِبل الإدارة', 120);
  let kicked = 0;
  for (const [sid, u] of onlineUsers.entries()) {
    if (u.userId === targetId) {
      const sock = io.sockets.sockets.get(sid);
      if (sock) {
        sock.emit('user:kicked', { reason });
        sock.disconnect(true);
        kicked += 1;
      }
    }
  }
  res.json({ ok: true, kicked });
});

app.post('/api/admin/users/:userId/ban', requireAdmin, asyncHandler(async (req, res) => {
  const targetId = req.params.userId;
  const name = cleanName(req.body?.name || 'لاعب');
  const reason = cleanText(req.body?.reason || 'مخالفة قواعد الدردشة', 120);
  await db.banUser({ id: targetId, name, reason, bannedAt: Date.now() });
  for (const [sid, u] of onlineUsers.entries()) {
    if (u.userId === targetId) {
      const sock = io.sockets.sockets.get(sid);
      if (sock) {
        sock.emit('user:banned', { reason });
        sock.disconnect(true);
      }
    }
  }
  res.json({ ok: true });
}));

app.delete('/api/admin/bans/:userId', requireAdmin, asyncHandler(async (req, res) => {
  await db.unbanUser(req.params.userId);
  res.json({ ok: true });
}));

app.delete('/api/admin/rooms/:code', requireAdmin, (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  const room = rooms.get(code);
  if (room) {
    io.to(code).emit('room:closed', { code, reason: 'تم إغلاق الغرفة من قِبل الإدارة.' });
    for (const p of room.players) {
      const u = onlineUsers.get(p.socketId);
      if (u) u.roomCode = null;
      const sock = io.sockets.sockets.get(p.socketId);
      if (sock) sock.leave(code);
    }
    rooms.delete(code);
    broadcastPresenceAndRooms();
  }
  res.json({ ok: true });
});

app.post('/api/admin/reports/:id/resolve', requireAdmin, asyncHandler(async (req, res) => {
  await db.resolveReport(req.params.id);
  res.json({ ok: true });
}));

app.post('/api/admin/announcement', requireAdmin, asyncHandler(async (req, res) => {
  const text = cleanText(req.body?.text || '', 240);
  settingsCache.announcement = text;
  await db.setSetting('announcement', text);
  if (text) {
    const sysMsg = {
      id: uid('ann'),
      type: 'system',
      text: `📢 إعلان الإدارة: ${text}`,
      ts: Date.now()
    };
    await db.addGlobalMessage(sysMsg);
    io.emit('chat:global:new', sysMsg);
  }
  broadcastPresenceAndRooms();
  res.json({ ok: true, announcement: text });
}));

app.post('/api/admin/maintenance', requireAdmin, asyncHandler(async (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  settingsCache.maintenanceMode = enabled;
  await db.setSetting('maintenanceMode', enabled);
  broadcastPresenceAndRooms();
  res.json({ ok: true, maintenanceMode: enabled });
}));

// ==================== SOCKET.IO SERVER ====================
const server = http.createServer(app);
const io = new Server(server, { cors: corsOptions });

io.on('connection', async (socket) => {
  try {
    const auth = socket.handshake.auth || {};
    const userId = cleanText(auth.userId || uid('u'), 64);
    const name = cleanName(auth.name || 'لاعب');
    const avatar = cleanText(auth.avatar || '😀', 4);

    if (await db.isBanned(userId)) {
      socket.emit('user:banned', { reason: 'حسابك محظور من استخدام الخادم.' });
      socket.disconnect(true);
      return;
    }

    onlineUsers.set(socket.id, {
      socketId: socket.id,
      userId,
      name,
      avatar,
      roomCode: null,
      connectedAt: Date.now()
    });

    const history = await db.getGlobalMessages(80);
    socket.emit('chat:global:history', history);
    socket.emit('rooms:public', getPublicRoomsList());
    broadcastPresenceAndRooms();
  } catch (err) {
    console.error('[SOCKET CONNECT ERROR]', err.message);
  }

  socket.on('profile:update', (payload) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;
    user.name = cleanName(payload?.name || user.name);
    user.avatar = cleanText(payload?.avatar || user.avatar, 4);

    if (user.roomCode && rooms.has(user.roomCode)) {
      const room = rooms.get(user.roomCode);
      const rp = room.players.find((p) => p.socketId === socket.id);
      if (rp) {
        rp.name = user.name;
        rp.avatar = user.avatar;
        io.to(room.code).emit('room:state', safeRoomPayload(room));
      }
    }
    broadcastPresenceAndRooms();
  });

  socket.on('room:create', async (payload, ack) => {
    const user = onlineUsers.get(socket.id);
    if (!user || (await db.isBanned(user.userId))) return ack?.({ ok: false, error: 'غير مسموح' });
    if (settingsCache.maintenanceMode) {
      return ack?.({ ok: false, error: 'التطبيق في وضع الصيانة مؤقتاً.' });
    }

    removeSocketFromRoom(socket);

    const code = generateRoomCode();
    const roomName = cleanText(payload?.name || `غرفة ${user.name}`, 28);
    const isPublic = Boolean(payload?.isPublic);
    const room = {
      code,
      name: roomName,
      isPublic,
      hostId: user.userId,
      players: [
        { socketId: socket.id, id: user.userId, name: user.name, avatar: user.avatar, symbol: 'X' }
      ],
      board: Array(9).fill(null),
      turn: 'X',
      starter: 'X',
      gameOver: false,
      result: null,
      scores: { X: 0, O: 0, draw: 0 },
      messages: [
        {
          id: uid('sys'),
          type: 'system',
          text: `تم إنشاء الغرفة "${roomName}" بالكود ${code}. شارك الكود أو الرابط مع صديقك!`,
          ts: Date.now()
        }
      ]
    };

    rooms.set(code, room);
    db.incStat('totalRoomsCreated', 1).catch(() => {});

    user.roomCode = code;
    socket.join(code);

    const payloadRoom = safeRoomPayload(room);
    ack?.({ ok: true, room: payloadRoom, mySymbol: 'X' });
    io.to(code).emit('room:state', payloadRoom);
    broadcastPresenceAndRooms();
  });

  socket.on('room:join', async (payload, ack) => {
    const user = onlineUsers.get(socket.id);
    if (!user || (await db.isBanned(user.userId))) return ack?.({ ok: false, error: 'غير مسموح' });
    if (settingsCache.maintenanceMode) {
      return ack?.({ ok: false, error: 'التطبيق في وضع الصيانة مؤقتاً.' });
    }

    const code = cleanText(payload?.code || '', 12).toUpperCase();
    const room = rooms.get(code);
    if (!room) return ack?.({ ok: false, error: `الغرفة ${code} غير موجودة أو أُغلقت.` });

    if (room.players.some((p) => p.socketId === socket.id)) {
      const me = room.players.find((p) => p.socketId === socket.id);
      return ack?.({ ok: true, room: safeRoomPayload(room), mySymbol: me.symbol });
    }
    if (room.players.length >= 2) {
      return ack?.({ ok: false, error: 'الغرفة ممتلئة حالياً (2/2 لاعبين).' });
    }

    removeSocketFromRoom(socket);

    const usedSymbols = room.players.map((p) => p.symbol);
    const symbol = usedSymbols.includes('X') ? 'O' : 'X';
    room.players.push({ socketId: socket.id, id: user.userId, name: user.name, avatar: user.avatar, symbol });

    user.roomCode = code;
    socket.join(code);

    pushRoomSystemMessage(room, `انضم ${user.name} إلى الغرفة!`);
    const payloadRoom = safeRoomPayload(room);
    ack?.({ ok: true, room: payloadRoom, mySymbol: symbol });
    io.to(code).emit('room:state', payloadRoom);
    broadcastPresenceAndRooms();
  });

  socket.on('room:leave', () => {
    removeSocketFromRoom(socket);
  });

  socket.on('room:move', (payload) => {
    const user = onlineUsers.get(socket.id);
    if (!user || !user.roomCode) return;
    const room = rooms.get(user.roomCode);
    if (!room || room.gameOver || room.players.length < 2) return;

    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player || player.symbol !== room.turn) return;

    const index = Number(payload?.index);
    if (!Number.isInteger(index) || index < 0 || index > 8 || room.board[index]) return;

    room.board[index] = player.symbol;
    const result = checkWinner(room.board);

    if (result) {
      room.gameOver = true;
      room.result = result;
      db.incStat('totalMatches', 1).catch(() => {});

      if (result.winner === 'draw') {
        room.scores.draw += 1;
        pushRoomSystemMessage(room, 'انتهت الجولة بالتعادل! 🤝');
      } else {
        room.scores[result.winner] += 1;
        const winnerObj = room.players.find((p) => p.symbol === result.winner);
        pushRoomSystemMessage(room, `فاز ${winnerObj ? winnerObj.name : result.winner} بهذه الجولة! 🎉`);
      }
    } else {
      room.turn = room.turn === 'X' ? 'O' : 'X';
    }

    io.to(room.code).emit('room:state', safeRoomPayload(room));
  });

  socket.on('room:new_round', () => {
    const user = onlineUsers.get(socket.id);
    if (!user || !user.roomCode) return;
    const room = rooms.get(user.roomCode);
    if (!room) return;

    room.board = Array(9).fill(null);
    room.gameOver = false;
    room.result = null;
    room.starter = room.starter === 'X' ? 'O' : 'X';
    room.turn = room.starter;
    io.to(room.code).emit('room:state', safeRoomPayload(room));
  });

  socket.on('room:reset_scores', () => {
    const user = onlineUsers.get(socket.id);
    if (!user || !user.roomCode) return;
    const room = rooms.get(user.roomCode);
    if (!room) return;

    room.scores = { X: 0, O: 0, draw: 0 };
    room.board = Array(9).fill(null);
    room.gameOver = false;
    room.result = null;
    room.starter = 'X';
    room.turn = 'X';
    pushRoomSystemMessage(room, `صفّر ${user.name} النتيجة وبدأ مباراة جديدة.`);
    io.to(room.code).emit('room:state', safeRoomPayload(room));
  });

  socket.on('room:chat', async (payload) => {
    const user = onlineUsers.get(socket.id);
    if (!user || !user.roomCode || (await db.isBanned(user.userId))) return;
    const room = rooms.get(user.roomCode);
    if (!room) return;

    const now = Date.now();
    const key = `room:${user.userId}`;
    if (now - (chatCooldowns.get(key) || 0) < 550) return;
    chatCooldowns.set(key, now);

    const text = cleanText(payload?.text, 240);
    if (!text) return;

    const msg = {
      id: uid('m'),
      type: 'user',
      senderId: user.userId,
      senderName: user.name,
      senderAvatar: user.avatar,
      text,
      ts: now
    };
    room.messages.push(msg);
    if (room.messages.length > 100) room.messages.shift();
    db.incStat('totalMessages', 1).catch(() => {});

    io.to(room.code).emit('room:chat', { code: room.code, msg });
  });

  socket.on('chat:global', async (payload) => {
    const user = onlineUsers.get(socket.id);
    if (!user || (await db.isBanned(user.userId))) return;
    if (settingsCache.maintenanceMode) {
      socket.emit('chat:error', { error: 'المحادثة العالمية في وضع الصيانة مؤقتاً.' });
      return;
    }

    const now = Date.now();
    const key = `global:${user.userId}`;
    if (now - (chatCooldowns.get(key) || 0) < 650) {
      socket.emit('chat:error', { error: 'انتظر لحظة قبل إرسال رسالة أخرى.' });
      return;
    }
    chatCooldowns.set(key, now);

    const text = cleanText(payload?.text, 240);
    if (!text) return;

    const msg = {
      id: uid('g'),
      type: 'user',
      senderId: user.userId,
      senderName: user.name,
      senderAvatar: user.avatar,
      text,
      ts: now
    };
    await db.addGlobalMessage(msg);
    await db.incStat('totalMessages', 1);

    io.emit('chat:global:new', msg);
  });

  socket.on('chat:report', async (payload, ack) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;
    const messageId = String(payload?.messageId || '');
    const targetMsg = await db.findGlobalMessage(messageId);
    if (!targetMsg || targetMsg.type !== 'user') {
      return ack?.({ ok: false, error: 'الرسالة غير موجودة' });
    }

    await db.addReport({
      id: uid('rep'),
      messageId: targetMsg.id,
      messageText: targetMsg.text,
      reportedUserId: targetMsg.senderId,
      reportedUserName: targetMsg.senderName,
      reporterId: user.userId,
      reporterName: user.name,
      reason: cleanText(payload?.reason || 'محتوى غير لائق', 120),
      ts: Date.now(),
      status: 'open'
    });
    ack?.({ ok: true });
  });

  socket.on('disconnect', () => {
    removeSocketFromRoom(socket);
    onlineUsers.delete(socket.id);
    broadcastPresenceAndRooms();
  });
});

// ==================== BOOTSTRAP ====================
async function start() {
  db = await initDatabase();
  settingsCache = await db.getSettings();

  server.listen(PORT, () => {
    console.log(`[DB] Connected driver: ${db.driver} (${db.location})`);
    console.log(`XO Arena server listening on http://localhost:${PORT}`);
    console.log(`Admin dashboard: http://localhost:${PORT}/admin`);
    console.log(`Privacy policy:  http://localhost:${PORT}/privacy-policy`);
  });

  const shutdown = async () => {
    try {
      server.close();
      await db.close();
    } catch (_) {}
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('Failed to start XO Arena server:', err);
  process.exit(1);
});
