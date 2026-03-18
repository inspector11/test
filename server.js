const express = require('express');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const DB_PATH = path.join(__dirname, 'data.json');
const onlineUsers = new Map(); // username -> socket.id

const loadDb = () => {
  if (!fs.existsSync(DB_PATH)) {
    return { users: [], dialogs: {} };
  }

  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { users: [], dialogs: {} };
  }
};

const saveDb = (db) => {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
};

const db = loadDb();

const dialogIdFor = (a, b) => [a, b].sort((x, y) => x.localeCompare(y)).join('::');

const ensureDialog = (userA, userB) => {
  const dialogId = dialogIdFor(userA, userB);
  if (!db.dialogs[dialogId]) {
    db.dialogs[dialogId] = {
      members: [userA, userB].sort((x, y) => x.localeCompare(y)),
      messages: []
    };
  }
  return dialogId;
};

const buildUserListFor = (currentUser) =>
  db.users
    .filter((username) => username !== currentUser)
    .map((username) => ({
      username,
      online: onlineUsers.has(username)
    }));

const emitUsersList = (username) => {
  const socketId = onlineUsers.get(username);
  if (!socketId) return;
  io.to(socketId).emit('usersList', buildUserListFor(username));
};

const emitUsersListForAllOnline = () => {
  [...onlineUsers.keys()].forEach(emitUsersList);
};

app.use(express.static('public'));

io.on('connection', (socket) => {
  socket.on('registerUser', (name, ack) => {
    const username = (name || '').toString().trim();

    if (!username) {
      ack?.({ ok: false, error: 'Введите имя пользователя.' });
      return;
    }

    if (username.includes('::')) {
      ack?.({ ok: false, error: 'Имя содержит недопустимые символы.' });
      return;
    }

    if (onlineUsers.has(username)) {
      ack?.({ ok: false, error: 'Пользователь с таким именем уже онлайн.' });
      return;
    }

    if (!db.users.includes(username)) {
      db.users.push(username);
      saveDb(db);
    }

    socket.data.username = username;
    onlineUsers.set(username, socket.id);

    ack?.({ ok: true, username, users: buildUserListFor(username) });

    emitUsersListForAllOnline();
  });

  socket.on('openDialog', (peerUsername, ack) => {
    const author = socket.data.username;
    const peer = (peerUsername || '').toString().trim();

    if (!author) {
      ack?.({ ok: false, error: 'Сначала авторизуйтесь.' });
      return;
    }

    if (!peer || peer === author) {
      ack?.({ ok: false, error: 'Выберите собеседника.' });
      return;
    }

    if (!db.users.includes(peer)) {
      ack?.({ ok: false, error: 'Собеседник не найден.' });
      return;
    }

    const dialogId = ensureDialog(author, peer);
    saveDb(db);

    ack?.({
      ok: true,
      dialogId,
      peer,
      peerOnline: onlineUsers.has(peer),
      messages: db.dialogs[dialogId].messages
    });
  });

  socket.on('sendPrivateMessage', ({ to, text }, ack) => {
    const from = socket.data.username;
    const peer = (to || '').toString().trim();
    const messageText = (text || '').toString().trim();

    if (!from) {
      ack?.({ ok: false, error: 'Сначала авторизуйтесь.' });
      return;
    }

    if (!peer || peer === from || !db.users.includes(peer)) {
      ack?.({ ok: false, error: 'Неверный получатель.' });
      return;
    }

    if (!messageText) {
      ack?.({ ok: false, error: 'Сообщение пустое.' });
      return;
    }

    const dialogId = ensureDialog(from, peer);
    const payload = {
      from,
      to: peer,
      text: messageText,
      createdAt: new Date().toISOString()
    };

    db.dialogs[dialogId].messages.push(payload);
    saveDb(db);

    const authorSocketId = onlineUsers.get(from);
    const peerSocketId = onlineUsers.get(peer);

    if (authorSocketId) {
      io.to(authorSocketId).emit('dialogMessage', { dialogId, message: payload });
    }

    if (peerSocketId) {
      io.to(peerSocketId).emit('dialogMessage', { dialogId, message: payload });
    }

    ack?.({ ok: true });
  });

  socket.on('disconnect', () => {
    const username = socket.data.username;
    if (!username) return;

    onlineUsers.delete(username);
    emitUsersListForAllOnline();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Messenger started on http://localhost:${PORT}`);
});
