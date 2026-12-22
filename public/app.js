(() => {
  const WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  const AVATARS = ['😀', '😎', '🦊', '🐱', '🚀', '⚡', '🎮', '👑', '🔥', '🌟', '🐼', '🦁'];
  const KEYS = {
    profile: 'xo_arena_profile',
    theme: 'xo_arena_theme',
    blocked: 'xo_arena_blocked_users',
    rules: 'xo_arena_rules_ok',
    serverUrl: 'xo_server_url'
  };

  function getJson(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function setJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function fmtTime(ts) {
    try { return new Date(ts).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }); }
    catch (_) { return ''; }
  }
  function newUid() {
    return `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  const savedProfile = getJson(KEYS.profile, null);
  const state = {
    profile: savedProfile || {
      id: newUid(),
      name: `لاعب_${Math.floor(100 + Math.random() * 899)}`,
      avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)]
    },
    selectedAvatar: '😀',
    theme: localStorage.getItem(KEYS.theme) || 'dark',
    soundOn: true,
    connected: false,
    onlineCount: 0,
    maintenanceMode: false,
    dismissedAnn: '',
    blockedUsers: new Set(getJson(KEYS.blocked, [])),

    mode: 'ai',            // 'ai' | 'pvp' | 'room'
    difficulty: 'medium',
    board: Array(9).fill(null),
    turn: 'X',
    starter: 'X',
    gameOver: false,
    aiThinking: false,
    result: null,
    scores: { X: 0, O: 0, draw: 0 },

    room: null,
    mySymbol: 'X',
    publicRooms: [],
    globalMessages: [],

    desktopView: 'play',
    mobileTab: 'play',
    activeChat: 'global',
    unreadRoom: 0,
    unreadGlobal: 0
  };

  setJson(KEYS.profile, state.profile);
  if (state.theme === 'light') document.documentElement.setAttribute('data-theme', 'light');

  const $ = (id) => document.getElementById(id);
  const els = {
    connDot: $('conn-dot'),
    connText: $('conn-text'),
    hdrAvatar: $('hdr-avatar'),
    hdrName: $('hdr-name'),
    btnProfile: $('btn-profile'),
    btnTheme: $('btn-theme'),
    btnSound: $('btn-sound'),
    annBar: $('announcement-bar'),
    annText: $('announcement-text'),
    btnDismissAnn: $('btn-dismiss-ann'),
    maintBar: $('maintenance-bar'),

    leftCol: $('left-col'),
    rightCol: $('right-col'),
    deskPlay: $('desk-play'),
    deskRooms: $('desk-rooms'),
    deskRoomBadge: $('desk-room-badge'),
    deskRoomCode: $('desk-room-code'),
    viewPlay: $('view-play'),
    viewRooms: $('view-rooms'),

    modeAi: $('mode-ai'),
    modePvp: $('mode-pvp'),
    modeRoom: $('mode-room'),
    difficulty: $('difficulty'),
    btnCopyQuick: $('btn-copy-quick'),
    roomWaitBar: $('room-wait-bar'),
    roomWaitMsg: $('room-wait-msg'),
    btnOpenRoomsInline: $('btn-open-rooms-inline'),

    cardX: $('card-x'),
    cardO: $('card-o'),
    lblX: $('lbl-x'),
    lblO: $('lbl-o'),
    valX: $('val-x'),
    valO: $('val-o'),
    valDraw: $('val-draw'),
    statusBox: $('status-box'),
    statusText: $('status-text'),
    mySymPill: $('my-sym-pill'),
    mySymVal: $('my-sym-val'),
    board: $('board'),
    winSvg: $('win-svg'),
    btnLeaveRoomGame: $('btn-leave-room-game'),
    btnResetScores: $('btn-reset-scores'),
    btnNewRound: $('btn-new-round'),

    lobbyEmpty: $('lobby-empty'),
    lobbyActive: $('lobby-active'),
    createName: $('create-name'),
    createPublic: $('create-public'),
    btnCreateRoom: $('btn-create-room'),
    joinCode: $('join-code'),
    btnJoinRoom: $('btn-join-room'),
    lobbyError: $('lobby-error'),
    publicCount: $('public-count'),
    publicRoomsList: $('public-rooms-list'),
    roomTitle: $('room-title'),
    roomCodeBig: $('room-code-big'),
    btnCopyCode: $('btn-copy-code'),
    btnCopyLink: $('btn-copy-link'),
    btnShareInvite: $('btn-share-invite'),
    roomPcount: $('room-pcount'),
    roomPlayersList: $('room-players-list'),
    btnGoBoard: $('btn-go-board'),
    btnLeaveRoomLobby: $('btn-leave-room-lobby'),

    ctabRoom: $('ctab-room'),
    ctabGlobal: $('ctab-global'),
    unreadRoom: $('unread-room'),
    unreadGlobal: $('unread-global'),
    mUnreadRoom: $('m-unread-room'),
    mUnreadGlobal: $('m-unread-global'),
    chatMetaTitle: $('chat-meta-title'),
    chatMetaCount: $('chat-meta-count'),
    roomChatEmpty: $('room-chat-empty'),
    btnEmptyRooms: $('btn-empty-rooms'),
    chatMessages: $('chat-messages'),
    quickBar: $('quick-bar'),
    chatForm: $('chat-form'),
    chatInput: $('chat-input'),

    profileModal: $('profile-modal'),
    btnCloseProfile: $('btn-close-profile'),
    profileName: $('profile-name'),
    avatarGrid: $('avatar-grid'),
    btnSaveProfile: $('btn-save-profile'),
    rulesModal: $('rules-modal'),
    btnAcceptRules: $('btn-accept-rules'),
    btnShowRules: $('btn-show-rules'),
    serverModal: $('server-modal'),
    btnServerCfg: $('btn-server-cfg'),
    btnCloseServer: $('btn-close-server'),
    serverUrlInput: $('server-url-input'),
    btnSaveServer: $('btn-save-server'),
    toast: $('toast')
  };

  let toastTimer = null;
  let audioCtx = null;
  let aiTimer = null;
  let socket = null;

  const pendingInviteRoom = new URLSearchParams(window.location.search).get('room');

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
  }

  function playTone(freq, dur = 0.08, type = 'sine', vol = 0.06, delay = 0) {
    if (!state.soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime + delay;
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t);
      o.stop(t + dur + 0.01);
    } catch (_) {}
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => showToast(text));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast(label); } catch (_) { showToast('تعذر النسخ'); }
      ta.remove();
    }
  }

  function getInviteUrl(code) {
    const base = window.location.origin + window.location.pathname;
    return `${base}?room=${encodeURIComponent(code)}`;
  }

  // ==================== SOCKET CONNECTION ====================
  function connectSocket() {
    if (typeof io === 'undefined') {
      els.connDot.className = 'status-dot offline';
      els.connText.textContent = 'بدون اتصال';
      return;
    }
    if (socket) {
      try { socket.disconnect(); } catch (_) {}
    }

    const customUrl = (localStorage.getItem(KEYS.serverUrl) || window.XO_SERVER_URL || '').trim();
    const targetUrl = customUrl || undefined;

    socket = io(targetUrl, {
      auth: {
        userId: state.profile.id,
        name: state.profile.name,
        avatar: state.profile.avatar
      },
      reconnectionAttempts: 10
    });

    socket.on('connect', () => {
      state.connected = true;
      els.connDot.className = 'status-dot online';
      els.connText.textContent = 'متصل';
      if (pendingInviteRoom && !state.room) {
        joinRoom(pendingInviteRoom);
      }
    });

    socket.on('disconnect', () => {
      state.connected = false;
      els.connDot.className = 'status-dot offline';
      els.connText.textContent = 'غير متصل';
    });

    socket.on('presence:update', (data) => {
      state.onlineCount = data.onlineCount || 0;
      state.maintenanceMode = Boolean(data.maintenanceMode);
      els.maintBar.classList.toggle('hidden', !state.maintenanceMode);
      const ann = data.announcement || '';
      if (ann && ann !== state.dismissedAnn) {
        els.annText.textContent = ann;
        els.annBar.classList.remove('hidden');
      } else {
        els.annBar.classList.add('hidden');
      }
      renderChat();
    });

    socket.on('rooms:public', (list) => {
      state.publicRooms = Array.isArray(list) ? list : [];
      renderLobby();
    });

    socket.on('room:state', (room) => {
      const prevGameOver = state.room ? state.room.gameOver : false;
      const prevBoardFilled = state.room ? state.room.board.filter(Boolean).length : 0;
      state.room = room;
      const me = room.players.find((p) => p.id === state.profile.id);
      if (me) state.mySymbol = me.symbol;

      if (state.mode === 'room') {
        const newFilled = room.board.filter(Boolean).length;
        if (newFilled > prevBoardFilled) playTone(420, 0.08, 'triangle', 0.07);
        if (room.gameOver && !prevGameOver && room.result) {
          if (room.result.winner === 'draw') {
            playTone(300, 0.12, 'sine', 0.06, 0);
          } else {
            const win = room.result.winner === state.mySymbol;
            playTone(win ? 523 : 320, 0.12, 'triangle', 0.07, 0);
            playTone(win ? 784 : 250, 0.18, 'triangle', 0.08, 0.11);
          }
        }
        renderGame();
      }
      renderLobby();
      renderChat();
    });

    socket.on('room:chat', ({ code, msg }) => {
      if (!state.room || state.room.code !== code) return;
      if (!state.room.messages.some((m) => m.id === msg.id)) {
        state.room.messages.push(msg);
      }
      if (state.activeChat !== 'room' || (window.innerWidth < 960 && state.mobileTab !== 'room-chat')) {
        state.unreadRoom += 1;
      }
      if (msg.type === 'user' && msg.senderId !== state.profile.id) playTone(640, 0.06, 'sine', 0.04);
      renderChat();
    });

    socket.on('room:closed', ({ reason }) => {
      state.room = null;
      if (state.mode === 'room') state.mode = 'ai';
      showToast(reason || 'تم إغلاق الغرفة');
      renderAll();
    });

    socket.on('chat:global:history', (history) => {
      state.globalMessages = Array.isArray(history) ? history : [];
      renderChat();
    });

    socket.on('chat:global:new', (msg) => {
      if (!state.globalMessages.some((m) => m.id === msg.id)) {
        state.globalMessages.push(msg);
      }
      if (state.activeChat !== 'global' || (window.innerWidth < 960 && state.mobileTab !== 'global-chat')) {
        state.unreadGlobal += 1;
      }
      if (msg.type === 'user' && msg.senderId !== state.profile.id) playTone(660, 0.05, 'sine', 0.035);
      renderChat();
    });

    socket.on('chat:global:deleted', ({ id }) => {
      state.globalMessages = state.globalMessages.filter((m) => m.id !== id);
      renderChat();
    });

    socket.on('chat:error', ({ error }) => showToast(error));
    socket.on('user:kicked', ({ reason }) => {
      showToast(reason || 'تم إخراجك من الخادم');
    });
    socket.on('user:banned', ({ reason }) => {
      state.connected = false;
      els.connDot.className = 'status-dot offline';
      els.connText.textContent = 'محظور';
      showToast(reason || 'حسابك محظور');
    });
  }

  // ==================== GAME ENGINE ====================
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

  function minimax(board, isMax, depth) {
    const res = checkWinner(board);
    if (res) {
      if (res.winner === 'O') return 10 - depth;
      if (res.winner === 'X') return depth - 10;
      return 0;
    }
    let best = isMax ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = isMax ? 'O' : 'X';
        const s = minimax(board, !isMax, depth + 1);
        board[i] = null;
        best = isMax ? Math.max(best, s) : Math.min(best, s);
      }
    }
    return best;
  }

  function pickImmediate(board, player) {
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = player;
        const r = checkWinner(board);
        board[i] = null;
        if (r && r.winner === player) return i;
      }
    }
    return null;
  }

  function pickAiMove() {
    const avail = state.board.map((v, i) => v ? null : i).filter((v) => v !== null);
    if (!avail.length) return null;
    if (state.difficulty === 'easy') return avail[Math.floor(Math.random() * avail.length)];
    if (state.difficulty === 'medium') {
      const w = pickImmediate(state.board, 'O');
      if (w !== null) return w;
      const b = pickImmediate(state.board, 'X');
      if (b !== null && Math.random() < 0.78) return b;
      return avail[Math.floor(Math.random() * avail.length)];
    }
    let bestScore = -Infinity;
    let bestMoves = [];
    for (const i of avail) {
      state.board[i] = 'O';
      const sc = minimax(state.board, false, 0);
      state.board[i] = null;
      if (sc > bestScore) { bestScore = sc; bestMoves = [i]; }
      else if (sc === bestScore) bestMoves.push(i);
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  function markSvg(player) {
    if (player === 'X') {
      return `<svg viewBox="0 0 64 64" width="54" height="54" fill="none" stroke="var(--x-color)" stroke-width="7.5" stroke-linecap="round">
        <line class="mark-line" x1="15" y1="15" x2="49" y2="49" />
        <line class="mark-line d2" x1="49" y1="15" x2="15" y2="49" />
      </svg>`;
    }
    return `<svg viewBox="0 0 64 64" width="54" height="54" fill="none" stroke="var(--o-color)" stroke-width="7.5" stroke-linecap="round">
      <circle class="mark-circle" cx="32" cy="32" r="19" />
    </svg>`;
  }

  function drawWinLine(line, skipAnim = false) {
    if (!line) { els.winSvg.innerHTML = ''; return; }
    const btns = els.board.querySelectorAll('button');
    const b1 = btns[line[0]];
    const b2 = btns[line[2]];
    if (!b1 || !b2) return;
    const br = els.board.getBoundingClientRect();
    if (!br.width) return;
    const r1 = b1.getBoundingClientRect();
    const r2 = b2.getBoundingClientRect();
    const x1 = r1.left - br.left + r1.width / 2;
    const y1 = r1.top - br.top + r1.height / 2;
    const x2 = r2.left - br.left + r2.width / 2;
    const y2 = r2.top - br.top + r2.height / 2;
    els.winSvg.setAttribute('viewBox', `0 0 ${br.width} ${br.height}`);
    els.winSvg.innerHTML = `<line class="${skipAnim ? '' : 'win-line'}" pathLength="100" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--success)" stroke-width="9" stroke-linecap="round" />`;
  }

  function initBoardDom() {
    els.board.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell-btn';
      btn.dataset.index = String(i);
      btn.addEventListener('click', () => onCellClick(i));
      els.board.appendChild(btn);
    }
  }

  function activeGameView() {
    if (state.mode === 'room' && state.room) {
      return {
        board: state.room.board,
        turn: state.room.turn,
        gameOver: state.room.gameOver,
        result: state.room.result,
        scores: state.room.scores,
        ready: state.room.players.length >= 2
      };
    }
    return {
      board: state.board,
      turn: state.turn,
      gameOver: state.gameOver,
      result: state.result,
      scores: state.scores,
      ready: state.mode !== 'room'
    };
  }

  function onCellClick(idx) {
    if (state.mode === 'room') {
      if (!state.room || !socket || !state.connected) return;
      if (state.room.gameOver || state.room.players.length < 2) return;
      if (state.room.turn !== state.mySymbol || state.room.board[idx]) return;
      socket.emit('room:move', { index: idx });
      return;
    }

    if (state.gameOver || state.aiThinking || state.board[idx]) return;
    if (state.mode === 'ai' && state.turn !== 'X') return;
    makeLocalMove(idx);
  }

  function makeLocalMove(idx) {
    const p = state.turn;
    state.board[idx] = p;
    playTone(p === 'X' ? 460 : 340, 0.08, 'triangle', 0.07);
    const res = checkWinner(state.board);
    if (res) {
      state.gameOver = true;
      state.result = res;
      if (res.winner === 'draw') state.scores.draw += 1;
      else state.scores[res.winner] += 1;
      renderGame();
      return;
    }
    state.turn = p === 'X' ? 'O' : 'X';
    if (state.mode === 'ai' && state.turn === 'O') {
      state.aiThinking = true;
      renderGame();
      aiTimer = setTimeout(() => {
        state.aiThinking = false;
        const m = pickAiMove();
        if (m !== null && !state.gameOver) makeLocalMove(m);
      }, 360);
    } else {
      renderGame();
    }
  }

  function renderGame() {
    els.modeAi.classList.toggle('active', state.mode === 'ai');
    els.modePvp.classList.toggle('active', state.mode === 'pvp');
    els.modeRoom.classList.toggle('active', state.mode === 'room');
    els.difficulty.classList.toggle('hidden', state.mode !== 'ai');

    const inRoom = Boolean(state.room);
    els.btnCopyQuick.classList.toggle('hidden', !(state.mode === 'room' && inRoom));
    if (inRoom) els.btnCopyQuick.textContent = state.room.code;
    els.btnLeaveRoomGame.classList.toggle('hidden', !(state.mode === 'room' && inRoom));
    els.mySymPill.classList.toggle('hidden', !(state.mode === 'room' && inRoom));
    if (inRoom) els.mySymVal.textContent = state.mySymbol;

    const waitShow = state.mode === 'room' && (!inRoom || state.room.players.length < 2);
    els.roomWaitBar.classList.toggle('hidden', !waitShow);
    if (waitShow) {
      els.roomWaitMsg.textContent = inRoom
        ? `في انتظار انضمام صديقك بالكود ${state.room.code}...`
        : 'اختر غرفة أو أنشئ واحدة للعب أونلاين.';
    }

    const g = activeGameView();
    els.valX.textContent = String(g.scores.X);
    els.valO.textContent = String(g.scores.O);
    els.valDraw.textContent = String(g.scores.draw);

    if (state.mode === 'ai') {
      els.lblX.textContent = 'X أنت';
      els.lblO.textContent = 'الجهاز O';
    } else if (state.mode === 'pvp') {
      els.lblX.textContent = 'لاعب X';
      els.lblO.textContent = 'لاعب O';
    } else if (inRoom) {
      const px = state.room.players.find((p) => p.symbol === 'X');
      const po = state.room.players.find((p) => p.symbol === 'O');
      els.lblX.textContent = px ? `X ${px.name}` : 'X ...';
      els.lblO.textContent = po ? `${po.name} O` : 'O ...';
    } else {
      els.lblX.textContent = 'لاعب X';
      els.lblO.textContent = 'لاعب O';
    }

    els.cardX.classList.remove('active-x');
    els.cardO.classList.remove('active-o');
    els.statusBox.className = 'score-box center';

    if (g.result) {
      if (g.result.winner === 'draw') {
        els.statusBox.classList.add('draw');
        els.statusText.textContent = 'تعادل!';
      } else {
        els.statusBox.classList.add('win');
        if (state.mode === 'ai') els.statusText.textContent = g.result.winner === 'X' ? 'كسبت! 🎉' : 'الجهاز كسب';
        else if (state.mode === 'room') els.statusText.textContent = g.result.winner === state.mySymbol ? 'كسبت! 🎉' : 'خصمك كسب';
        else els.statusText.textContent = `${g.result.winner} كسب! 🎉`;
      }
    } else if (state.mode === 'room' && !g.ready) {
      els.statusText.textContent = 'في الانتظار...';
    } else if (state.aiThinking) {
      els.statusText.textContent = 'بيفكر...';
      els.cardO.classList.add('active-o');
    } else {
      const myTurn = state.mode !== 'room' || g.turn === state.mySymbol;
      if (g.turn === 'X') {
        els.cardX.classList.add('active-x');
        els.statusText.textContent = state.mode === 'room' ? (myTurn ? 'دورك (X)' : 'دور خصمك') : (state.mode === 'ai' ? 'دورك (X)' : 'دور X');
      } else {
        els.cardO.classList.add('active-o');
        els.statusText.textContent = state.mode === 'room' ? (myTurn ? 'دورك (O)' : 'دور خصمك') : (state.mode === 'ai' ? 'دور الجهاز' : 'دور O');
      }
    }

    const winLine = g.result ? g.result.line : null;
    drawWinLine(winLine);

    const canClick = !g.gameOver && !state.aiThinking && g.ready && (state.mode === 'room' ? g.turn === state.mySymbol : (state.mode !== 'ai' || g.turn === 'X'));
    els.board.querySelectorAll('button').forEach((btn, i) => {
      const val = g.board[i];
      btn.classList.toggle('win-cell', Boolean(winLine && winLine.includes(i)));
      if (val) {
        btn.disabled = true;
        if (btn.dataset.mark !== val) {
          btn.dataset.mark = val;
          btn.innerHTML = `<span class="mark-pop">${markSvg(val)}</span>`;
        }
      } else {
        btn.dataset.mark = '';
        btn.disabled = !canClick;
        btn.innerHTML = canClick ? `<span class="ghost">${markSvg(g.turn)}</span>` : '';
      }
    });
  }

  // ==================== ROOMS ====================
  function showLobbyErr(msg) {
    if (!msg) { els.lobbyError.classList.add('hidden'); return; }
    els.lobbyError.textContent = msg;
    els.lobbyError.classList.remove('hidden');
  }

  function createRoom() {
    showLobbyErr('');
    if (!socket || !state.connected) {
      showLobbyErr('يجب الاتصال بالخادم أولاً لإنشاء غرفة أونلاين.');
      return;
    }
    socket.emit('room:create', {
      name: els.createName.value,
      isPublic: els.createPublic.checked
    }, (res) => {
      if (!res || !res.ok) {
        showLobbyErr(res?.error || 'تعذر إنشاء الغرفة');
        return;
      }
      state.room = res.room;
      state.mySymbol = res.mySymbol;
      state.mode = 'room';
      showToast(`تم إنشاء الغرفة ${res.room.code}`);
      renderAll();
    });
  }

  function joinRoom(rawCode) {
    showLobbyErr('');
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) { showLobbyErr('اكتب كود الغرفة أولاً'); return; }
    if (!socket || !state.connected) {
      showLobbyErr('يجب الاتصال بالخادم للانضمام للغرفة.');
      return;
    }
    socket.emit('room:join', { code }, (res) => {
      if (!res || !res.ok) {
        showLobbyErr(res?.error || 'تعذر الانضمام');
        return;
      }
      state.room = res.room;
      state.mySymbol = res.mySymbol;
      state.mode = 'room';
      state.desktopView = 'play';
      state.mobileTab = 'play';
      showToast(`انضممت للغرفة ${res.room.code}`);
      renderAll();
    });
  }

  function leaveRoom() {
    if (socket && state.connected && state.room) socket.emit('room:leave');
    state.room = null;
    if (state.mode === 'room') state.mode = 'ai';
    renderAll();
    showToast('غادرت الغرفة');
  }

  function renderLobby() {
    const inRoom = Boolean(state.room);
    els.lobbyEmpty.classList.toggle('hidden', inRoom);
    els.lobbyActive.classList.toggle('hidden', !inRoom);
    els.deskRoomBadge.classList.toggle('hidden', !inRoom);
    if (inRoom) els.deskRoomCode.textContent = state.room.code;

    if (!inRoom) {
      els.publicCount.textContent = `${state.publicRooms.length} غرفة`;
      if (!state.publicRooms.length) {
        els.publicRoomsList.innerHTML = `<div class="banner-bar" style="justify-content:center;">لا توجد غرف مفتوحة حالياً — أنشئ أول غرفة وادعُ صديقك!</div>`;
      } else {
        els.publicRoomsList.innerHTML = state.publicRooms.map((r) => `
          <div class="public-room-row">
            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
              <span class="avatar">${escapeHtml(r.hostAvatar)}</span>
              <div style="min-width:0;">
                <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(r.name)}</div>
                <div style="font-size:12px; color:var(--muted);">المضيف: ${escapeHtml(r.hostName)} · <span dir="ltr" style="font-family:monospace;">${escapeHtml(r.code)}</span></div>
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-join="${escapeHtml(r.code)}">انضمام</button>
          </div>
        `).join('');
        els.publicRoomsList.querySelectorAll('[data-join]').forEach((b) => {
          b.addEventListener('click', () => joinRoom(b.dataset.join));
        });
      }
      return;
    }

    els.roomTitle.textContent = state.room.name;
    els.roomCodeBig.textContent = state.room.code;
    els.roomPcount.textContent = String(state.room.players.length);
    els.btnShareInvite.classList.toggle('hidden', typeof navigator.share !== 'function');

    els.roomPlayersList.innerHTML = [0, 1].map((idx) => {
      const p = state.room.players[idx];
      if (!p) {
        return `<div class="player-slot empty">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="avatar">?</span>
            <div style="font-size:12px;">في انتظار انضمام صديق...</div>
          </div>
        </div>`;
      }
      const isMe = p.id === state.profile.id;
      const color = p.symbol === 'X' ? 'var(--x-color)' : 'var(--o-color)';
      return `<div class="player-slot">
        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
          <span class="avatar">${escapeHtml(p.avatar)}</span>
          <div style="min-width:0;">
            <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(p.name)} ${isMe ? '(أنت)' : ''}</div>
            <div style="font-size:11px; color:var(--muted);">${p.id === state.room.hostId ? 'المضيف' : 'ضيف'}</div>
          </div>
        </div>
        <strong style="color:${color}; font-size:15px;">${p.symbol}</strong>
      </div>`;
    }).join('');
  }

  // ==================== CHAT ====================
  function renderChat() {
    els.ctabRoom.classList.toggle('active', state.activeChat === 'room');
    els.ctabGlobal.classList.toggle('active', state.activeChat === 'global');

    const toggleBadge = (el, n) => { el.classList.toggle('hidden', n === 0); el.textContent = String(n); };
    toggleBadge(els.unreadRoom, state.unreadRoom);
    toggleBadge(els.unreadGlobal, state.unreadGlobal);
    toggleBadge(els.mUnreadRoom, state.unreadRoom);
    toggleBadge(els.mUnreadGlobal, state.unreadGlobal);

    const isRoom = state.activeChat === 'room';
    if (isRoom) {
      els.chatMetaTitle.textContent = state.room ? `غرفة: ${state.room.name} (${state.room.code})` : 'دردشة الغرفة';
      els.chatMetaCount.textContent = state.room ? `${state.room.players.length}/2 لاعبين` : 'غير منضم';
      const empty = !state.room;
      els.roomChatEmpty.classList.toggle('hidden', !empty);
      els.chatMessages.classList.toggle('hidden', empty);
      els.quickBar.classList.toggle('hidden', empty);
      els.chatForm.classList.toggle('hidden', empty);
      if (empty) return;
      renderMessageList(state.room.messages, false);
    } else {
      els.chatMetaTitle.textContent = 'غرفة المحادثة العالمية';
      els.chatMetaCount.textContent = `متصل الآن: ${state.onlineCount}`;
      els.roomChatEmpty.classList.add('hidden');
      els.chatMessages.classList.remove('hidden');
      els.quickBar.classList.remove('hidden');
      els.chatForm.classList.remove('hidden');
      const visible = state.globalMessages.filter((m) => m.type === 'system' || !state.blockedUsers.has(m.senderId));
      renderMessageList(visible, true);
    }
  }

  function renderMessageList(list, isGlobal) {
    els.chatMessages.innerHTML = list.map((m) => {
      if (m.type === 'system') {
        return `<div class="msg-sys">${escapeHtml(m.text)}</div>`;
      }
      const isMe = m.senderId === state.profile.id;
      const actions = !isMe && isGlobal
        ? `<button type="button" class="msg-action" data-report="${escapeHtml(m.id)}">إبلاغ</button>
           <button type="button" class="msg-action" data-block="${escapeHtml(m.senderId)}">حظر</button>`
        : '';
      return `<div class="msg-row ${isMe ? 'me' : ''}">
        ${isMe ? '' : `<span class="avatar" style="width:30px;height:30px;font-size:14px;">${escapeHtml(m.senderAvatar || '😀')}</span>`}
        <div class="msg-body">
          ${isMe ? '' : `<span class="msg-sender">${escapeHtml(m.senderName || 'لاعب')}</span>`}
          <div class="msg-bubble">${escapeHtml(m.text)}</div>
          <div class="msg-foot"><span>${fmtTime(m.ts)}</span>${actions}</div>
        </div>
      </div>`;
    }).join('');
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;

    els.chatMessages.querySelectorAll('[data-report]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!socket || !state.connected) return;
        socket.emit('chat:report', { messageId: btn.dataset.report, reason: 'محتوى غير لائق' }, (res) => {
          showToast(res && res.ok ? 'تم إرسال البلاغ للإدارة' : 'تعذر إرسال البلاغ');
        });
      });
    });

    els.chatMessages.querySelectorAll('[data-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.blockedUsers.add(btn.dataset.block);
        setJson(KEYS.blocked, Array.from(state.blockedUsers));
        showToast('تم حظر المستخدم وإخفاء رسائله');
        renderChat();
      });
    });
  }

  function sendChat(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    if (!socket || !state.connected) {
      showToast('يجب الاتصال بالخادم لإرسال الرسائل');
      return;
    }
    if (state.activeChat === 'room') {
      if (!state.room) return;
      socket.emit('room:chat', { text });
    } else {
      socket.emit('chat:global', { text });
    }
  }

  // ==================== LAYOUT & EVENTS ====================
  function renderLayout() {
    const desktop = window.innerWidth >= 960;
    els.deskPlay.classList.toggle('active', state.desktopView === 'play');
    els.deskRooms.classList.toggle('active', state.desktopView === 'rooms');

    document.querySelectorAll('[data-mtab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mtab === state.mobileTab);
    });

    if (desktop) {
      els.leftCol.classList.remove('hidden');
      els.rightCol.classList.remove('hidden');
      els.viewPlay.classList.toggle('hidden', state.desktopView !== 'play');
      els.viewRooms.classList.toggle('hidden', state.desktopView !== 'rooms');
    } else {
      const showLeft = state.mobileTab === 'play' || state.mobileTab === 'rooms';
      els.leftCol.classList.toggle('hidden', !showLeft);
      els.rightCol.classList.toggle('hidden', showLeft);
      els.viewPlay.classList.toggle('hidden', state.mobileTab !== 'play');
      els.viewRooms.classList.toggle('hidden', state.mobileTab !== 'rooms');
    }

    const g = activeGameView();
    if (g.result && g.result.line) drawWinLine(g.result.line, true);
  }

  function renderProfile() {
    els.hdrAvatar.textContent = state.profile.avatar;
    els.hdrName.textContent = state.profile.name;
    els.btnTheme.textContent = state.theme === 'light' ? '🌙' : '☀️';
    els.btnSound.textContent = state.soundOn ? '🔊' : '🔇';
  }

  function renderAll() {
    renderProfile();
    renderGame();
    renderLobby();
    renderChat();
    renderLayout();
  }

  els.modeAi.addEventListener('click', () => { state.mode = 'ai'; renderGame(); });
  els.modePvp.addEventListener('click', () => { state.mode = 'pvp'; renderGame(); });
  els.modeRoom.addEventListener('click', () => {
    state.mode = 'room';
    if (!state.room) { state.desktopView = 'rooms'; state.mobileTab = 'rooms'; }
    renderAll();
  });
  els.difficulty.addEventListener('change', (e) => { state.difficulty = e.target.value; });

  els.btnNewRound.addEventListener('click', () => {
    if (state.mode === 'room' && state.room && socket && state.connected) {
      socket.emit('room:new_round');
      return;
    }
    if (aiTimer) clearTimeout(aiTimer);
    state.board = Array(9).fill(null);
    state.gameOver = false;
    state.result = null;
    state.aiThinking = false;
    state.starter = state.starter === 'X' ? 'O' : 'X';
    state.turn = state.starter;
    renderGame();
    if (state.mode === 'ai' && state.turn === 'O') {
      state.aiThinking = true;
      renderGame();
      aiTimer = setTimeout(() => {
        state.aiThinking = false;
        const m = pickAiMove();
        if (m !== null) makeLocalMove(m);
      }, 360);
    }
  });

  els.btnResetScores.addEventListener('click', () => {
    if (state.mode === 'room' && state.room && socket && state.connected) {
      socket.emit('room:reset_scores');
      return;
    }
    state.scores = { X: 0, O: 0, draw: 0 };
    state.board = Array(9).fill(null);
    state.gameOver = false;
    state.result = null;
    state.starter = 'X';
    state.turn = 'X';
    renderGame();
  });

  els.btnCreateRoom.addEventListener('click', createRoom);
  els.btnJoinRoom.addEventListener('click', () => joinRoom(els.joinCode.value));
  els.joinCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(els.joinCode.value); });
  els.btnLeaveRoomGame.addEventListener('click', leaveRoom);
  els.btnLeaveRoomLobby.addEventListener('click', leaveRoom);
  els.btnCopyQuick.addEventListener('click', () => state.room && copyText(state.room.code, `تم نسخ الكود: ${state.room.code}`));
  els.btnCopyCode.addEventListener('click', () => state.room && copyText(state.room.code, `تم نسخ الكود: ${state.room.code}`));
  els.btnCopyLink.addEventListener('click', () => {
    if (!state.room) return;
    copyText(getInviteUrl(state.room.code), 'تم نسخ رابط الدعوة ✓');
  });
  els.btnShareInvite.addEventListener('click', () => {
    if (!state.room || !navigator.share) return;
    navigator.share({
      title: 'XO Arena',
      text: `تعالى نلعب XO مع بعض! كود الغرفة: ${state.room.code}`,
      url: getInviteUrl(state.room.code)
    }).catch(() => {});
  });

  els.btnGoBoard.addEventListener('click', () => {
    state.mode = 'room';
    state.desktopView = 'play';
    state.mobileTab = 'play';
    renderAll();
  });
  els.btnOpenRoomsInline.addEventListener('click', () => {
    state.desktopView = 'rooms';
    state.mobileTab = 'rooms';
    renderLayout();
  });
  els.btnEmptyRooms.addEventListener('click', () => {
    state.desktopView = 'rooms';
    state.mobileTab = 'rooms';
    renderLayout();
  });
  els.deskRoomBadge.addEventListener('click', () => {
    state.desktopView = 'rooms';
    renderLayout();
  });
  els.deskPlay.addEventListener('click', () => { state.desktopView = 'play'; renderLayout(); });
  els.deskRooms.addEventListener('click', () => { state.desktopView = 'rooms'; renderLayout(); });

  document.querySelectorAll('[data-mtab]').forEach((b) => {
    b.addEventListener('click', () => {
      state.mobileTab = b.dataset.mtab;
      if (state.mobileTab === 'room-chat') { state.activeChat = 'room'; state.unreadRoom = 0; }
      if (state.mobileTab === 'global-chat') { state.activeChat = 'global'; state.unreadGlobal = 0; }
      renderChat();
      renderLayout();
    });
  });

  els.ctabRoom.addEventListener('click', () => { state.activeChat = 'room'; state.unreadRoom = 0; renderChat(); });
  els.ctabGlobal.addEventListener('click', () => { state.activeChat = 'global'; state.unreadGlobal = 0; renderChat(); });

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendChat(els.chatInput.value);
    els.chatInput.value = '';
  });
  document.querySelectorAll('.quick-chip').forEach((b) => {
    b.addEventListener('click', () => sendChat(b.textContent));
  });

  els.btnDismissAnn.addEventListener('click', () => {
    state.dismissedAnn = els.annText.textContent;
    els.annBar.classList.add('hidden');
  });

  els.btnTheme.addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    if (state.theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem(KEYS.theme, state.theme); } catch (_) {}
    renderProfile();
  });

  els.btnSound.addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    renderProfile();
  });

  // Profile modal
  els.btnProfile.addEventListener('click', () => {
    els.profileName.value = state.profile.name;
    state.selectedAvatar = state.profile.avatar;
    els.avatarGrid.innerHTML = AVATARS.map((av) =>
      `<button type="button" class="avatar-opt ${av === state.selectedAvatar ? 'selected' : ''}" data-av="${av}">${av}</button>`
    ).join('');
    els.avatarGrid.querySelectorAll('[data-av]').forEach((b) => {
      b.addEventListener('click', () => {
        state.selectedAvatar = b.dataset.av;
        els.avatarGrid.querySelectorAll('[data-av]').forEach((x) => x.classList.toggle('selected', x.dataset.av === state.selectedAvatar));
      });
    });
    els.profileModal.classList.remove('hidden');
  });
  els.btnCloseProfile.addEventListener('click', () => els.profileModal.classList.add('hidden'));
  els.btnSaveProfile.addEventListener('click', () => {
    const clean = els.profileName.value.trim();
    if (clean) state.profile.name = clean;
    state.profile.avatar = state.selectedAvatar;
    setJson(KEYS.profile, state.profile);
    if (socket && state.connected) {
      socket.emit('profile:update', { name: state.profile.name, avatar: state.profile.avatar });
    }
    els.profileModal.classList.add('hidden');
    renderAll();
    showToast('تم حفظ ملفك الشخصي');
  });

  // Community rules modal
  els.btnShowRules.addEventListener('click', () => els.rulesModal.classList.remove('hidden'));
  els.btnAcceptRules.addEventListener('click', () => {
    try { localStorage.setItem(KEYS.rules, '1'); } catch (_) {}
    els.rulesModal.classList.add('hidden');
  });

  // Server URL modal (for Capacitor APK/AAB)
  els.btnServerCfg.addEventListener('click', () => {
    els.serverUrlInput.value = localStorage.getItem(KEYS.serverUrl) || '';
    els.serverModal.classList.remove('hidden');
  });
  els.btnCloseServer.addEventListener('click', () => els.serverModal.classList.add('hidden'));
  els.btnSaveServer.addEventListener('click', () => {
    const u = els.serverUrlInput.value.trim();
    try {
      if (u) localStorage.setItem(KEYS.serverUrl, u);
      else localStorage.removeItem(KEYS.serverUrl);
    } catch (_) {}
    els.serverModal.classList.add('hidden');
    connectSocket();
    showToast('تم تحديث رابط الخادم');
  });

  window.addEventListener('resize', renderLayout);

  // Boot
  initBoardDom();
  renderAll();
  connectSocket();
  if (!localStorage.getItem(KEYS.rules)) {
    els.rulesModal.classList.remove('hidden');
  }
})();
