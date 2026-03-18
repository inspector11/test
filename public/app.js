const socket = io();

const authSection = document.getElementById('authSection');
const chatLayout = document.getElementById('chatLayout');
const nameInput = document.getElementById('nameInput');
const loginBtn = document.getElementById('loginBtn');
const statusText = document.getElementById('statusText');
const errorText = document.getElementById('errorText');
const usersList = document.getElementById('usersList');
const dialogTitle = document.getElementById('dialogTitle');
const messages = document.getElementById('messages');
const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');

let currentUser = '';
let selectedPeer = '';
let currentDialogId = '';

const setError = (text = '') => {
  errorText.hidden = !text;
  errorText.textContent = text;
};

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  });

const renderMessage = (message) => {
  const li = document.createElement('li');
  li.className = `message ${message.from === currentUser ? 'message--mine' : ''}`;

  const meta = document.createElement('div');
  meta.className = 'message__meta';
  meta.textContent = `${message.from} • ${formatTime(message.createdAt)}`;

  const body = document.createElement('div');
  body.textContent = message.text;

  li.append(meta, body);
  messages.appendChild(li);
  messages.scrollTop = messages.scrollHeight;
};

const clearDialog = () => {
  messages.innerHTML = '';
};

const renderUsers = (users) => {
  usersList.innerHTML = '';

  users.forEach((user) => {
    const li = document.createElement('li');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = `user-btn ${selectedPeer === user.username ? 'user-btn--active' : ''}`;
    button.textContent = `${user.username}${user.online ? ' • online' : ''}`;

    button.addEventListener('click', () => {
      socket.emit('openDialog', user.username, (result) => {
        if (!result?.ok) {
          setError(result?.error || 'Не удалось открыть диалог.');
          return;
        }

        setError('');
        selectedPeer = result.peer;
        currentDialogId = result.dialogId;
        dialogTitle.textContent = `Диалог с ${selectedPeer}${result.peerOnline ? ' (online)' : ''}`;
        sendBtn.disabled = false;
        messageInput.disabled = false;

        clearDialog();
        result.messages.forEach(renderMessage);
        renderUsers(users);
      });
    });

    li.appendChild(button);
    usersList.appendChild(li);
  });
};

loginBtn.addEventListener('click', () => {
  const username = nameInput.value.trim();
  if (!username) {
    setError('Введите имя пользователя.');
    return;
  }

  socket.emit('registerUser', username, (result) => {
    if (!result?.ok) {
      setError(result?.error || 'Не удалось войти.');
      return;
    }

    currentUser = result.username;
    statusText.textContent = `Вы вошли как ${currentUser}. Выберите собеседника для постоянной переписки.`;
    authSection.hidden = true;
    chatLayout.hidden = false;
    setError('');

    renderUsers(result.users || []);
  });
});

messageForm.addEventListener('submit', (event) => {
  event.preventDefault();

  if (!selectedPeer) {
    setError('Сначала выберите собеседника.');
    return;
  }

  const text = messageInput.value.trim();
  if (!text) return;

  socket.emit('sendPrivateMessage', { to: selectedPeer, text }, (result) => {
    if (!result?.ok) {
      setError(result?.error || 'Не удалось отправить сообщение.');
      return;
    }

    setError('');
    messageInput.value = '';
    messageInput.focus();
  });
});

socket.on('usersList', (users) => {
  renderUsers(users);
});

socket.on('dialogMessage', ({ dialogId, message }) => {
  if (dialogId === currentDialogId) {
    renderMessage(message);
  }
});
