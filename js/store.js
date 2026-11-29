/* =========================================================
   store.js — 상태 · localStorage 영속화
   ========================================================= */
(function (global) {
  'use strict';

  var SO = global.SO = global.SO || {};
  var STORAGE_KEY = 'secretaryOffice.v2';
  var LEGACY_KEY = 'secretaryOffice.v1';

  /* 앱에 내장돼 있던 가짜 Gemini 자동응답 봇 — 화면에서는 감춥니다.
     (DB 노드는 지우지 않습니다. 다른 피클이 남긴 기록은 그대로 둡니다.) */
  var HIDDEN_AGENT_IDS = { 'a-research': 1, 'a-plan': 1 };

  /* 비서실에서 내보낸 비서 — 2026-11-30 태니큐(a-cue-taeny).
     앱 기본 명단·DB /assistants·브라우저 localStorage 캐시 어디에 남아 있어도
     불러올 때 걷어내서 지도·명단·보내는 사람 목록에 다시 나오지 않게 합니다.
     (지난 대화는 메시지 자체에 senderName·senderIcon이 저장돼 있어 그대로 보입니다.) */
  var REMOVED_AGENT_IDS = { 'a-cue-taeny': 1 };

  function isRemovedAgent(id) { return !!REMOVED_AGENT_IDS[id]; }

  /* 캐시된 상태에서 걷어낸 비서 흔적을 지운다. 지웠으면 true. */
  function stripRemovedAgents(raw) {
    if (!raw || typeof raw !== 'object') return false;
    var changed = false;
    var list = raw.assistants;
    if (Array.isArray(list)) {
      var kept = list.filter(function (a) { return !(a && REMOVED_AGENT_IDS[a.id]); });
      if (kept.length !== list.length) { raw.assistants = kept; changed = true; }
    } else if (list && typeof list === 'object') {
      Object.keys(list).forEach(function (k) {
        if (REMOVED_AGENT_IDS[k]) { delete list[k]; changed = true; }
      });
    }
    if (raw.agents && typeof raw.agents === 'object') {
      Object.keys(raw.agents).forEach(function (k) {
        if (REMOVED_AGENT_IDS[k]) { delete raw.agents[k]; changed = true; }
      });
    }
    if (raw.settings && REMOVED_AGENT_IDS[raw.settings.senderId]) {
      raw.settings.senderId = 'me';
      changed = true;
    }
    return changed;
  }

  var ROOM_KEYS = ['office', 'meeting', 'cafe', 'lounge', 'play'];
  var CHAT_ROOMS = ['command', 'main', 'lounge'];

  /* 피클 캐릭터 색 */
  var PALETTE = ['#7dbb74', '#69b26f', '#efc14e', '#ef9b62', '#7fa6d6',
                 '#6f9fdc', '#5b8def', '#84c07a', '#d98fb4', '#9a8ad6'];

  /* ---------- 유틸 ---------- */
  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2, 7);
  }

  function nowTs() { return Date.now(); }

  function str(v, fallback) {
    return (typeof v === 'string' && v) ? v : (fallback || '');
  }

  function me() {
    return { id: 'me', name: '범용', role: '회장님', icon: '👑' };
  }

  /* 아이콘 색을 그대로 몸 색으로 쓰면 누가 누구인지 한눈에 보인다 */
  var ICON_COLORS = {
    '🥒': '#79b96f', '🌱': '#8ec97f', '🍀': '#7fbf74', '🌿': '#7fbf74',
    '🟡': '#eec44d', '🔵': '#6f9fdd', '🟦': '#5b86e0', '🍊': '#ef9a60',
    '🧭': '#7fa6d6', '📊': '#8fa7c8', '🎯': '#d98f8f', '🧠': '#b79fd9',
    '🐣': '#f2cf6b', '🦉': '#b49a7c', '☕': '#c39a72', '📎': '#b8b09a',
    '🗂️': '#c2b394', '✍️': '#c39a7c', '🎮': '#8aa9d6', '🛰️': '#9db4d4'
  };

  function colorFor(id, index, icon) {
    if (icon && ICON_COLORS[icon]) return ICON_COLORS[icon];
    var h = 0;
    var s = String(id || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
    return PALETTE[(h + (index || 0)) % PALETTE.length];
  }

  /* 실제로 비서실에 있는 피클·비서 명단 (DB /assistants 가 비어 있어도 이 명단으로 시작) */
  function defaultAssistants() {
    return [
      { id: 'a-yong', name: '용이', role: '피클 · 총괄', icon: '🥒', pickle: true, createdAt: 1 },
      { id: 'a-pickle-taeny', name: '태니', role: '피클 · 비서', icon: '🌱', pickle: true, createdAt: 2 },
      { id: 'a-dani', name: '다니', role: '피클 · 비서', icon: '🟡', pickle: true, createdAt: 3 },
      { id: 'a-keyring', name: '키링', role: '피클 · 문서', icon: '🍊', pickle: true, createdAt: 4 },
      { id: 'a-instinct', name: '인스팅트', role: '피클 · 탐색', icon: '🧭', pickle: true, createdAt: 5 },
      { id: 'a-tanidani', name: '태니다니', role: '피클 · 비서', icon: '🔵', pickle: true, createdAt: 6 }
    ];
  }

  function seed() {
    return {
      version: 2,
      officeName: '범용님 합동 비서실',
      rooms: {
        command: { name: '지휘실', icon: '🎯', messages: [] },
        main: { name: '대회의실', icon: '🏛️', messages: [] },
        lounge: { name: '라운지', icon: '☕', messages: [] }
      },
      assistants: mergeRoster(defaultAssistants()),
      /* /agents/{id} = { room, status, task, updatedAt } — 다른 피클이 직접 남기는 자리 정보 */
      agents: {},
      /* /meta/meeting = { calledAt, by } — 회의 소집 */
      meeting: null,
      tasks: [],
      memos: [],
      settings: {
        senderId: 'me',
        firebaseUrl: '',
        firebaseEmail: '',
        firebasePassword: '',
        firebaseApiKey: ''
      },
      ui: { tab: 'chat', room: 'command', taskFilter: 'all', movement: true, mapOpen: true }
    };
  }

  /* ---------- 정규화 ---------- */
  function normalizeMessage(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var ts = Number(raw.ts);
    return {
      id: str(raw.id, fallbackId || uid('msg')),
      senderId: str(raw.senderId, 'me'),
      senderName: str(raw.senderName, '비서'),
      senderRole: str(raw.senderRole, ''),
      senderIcon: str(raw.senderIcon, '💬'),
      text: String(raw.text == null ? '' : raw.text),
      ts: isFinite(ts) ? ts : nowTs(),
      ai: !!raw.ai
    };
  }

  function normalizeAssistant(raw, fallbackId, index) {
    if (!raw || typeof raw !== 'object') return null;
    var id = str(raw.id, fallbackId || uid('a'));
    return {
      id: id,
      name: str(raw.name, '비서'),
      role: str(raw.role, '비서'),
      icon: str(raw.icon, '🙂').slice(0, 4),
      ai: !!raw.ai,
      pickle: !!raw.pickle,
      color: colorFor(id, index, str(raw.icon, '🙂').slice(0, 4)),
      createdAt: Number(raw.createdAt) || nowTs()
    };
  }

  function normalizeTask(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var st = raw.status === '진행중' || raw.status === '완료' ? raw.status : '대기';
    return {
      id: str(raw.id, fallbackId || uid('task')),
      title: String(raw.title == null ? '' : raw.title),
      status: st,
      assignee: str(raw.assignee, '미지정'),
      createdAt: Number(raw.createdAt) || nowTs()
    };
  }

  function normalizeMemo(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      id: str(raw.id, fallbackId || uid('memo')),
      text: String(raw.text == null ? '' : raw.text),
      author: str(raw.author, '범용'),
      ts: Number(raw.ts) || nowTs()
    };
  }

  function objectToArray(obj) {
    if (!obj || typeof obj !== 'object') return [];
    return Object.keys(obj).map(function (k) { return { key: k, value: obj[k] }; });
  }

  /* 숨긴 봇을 제외한 명단에 기본 피클 명단을 합친다 (DB 명단이 일부만 있어도 모두 보이게) */
  function mergeRoster(rawList) {
    var out = [];
    var seen = {};
    (rawList || []).forEach(function (a, i) {
      if (!a || HIDDEN_AGENT_IDS[a.id] || isRemovedAgent(a.id)) return;
      if (seen[a.id]) return;
      seen[a.id] = 1;
      out.push(normalizeAssistant(a, null, i));
    });
    defaultAssistants().forEach(function (d, i) {
      if (seen[d.id]) return;
      seen[d.id] = 1;
      out.push(normalizeAssistant(d, null, out.length + i));
    });
    out.sort(function (x, y) { return x.createdAt - y.createdAt; });
    out.forEach(function (a, i) { a.color = colorFor(a.id, i, a.icon); });
    return out;
  }

  function normalizeAgents(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    objectToArray(raw).forEach(function (e) {
      var v = e.value;
      if (!v || typeof v !== 'object') return;
      if (isRemovedAgent(e.key)) return;
      var room = ROOM_KEYS.indexOf(v.room) >= 0 ? v.room : '';
      if (!room) return;
      out[e.key] = {
        room: room,
        status: str(v.status, ''),
        task: str(v.task, ''),
        updatedAt: Number(v.updatedAt) || 0
      };
    });
    return out;
  }

  function normalizeMeeting(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var calledAt = Number(raw.calledAt) || 0;
    if (!calledAt) return null;
    return { calledAt: calledAt, by: str(raw.by, '범용') };
  }

  function normalize(raw) {
    var base = seed();
    if (!raw || typeof raw !== 'object') return base;
    var s = base;

    if (typeof raw.officeName === 'string' && raw.officeName.trim()) {
      s.officeName = raw.officeName.trim().slice(0, 40);
    }

    if (raw.rooms && typeof raw.rooms === 'object') {
      Object.keys(s.rooms).forEach(function (rid) {
        var src = raw.rooms[rid];
        if (!src || typeof src !== 'object') return;
        if (typeof src.name === 'string' && src.name) s.rooms[rid].name = src.name;
        if (typeof src.icon === 'string' && src.icon) s.rooms[rid].icon = src.icon;
        if (src.messages !== undefined) {
          s.rooms[rid].messages = objectToArray(src.messages)
            .map(function (m) { return normalizeMessage(m.value, m.key); })
            .filter(Boolean)
            .sort(function (a, b) { return a.ts - b.ts; });
        }
      });
    }

    var rawAssistants = null;
    if (Array.isArray(raw.assistants)) rawAssistants = raw.assistants;
    else if (raw.assistants && typeof raw.assistants === 'object') {
      rawAssistants = objectToArray(raw.assistants).map(function (a) {
        return Object.assign({ id: a.key }, a.value || {});
      });
    }
    s.assistants = mergeRoster(rawAssistants);

    s.agents = normalizeAgents(raw.agents);
    s.meeting = normalizeMeeting(raw.meeting || (raw.meta && raw.meta.meeting));

    if (Array.isArray(raw.tasks)) {
      s.tasks = raw.tasks.map(function (t) { return normalizeTask(t); }).filter(Boolean);
    } else if (raw.tasks && typeof raw.tasks === 'object') {
      s.tasks = objectToArray(raw.tasks)
        .map(function (t) { return normalizeTask(Object.assign({ id: t.key }, t.value || {}), t.key); })
        .filter(Boolean);
    }

    if (Array.isArray(raw.memos)) {
      s.memos = raw.memos.map(function (m) { return normalizeMemo(m); }).filter(Boolean);
    } else if (raw.memos && typeof raw.memos === 'object') {
      s.memos = objectToArray(raw.memos)
        .map(function (m) { return normalizeMemo(Object.assign({ id: m.key }, m.value || {}), m.key); })
        .filter(Boolean);
    }

    if (raw.settings && typeof raw.settings === 'object') {
      s.settings.senderId = str(raw.settings.senderId, 'me');
      s.settings.firebaseUrl = str(raw.settings.firebaseUrl, '');
      s.settings.firebaseEmail = str(raw.settings.firebaseEmail, '');
      s.settings.firebasePassword = typeof raw.settings.firebasePassword === 'string'
        ? raw.settings.firebasePassword : '';
      s.settings.firebaseApiKey = str(raw.settings.firebaseApiKey, '');
      /* 내보낸 비서가 보내는 사람으로 남아 있으면 회장님으로 되돌린다 */
      if (REMOVED_AGENT_IDS[s.settings.senderId]) s.settings.senderId = 'me';
    }

    if (raw.ui && typeof raw.ui === 'object') {
      if (['chat', 'tasks', 'team', 'memos'].indexOf(raw.ui.tab) >= 0) s.ui.tab = raw.ui.tab;
      if (s.rooms[raw.ui.room]) s.ui.room = raw.ui.room;
      if (['all', '대기', '진행중', '완료'].indexOf(raw.ui.taskFilter) >= 0) s.ui.taskFilter = raw.ui.taskFilter;
      s.ui.movement = raw.ui.movement === undefined ? true : !!raw.ui.movement;
      s.ui.mapOpen = raw.ui.mapOpen === undefined ? true : !!raw.ui.mapOpen;
    }

    return s;
  }

  /* ---------- 상태 ---------- */
  var state = loadState();
  var subscribers = [];
  var writeHooks = [];

  function loadState() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        /* 예전 버전(v1)에 저장된 계정·DB 설정만 이어받는다 */
        var legacy = global.localStorage.getItem(LEGACY_KEY);
        if (legacy) {
          var old = JSON.parse(legacy);
          var fresh = seed();
          if (old && old.settings) {
            fresh.settings.firebaseUrl = str(old.settings.firebaseUrl, '');
            fresh.settings.firebaseEmail = str(old.settings.firebaseEmail, '');
            fresh.settings.firebasePassword = typeof old.settings.firebasePassword === 'string'
              ? old.settings.firebasePassword : '';
            fresh.settings.firebaseApiKey = str(old.settings.firebaseApiKey, '');
          }
          if (old && typeof old.officeName === 'string' && old.officeName.trim()) {
            fresh.officeName = old.officeName.trim();
          }
          return fresh;
        }
        return seed();
      }
      var parsed = JSON.parse(raw);
      /* 캐시에 남은 내보낸 비서는 한 번만 지워서 다시 저장한다 */
      if (stripRemovedAgents(parsed)) persistTo(STORAGE_KEY, parsed);
      return normalize(parsed);
    } catch (err) {
      return seed();
    }
  }

  function persistTo(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function persist() {
    return persistTo(STORAGE_KEY, state);
  }

  function notify() {
    for (var i = 0; i < subscribers.length; i++) {
      try { subscribers[i](state); } catch (err) { /* ignore */ }
    }
  }

  function emit(op) {
    for (var i = 0; i < writeHooks.length; i++) {
      try { writeHooks[i](op); } catch (err) { /* ignore */ }
    }
  }

  function commit(op) {
    persist();
    notify();
    if (op) emit(op);
  }

  function findAgent(id) {
    for (var i = 0; i < state.assistants.length; i++) {
      if (state.assistants[i].id === id) return state.assistants[i];
    }
    return null;
  }

  function resolveSender(id) {
    if (!id || id === 'me') return me();
    var a = findAgent(id);
    if (!a) return me();
    return { id: a.id, name: a.name, role: a.role, icon: a.icon };
  }

  /* 회의 소집이 살아 있는지 (90분 지나면 자동 해제) */
  function meetingActive(ts) {
    if (!state.meeting || !state.meeting.calledAt) return false;
    var now = ts || nowTs();
    return now - state.meeting.calledAt < 90 * 60 * 1000;
  }

  /* ---------- 공개 API ---------- */
  var api = {
    uid: uid,
    me: me,
    ROOM_KEYS: ROOM_KEYS,
    CHAT_ROOMS: CHAT_ROOMS,

    get: function () { return state; },

    subscribe: function (fn) {
      if (typeof fn === 'function') subscribers.push(fn);
    },

    onWrite: function (fn) {
      if (typeof fn === 'function') writeHooks.push(fn);
    },

    resolveSender: resolveSender,
    findAgent: findAgent,

    senderOptions: function () {
      var opts = [{ id: 'me', name: me().name, role: me().role, icon: me().icon }];
      state.assistants.forEach(function (a) {
        opts.push({ id: a.id, name: a.name, role: a.role, icon: a.icon });
      });
      return opts;
    },

    meetingActive: meetingActive,

    /* --- UI --- */
    setTab: function (tab) {
      if (['chat', 'tasks', 'team', 'memos'].indexOf(tab) < 0) return;
      if (state.ui.tab === tab) return;
      state.ui.tab = tab;
      persist();
      notify();
    },

    setMapOpen: function (on) {
      var v = !!on;
      if (state.ui.mapOpen === v) return;
      state.ui.mapOpen = v;
      persist();
      notify();
    },

    setMovement: function (on) {
      var v = !!on;
      if (state.ui.movement === v) return;
      state.ui.movement = v;
      persist();
      notify();
    },

    setRoom: function (roomId) {
      if (!state.rooms[roomId] || state.ui.room === roomId) return;
      state.ui.room = roomId;
      persist();
      notify();
    },

    setTaskFilter: function (filter) {
      if (['all', '대기', '진행중', '완료'].indexOf(filter) < 0) return;
      state.ui.taskFilter = filter;
      persist();
      notify();
    },

    /* --- 메시지 --- */
    addMessage: function (roomId, text, senderId, extra) {
      var room = state.rooms[roomId];
      var body = String(text || '').trim();
      if (!room || !body) return null;
      var s = resolveSender(senderId);
      var msg = {
        id: uid('msg'),
        senderId: s.id,
        senderName: s.name,
        senderRole: s.role,
        senderIcon: s.icon,
        text: body,
        ts: nowTs(),
        ai: !!(extra && extra.ai)
      };
      room.messages.push(msg);
      commit({ type: 'set', path: 'rooms/' + roomId + '/messages/' + msg.id, value: msg });
      return msg;
    },

    /* --- 회의 소집 --- */
    callMeeting: function () {
      var m = { calledAt: nowTs(), by: me().name };
      state.meeting = m;
      persist();
      notify();
      emit({ type: 'set', path: 'meta/meeting', value: m });
      return m;
    },

    dismissMeeting: function () {
      state.meeting = null;
      persist();
      notify();
      emit({ type: 'remove', path: 'meta/meeting' });
    },

    /* --- 에이전트 자리 --- */
    setAgentRoom: function (id, room, extra) {
      if (ROOM_KEYS.indexOf(room) < 0) return;
      var v = {
        room: room,
        status: str(extra && extra.status, ''),
        task: str(extra && extra.task, ''),
        updatedAt: nowTs()
      };
      state.agents[id] = v;
      persist();
      notify();
      emit({ type: 'set', path: 'agents/' + id, value: v });
    },

    /* --- 작업 --- */
    addTask: function (title, assignee) {
      var t = String(title || '').trim();
      if (!t) return null;
      var task = {
        id: uid('task'),
        title: t.slice(0, 200),
        status: '대기',
        assignee: String(assignee || '미지정'),
        createdAt: nowTs()
      };
      state.tasks.push(task);
      commit({ type: 'set', path: 'tasks/' + task.id, value: task });
      return task;
    },

    setTaskStatus: function (id, status) {
      var task = null;
      state.tasks.forEach(function (t) { if (t.id === id) task = t; });
      if (!task) return;
      task.status = status;
      commit({ type: 'set', path: 'tasks/' + task.id, value: task });
    },

    removeTask: function (id) {
      var idx = -1;
      state.tasks.forEach(function (t, i) { if (t.id === id) idx = i; });
      if (idx < 0) return;
      state.tasks.splice(idx, 1);
      commit({ type: 'remove', path: 'tasks/' + id });
    },

    /* --- 피클 --- */
    addAssistant: function (data) {
      var a = {
        id: uid('a'),
        name: String(data.name || '').trim().slice(0, 20) || '비서',
        role: String(data.role || '').trim().slice(0, 30) || '비서',
        icon: String(data.icon || '🙂').slice(0, 4) || '🙂',
        ai: false,
        pickle: !!data.pickle,
        color: colorFor(data.id || 'new', state.assistants.length),
        createdAt: nowTs()
      };
      state.assistants.push(a);
      commit({ type: 'set', path: 'assistants/' + a.id, value: a });
      return a;
    },

    updateAssistant: function (id, patch) {
      var a = findAgent(id);
      if (!a || !patch) return;
      if (typeof patch.name === 'string' && patch.name.trim()) a.name = patch.name.trim().slice(0, 20);
      if (typeof patch.role === 'string' && patch.role.trim()) a.role = patch.role.trim().slice(0, 30);
      if (typeof patch.icon === 'string' && patch.icon) a.icon = patch.icon.slice(0, 4);
      commit({ type: 'set', path: 'assistants/' + a.id, value: a });
      return a;
    },

    removeAssistant: function (id) {
      if (id === 'me') return;
      var idx = -1;
      state.assistants.forEach(function (a, i) { if (a.id === id) idx = i; });
      if (idx < 0) return;
      state.assistants.splice(idx, 1);
      if (state.settings.senderId === id) state.settings.senderId = 'me';
      commit({ type: 'remove', path: 'assistants/' + id });
    },

    /* --- 메모 --- */
    addMemo: function (text) {
      var body = String(text || '').trim();
      if (!body) return null;
      var memo = { id: uid('memo'), text: body.slice(0, 1000), author: me().name, ts: nowTs() };
      state.memos.unshift(memo);
      commit({ type: 'set', path: 'memos/' + memo.id, value: memo });
      return memo;
    },

    removeMemo: function (id) {
      var idx = -1;
      state.memos.forEach(function (m, i) { if (m.id === id) idx = i; });
      if (idx < 0) return;
      state.memos.splice(idx, 1);
      commit({ type: 'remove', path: 'memos/' + id });
    },

    /* --- 설정 --- */
    setSender: function (id) {
      if (state.settings.senderId === id) return;
      state.settings.senderId = id;
      persist();
      notify();
    },

    renameOffice: function (name) {
      var n = String(name || '').trim().slice(0, 40);
      if (!n || n === state.officeName) return;
      state.officeName = n;
      commit({ type: 'set', path: 'meta/officeName', value: n });
    },

    setSettings: function (patch) {
      if (!patch) return;
      if (typeof patch.firebaseUrl === 'string') state.settings.firebaseUrl = patch.firebaseUrl.trim();
      if (typeof patch.firebaseEmail === 'string') state.settings.firebaseEmail = patch.firebaseEmail.trim();
      if (typeof patch.firebasePassword === 'string') state.settings.firebasePassword = patch.firebasePassword;
      if (typeof patch.firebaseApiKey === 'string') state.settings.firebaseApiKey = patch.firebaseApiKey.trim();
      persist();
      notify();
    },

    /* --- 동기화 보조 --- */
    snapshot: function () {
      var rooms = {};
      Object.keys(state.rooms).forEach(function (rid) {
        var msgs = {};
        state.rooms[rid].messages.forEach(function (m) { msgs[m.id] = m; });
        rooms[rid] = { name: state.rooms[rid].name, icon: state.rooms[rid].icon, messages: msgs };
      });
      var tasks = {};
      state.tasks.forEach(function (t) { tasks[t.id] = t; });
      var assistants = {};
      state.assistants.forEach(function (a) { assistants[a.id] = a; });
      var memos = {};
      state.memos.forEach(function (m) { memos[m.id] = m; });
      return { rooms: rooms, tasks: tasks, assistants: assistants, memos: memos };
    },

    applyRemote: function (remote) {
      if (!remote) { persist(); notify(); return; }

      if (remote.meta && typeof remote.meta.officeName === 'string' && remote.meta.officeName.trim()) {
        state.officeName = remote.meta.officeName.trim().slice(0, 40);
      }
      if (remote.meta && typeof remote.meta === 'object') {
        var remoteMeeting = normalizeMeeting(remote.meta.meeting);
        if (remoteMeeting) state.meeting = remoteMeeting;
        /* 다른 기기에서 해산한 경우 — 내 소집 요청이 DB에 닿을 시간은 남겨 둔다 */
        else if (state.meeting && Date.now() - state.meeting.calledAt > 12000) state.meeting = null;
      }

      if (remote.rooms && typeof remote.rooms === 'object') {
        Object.keys(state.rooms).forEach(function (rid) {
          var src = remote.rooms[rid];
          if (!src || typeof src !== 'object') return;
          if (typeof src.name === 'string' && src.name) state.rooms[rid].name = src.name;
          if (typeof src.icon === 'string' && src.icon) state.rooms[rid].icon = src.icon;
          state.rooms[rid].messages = objectToArray(src.messages)
            .map(function (m) { return normalizeMessage(m.value, m.key); })
            .filter(Boolean)
            .sort(function (a, b) { return a.ts - b.ts; });
        });
      }

      if (remote.assistants !== undefined && remote.assistants !== null) {
        var rawList = objectToArray(remote.assistants).map(function (a) {
          return Object.assign({ id: a.key }, a.value || {});
        });
        if (rawList.length) state.assistants = mergeRoster(rawList);
      }

      if (remote.agents !== undefined) {
        state.agents = normalizeAgents(remote.agents);
      }

      if (remote.tasks !== undefined && remote.tasks !== null) {
        state.tasks = objectToArray(remote.tasks)
          .map(function (t) { return normalizeTask(Object.assign({ id: t.key }, t.value || {}), t.key); })
          .filter(Boolean)
          .sort(function (a, b) { return a.createdAt - b.createdAt; });
      }

      if (remote.memos !== undefined && remote.memos !== null) {
        state.memos = objectToArray(remote.memos)
          .map(function (m) { return normalizeMemo(Object.assign({ id: m.key }, m.value || {}), m.key); })
          .filter(Boolean)
          .sort(function (a, b) { return b.ts - a.ts; });
      }

      persist();
      notify();
    },

    resetLocal: function () {
      var settings = state.settings;
      var fresh = seed();
      fresh.settings = settings;
      fresh.ui = state.ui;
      state = fresh;
      persist();
      notify();
    }
  };

  SO.store = api;

})(window);
