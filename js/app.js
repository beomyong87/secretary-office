/* =========================================================
   app.js — 화면 렌더링 · 이벤트
   ========================================================= */
(function (global) {
  'use strict';

  var SO = global.SO;
  var store = SO.store;
  var doc = global.document;

  var dom = {};
  var lastRenderedRoom = null;
  var toastTimer = null;
  var hideToastTimer = null;
  var confirmHandler = null;
  var mapTipRoom = null;
  var agentModalId = null;

  var ROOM_META = {
    office: { name: '오픈형 사무실', icon: '🖥️' },
    meeting: { name: '다용도 회의실', icon: '📊' },
    cafe: { name: '셀프카페', icon: '☕' },
    lounge: { name: '사랑방', icon: '🛋️' },
    play: { name: '놀이공간', icon: '🎮' }
  };

  var ICONS = ['🥒', '🌱', '🟡', '🍊', '🧭', '🔵', '🟦', '🌿', '☕', '📎',
               '🗂️', '✍️', '📊', '🎯', '🧠', '🐣', '🦉', '🍀'];

  /* =======================================================
     유틸
     ======================================================= */
  function $(id) { return doc.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatTime(ts) {
    var d = new Date(ts);
    var h = d.getHours();
    var ap = h < 12 ? '오전' : '오후';
    var hh = h % 12;
    if (hh === 0) hh = 12;
    return ap + ' ' + hh + ':' + pad2(d.getMinutes());
  }

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatDay(ts) {
    var d = new Date(ts);
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    var label = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + days[d.getDay()] + '요일';
    if (dayKey(ts) === dayKey(Date.now())) label = '오늘 · ' + label;
    return label;
  }

  function formatShort(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  function clipText(text, max) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
  }

  function norm(s) {
    return String(s == null ? '' : s).replace(/\s/g, '').replace(/^@/, '').toLowerCase();
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* =======================================================
     파생 상태
     ======================================================= */
  function latestReport(s, agentId) {
    var best = null;
    Object.keys(s.rooms).forEach(function (rid) {
      s.rooms[rid].messages.forEach(function (m) {
        if (m.senderId !== agentId) return;
        if (!best || m.ts > best.msg.ts) best = { msg: m, roomId: rid, room: s.rooms[rid] };
      });
    });
    return best;
  }

  function agentTasks(s, a) {
    return s.tasks.filter(function (t) { return t.assignee === a.name; });
  }

  function activeTask(s, a) {
    var found = null;
    agentTasks(s, a).forEach(function (t) {
      if (t.status === '진행중' && (!found || t.createdAt > found.createdAt)) found = t;
    });
    return found;
  }

  /* 지금 각 피클이 있어야 할 방 */
  function planTargets(s) {
    var meeting = store.meetingActive();
    var targets = {};
    var working = {};

    s.assistants.forEach(function (a) {
      var ag = s.agents[a.id];
      var task = activeTask(s, a);
      working[a.id] = !!task;

      if (meeting) { targets[a.id] = 'meeting'; return; }

      /* 1) 다른 피클이 /agents/{id}에 남긴 자리 (30분 이내) */
      if (ag && ag.room && ag.updatedAt && (Date.now() - ag.updatedAt < 30 * 60 * 1000)) {
        targets[a.id] = ag.room;
        return;
      }

      /* 2) 진행중 작업이 있으면 자기 책상 */
      if (task) { targets[a.id] = 'office'; return; }

      /* 3) 최근에 글을 남긴 방 */
      var report = latestReport(s, a.id);
      if (report && Date.now() - report.msg.ts < 20 * 60 * 1000) {
        if (report.roomId === 'lounge') { targets[a.id] = 'lounge'; return; }
        if (report.roomId === 'command' || report.roomId === 'main') {
          targets[a.id] = 'meeting';
          return;
        }
      }

      /* 4) 그 외에는 자율 이동 */
      targets[a.id] = 'auto';
    });

    return { targets: targets, working: working };
  }

  /* =======================================================
     헤더 · 지도 바 · 탭
     ======================================================= */
  function renderHeader(s) {
    dom.officeName.textContent = s.officeName.replace(/^범용님\s*/, '') || '합동 비서실';
    doc.title = s.officeName;
  }

  function renderConn() {
    var st = SO.sync.status();
    var map = {
      local: ['로컬 모드', 'is-local'],
      connecting: ['연결 중…', 'is-connecting'],
      live: ['실시간 DB 연결됨', 'is-live'],
      error: ['연결 오류', 'is-error']
    };
    var info = map[st.mode] || map.local;
    dom.connText.textContent = info[0];
    dom.connBadge.className = 'hdr-conn ' + info[1];
    dom.connBadge.title = st.message ? info[0] + ' · ' + st.message : info[0];
    if (dom.settingsModal && !dom.settingsModal.hidden) renderSettingsConnStatus(st);
  }

  function renderMapBar(s, plan) {
    var open = s.ui.mapOpen !== false;
    dom.app.classList.toggle('is-map-off', !open);
    dom.mapToggle.setAttribute('aria-pressed', open ? 'true' : 'false');
    dom.mapToggleLabel.textContent = open ? '지도' : '지도 펴기';
    var moving = !!s.ui.movement;
    dom.motionToggle.classList.toggle('is-on', moving);
    dom.motionToggle.setAttribute('aria-pressed', moving ? 'true' : 'false');
    dom.motionLabel.textContent = moving ? '자율 이동 ON' : '자율 이동 OFF';
    dom.mapCount.textContent = '👥 ' + s.assistants.length + '명';

    var meeting = store.meetingActive();
    if (meeting) {
      var mins = Math.max(1, Math.round((Date.now() - s.meeting.calledAt) / 60000));
      dom.meetState.textContent = '📣 회의 중 · ' + mins + '분째';
      dom.meetState.classList.add('is-meeting');
      dom.meetBtn.classList.add('is-on');
      dom.meetBtn.querySelector('.btn-meet-label').textContent = '해산';
      dom.meetBtn.querySelector('.btn-meet-emoji').textContent = '🏃';
    } else {
      var active = 0;
      Object.keys(plan.working).forEach(function (k) { if (plan.working[k]) active++; });
      dom.meetState.textContent = '☕ 자유 시간' + (active ? ' · 작업 ' + active : '');
      dom.meetState.classList.remove('is-meeting');
      dom.meetBtn.classList.remove('is-on');
      dom.meetBtn.querySelector('.btn-meet-label').textContent = '회의 소집';
      dom.meetBtn.querySelector('.btn-meet-emoji').textContent = '📣';
    }
  }

  function renderTabs(s) {
    var tab = s.ui.tab;
    var tabs = dom.mainTabs.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('is-active', tabs[i].getAttribute('data-tab') === tab);
    }
    var views = dom.panel.querySelectorAll('.view');
    for (var j = 0; j < views.length; j++) {
      views[j].classList.toggle('is-active', views[j].getAttribute('data-view') === tab);
    }
  }

  /* =======================================================
     오피스 맵
     ======================================================= */
  function renderOffice(s, plan) {
    SO.office.setWander(!!s.ui.movement);
    SO.office.update({
      agents: s.assistants.map(function (a) {
        return {
          id: a.id,
          name: a.name,
          icon: a.icon,
          color: a.color,
          working: !!plan.working[a.id]
        };
      }),
      targets: plan.targets
    });
    SO.office.highlightRoom(mapTipRoom);
    if (mapTipRoom) renderMapTip(s, mapTipRoom);
  }

  function renderMapTip(s, roomKey) {
    var meta = ROOM_META[roomKey];
    if (!meta) { dom.mapTip.hidden = true; return; }
    var members = SO.office.membersOf(roomKey);
    var room = SO.office.ROOMS[roomKey];

    var body = members.length
      ? members.map(function (n) { return esc(n); }).join(' · ')
      : '지금은 아무도 없어요';

    var lastLine = '';
    if (room && room.chat && s.rooms[room.chat] && s.rooms[room.chat].messages.length) {
      var lm = s.rooms[room.chat].messages[s.rooms[room.chat].messages.length - 1];
      lastLine = '<p class="tip-last">최근 · ' + esc(lm.senderName) + ' “' +
        esc(clipText(lm.text, 34)) + '”</p>';
    }

    var html = '<div class="tip-head"><span class="tip-name">' + meta.icon + ' ' + esc(meta.name) + '</span>' +
      '<span class="tip-count">' + members.length + '명</span>' +
      '<button type="button" class="tip-close" data-tip-close aria-label="닫기">✕</button></div>' +
      '<p class="tip-members">' + body + '</p>' + lastLine;

    if (room && room.chat && s.rooms[room.chat]) {
      html += '<button type="button" class="tip-go" data-tip-chat="' + esc(room.chat) + '">' +
        s.rooms[room.chat].icon + ' ' + esc(s.rooms[room.chat].name) + ' 대화 보기</button>';
    } else {
      html += '<p class="tip-note">쉬는 공간이에요. 대화는 아래 채팅 탭에서 이어집니다.</p>';
    }

    dom.mapTip.innerHTML = html;
    dom.mapTip.hidden = false;
  }

  /* =======================================================
     채팅
     ======================================================= */
  function renderChat(s) {
    renderRoomPills(s);
    renderComposerChips(s);
    renderMessages(false);
  }

  function renderRoomPills(s) {
    var html = store.CHAT_ROOMS.map(function (rid) {
      var r = s.rooms[rid];
      if (!r) return '';
      var active = rid === s.ui.room ? ' is-active' : '';
      return '<button type="button" class="room-pill' + active + '" data-room="' + esc(rid) +
        '" role="tab" aria-selected="' + (rid === s.ui.room ? 'true' : 'false') + '">' +
        '<span class="room-pill-icon" aria-hidden="true">' + esc(r.icon) + '</span>' +
        '<span class="room-pill-text">' + esc(r.name) + '</span>' +
        '<span class="room-pill-count">' + r.messages.length + '</span>' +
        '</button>';
    }).join('');
    dom.roomTabs.innerHTML = html;
  }

  function renderComposerChips(s) {
    var opts = store.senderOptions();
    var cur = findById(opts, s.settings.senderId) || opts[0];
    dom.senderChipIcon.textContent = cur.icon;
    dom.senderChipName.textContent = cur.name;

    dom.mentionChips.innerHTML = s.assistants.map(function (a) {
      return '<button type="button" class="chip chip--mention" data-mention="@' + esc(a.name) + '">' +
        '<span aria-hidden="true">' + esc(a.icon) + '</span>@' + esc(a.name) + '</button>';
    }).join('');
  }

  function highlight(escaped) {
    return escaped.replace(/@[^\s@<]+/g, function (m) {
      return '<span class="mention">' + m + '</span>';
    });
  }

  function messageHtml(m, s) {
    var isMe = m.senderId === (s.settings.senderId || 'me');
    var agent = findById(s.assistants, m.senderId);
    var accent = agent ? agent.color : '#c9a878';
    var head = '<div class="msg-head">' +
      '<span class="msg-name">' + esc(m.senderName) + '</span>' +
      (m.senderRole ? '<span class="msg-role">' + esc(m.senderRole) + '</span>' : '') +
      '<span class="msg-time">' + esc(formatTime(m.ts)) + '</span>' +
      '</div>';
    var avatar = '<div class="msg-avatar" style="--accent:' + accent + '" aria-hidden="true">' +
      esc(m.senderIcon) + '</div>';
    var bubble = '<div class="bubble">' + highlight(esc(m.text)) + '</div>';

    if (isMe) {
      return '<div class="msg msg--me"><div class="msg-body">' + head + bubble + '</div>' +
        avatar + '</div>';
    }
    return '<div class="msg">' + avatar + '<div class="msg-body">' + head + bubble + '</div></div>';
  }

  function renderMessages(forceScroll) {
    var s = store.get();
    var roomId = s.ui.room;
    var room = s.rooms[roomId];
    var list = dom.messageList;
    if (!room) { list.innerHTML = ''; return; }

    var nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 90;
    var html = '';
    var prevDay = '';

    room.messages.forEach(function (m) {
      var dk = dayKey(m.ts);
      if (dk !== prevDay) {
        html += '<div class="day-divider">' + esc(formatDay(m.ts)) + '</div>';
        prevDay = dk;
      }
      html += messageHtml(m, s);
    });

    if (!html) {
      html = '<div class="msg-empty"><span>💬</span>' + esc(room.name) +
        '에 아직 대화가 없습니다.<br>아래에서 첫 메시지를 보내보세요.</div>';
    }

    list.innerHTML = html;

    if (forceScroll || lastRenderedRoom !== roomId || nearBottom) {
      list.scrollTop = list.scrollHeight;
    }
    lastRenderedRoom = roomId;
  }

  /* =======================================================
     작업실
     ======================================================= */
  function taskHtml(t) {
    var pillCls = t.status === '완료' ? 'pill--done'
      : (t.status === '진행중' ? 'pill--doing' : 'pill--wait');
    var nextLabel = t.status === '대기' ? '시작'
      : (t.status === '진행중' ? '완료' : '되돌리기');
    return '<div class="card' + (t.status === '완료' ? ' is-done' : '') + '">' +
      '<div class="card-main">' +
      '<p class="card-title">' + esc(t.title) + '</p>' +
      '<div class="card-meta">' +
      '<span class="pill ' + pillCls + '">' + esc(t.status) + '</span>' +
      '<span>담당 · ' + esc(t.assignee) + '</span><span>·</span>' +
      '<span>' + esc(formatShort(t.createdAt)) + '</span></div></div>' +
      '<button type="button" class="status-btn" data-task-next="' + esc(t.id) + '">' +
      nextLabel + '</button>' +
      '<button type="button" class="icon-x" data-task-del="' + esc(t.id) +
      '" aria-label="작업 삭제">✕</button></div>';
  }

  function renderTasks(s) {
    var counts = { '대기': 0, '진행중': 0, '완료': 0 };
    s.tasks.forEach(function (t) { if (counts[t.status] !== undefined) counts[t.status]++; });
    dom.taskSummary.textContent = '대기 ' + counts['대기'] + ' · 진행중 ' + counts['진행중'] +
      ' · 완료 ' + counts['완료'];

    var prev = dom.taskAssignee.value;
    var opts = ['<option value="미지정">담당 미지정</option>'];
    s.assistants.forEach(function (a) {
      opts.push('<option value="' + esc(a.name) + '">' + esc(a.icon + ' ' + a.name) + '</option>');
    });
    dom.taskAssignee.innerHTML = opts.join('');
    if (prev) {
      var exists = false;
      for (var i = 0; i < dom.taskAssignee.options.length; i++) {
        if (dom.taskAssignee.options[i].value === prev) exists = true;
      }
      dom.taskAssignee.value = exists ? prev : '미지정';
    }

    var filters = [['all', '전체'], ['대기', '대기'], ['진행중', '진행중'], ['완료', '완료']];
    dom.taskFilters.innerHTML = filters.map(function (f) {
      return '<button type="button" class="filter-chip' +
        (s.ui.taskFilter === f[0] ? ' is-active' : '') + '" data-filter="' + f[0] + '">' +
        f[1] + ' <b>' + (f[0] === 'all' ? s.tasks.length : counts[f[0]]) + '</b></button>';
    }).join('');

    var list = s.tasks.filter(function (t) {
      return s.ui.taskFilter === 'all' || t.status === s.ui.taskFilter;
    });

    if (!list.length) {
      dom.taskList.innerHTML = '<p class="empty-note">표시할 작업이 없습니다.</p>';
      return;
    }
    dom.taskList.innerHTML = list.map(taskHtml).join('');
  }

  /* =======================================================
     비서현황
     ======================================================= */
  function renderTeam(s) {
    dom.teamSummary.textContent = '참여 중인 피클 ' + s.assistants.length + '명';

    var meCard = '<div class="member-card is-me">' +
      '<div class="member-avatar" aria-hidden="true">👑</div>' +
      '<div class="member-body">' +
      '<p class="member-name">' + esc(store.me().name) + ' <span class="tag tag--me">회장님</span></p>' +
      '<p class="member-role">비서실 총괄 · 메시지 발신자</p></div></div>';

    var cards = s.assistants.map(function (a) {
      var room = SO.office.roomOf(a.id);
      var meta = room ? ROOM_META[room] : null;
      var task = activeTask(s, a);
      var tags = '';
      if (a.pickle) tags += '<span class="tag tag--pickle">피클</span>';
      var statusLine = task ? '🟠 ' + clipText(task.title, 26) : '🟢 대기 중';
      return '<button type="button" class="member-card" data-agent="' + esc(a.id) + '">' +
        '<div class="member-avatar" style="--accent:' + (a.color || '#c9a878') + '" aria-hidden="true">' +
        esc(a.icon) + '</div>' +
        '<div class="member-body">' +
        '<p class="member-name">' + esc(a.name) + tags + '</p>' +
        '<p class="member-role">' + esc(a.role) + '</p>' +
        '<p class="member-where">' + (meta ? meta.icon + ' ' + meta.name + ' · ' : '') + statusLine + '</p>' +
        '</div></button>';
    }).join('');

    dom.teamList.innerHTML = meCard + cards;
  }

  /* =======================================================
     메모
     ======================================================= */
  function renderMemos(s) {
    dom.memoSummary.textContent = '공유 메모 ' + s.memos.length + '개 · 결정사항';
    if (!s.memos.length) {
      dom.memoList.innerHTML = '<p class="empty-note">아직 기록된 메모가 없습니다.</p>';
      return;
    }
    dom.memoList.innerHTML = s.memos.map(function (m) {
      return '<div class="memo-card">' +
        '<p class="memo-text">' + esc(m.text) + '</p>' +
        '<div class="memo-foot"><span>' + esc(m.author) + '</span><span>·</span>' +
        '<span>' + esc(formatShort(m.ts) + ' ' + formatTime(m.ts)) + '</span>' +
        '<button type="button" class="memo-del" data-memo-del="' + esc(m.id) + '">삭제</button>' +
        '</div></div>';
    }).join('');
  }

  /* =======================================================
     전체 렌더
     ======================================================= */
  function renderAll() {
    var s = store.get();
    var plan = planTargets(s);
    renderHeader(s);
    renderTabs(s);
    renderMapBar(s, plan);
    renderOffice(s, plan);
    renderChat(s);
    renderTasks(s);
    renderTeam(s);
    renderMemos(s);
    if (dom.settingsModal && !dom.settingsModal.hidden) renderSettingsInfo();
  }

  /* =======================================================
     모달
     ======================================================= */
  function openModal(id) {
    var m = $(id);
    if (!m) return;
    m.hidden = false;
    doc.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    var m = $(id);
    if (!m) return;
    m.hidden = true;
    if (!doc.querySelector('.modal:not([hidden])')) doc.body.style.overflow = '';
  }

  function confirmAction(title, message, onOk) {
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    confirmHandler = onOk;
    openModal('confirmModal');
  }

  function toast(message, ms) {
    if (hideToastTimer) { clearTimeout(hideToastTimer); hideToastTimer = null; }
    dom.toast.hidden = false;
    dom.toast.textContent = message;
    dom.toast.classList.remove('is-show');
    void dom.toast.offsetWidth;
    dom.toast.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toast.classList.remove('is-show');
      hideToastTimer = setTimeout(function () { dom.toast.hidden = true; }, 240);
    }, ms || 2600);
  }

  /* =======================================================
     피클 정보 시트
     ======================================================= */
  function openAgentModal(id) {
    var s = store.get();
    var a = findById(s.assistants, id);
    if (!a) return;

    agentModalId = a.id;
    dom.agentAvatar.textContent = a.icon;
    dom.agentAvatar.style.setProperty('--accent', a.color || '#c9a878');
    dom.agentName.textContent = a.name;
    dom.agentRole.textContent = a.role || '비서';

    var room = SO.office.roomOf(a.id);
    var meta = room ? ROOM_META[room] : null;
    var task = activeTask(s, a);
    dom.agentStatus.innerHTML =
      '<span class="pill ' + (task ? 'pill--doing' : 'pill--done') + '">' +
      (task ? '🟠 작업 중' : '🟢 대기 중') + '</span>' +
      (a.pickle ? '<span class="pill pill--pickle">피클</span>' : '<span class="pill pill--wait">비서</span>');

    dom.agentPlace.textContent = meta ? meta.icon + ' ' + meta.name : '복도 이동 중';

    var report = latestReport(s, a.id);
    if (report) {
      dom.agentReport.className = 'agent-report';
      dom.agentReport.innerHTML =
        '<p class="agent-report-text">' + esc(report.msg.text) + '</p>' +
        '<div class="agent-report-foot"><span>' + esc(report.room.icon + ' ' + report.room.name) + '</span>' +
        '<span>·</span><span>' + esc(formatShort(report.msg.ts) + ' ' + formatTime(report.msg.ts)) +
        '</span></div>';
    } else {
      dom.agentReport.className = 'agent-report is-empty';
      dom.agentReport.innerHTML = '<p class="agent-report-text">아직 남긴 보고가 없어요.</p>';
    }

    var mine = agentTasks(s, a).sort(function (x, y) { return y.createdAt - x.createdAt; }).slice(0, 4);
    dom.agentTasks.innerHTML = mine.length
      ? mine.map(function (t) {
          var cls = t.status === '완료' ? 'pill--done' : (t.status === '진행중' ? 'pill--doing' : 'pill--wait');
          return '<div class="agent-task"><span class="pill ' + cls + '">' + esc(t.status) + '</span>' +
            '<span class="agent-task-title">' + esc(t.title) + '</span></div>';
        }).join('')
      : '<p class="empty-note">맡은 작업이 없습니다.</p>';

    openModal('agentModal');
  }

  /* =======================================================
     설정
     ======================================================= */
  function renderSettingsInfo() {
    var s = store.get();
    var msgCount = 0;
    Object.keys(s.rooms).forEach(function (rid) { msgCount += s.rooms[rid].messages.length; });
    dom.dataInfo.textContent = '이 기기 저장소(localStorage)에 메시지 ' + msgCount + '개 · 작업 ' +
      s.tasks.length + '개 · 피클 ' + s.assistants.length + '명 · 메모 ' + s.memos.length + '개';
  }

  function renderSettingsConnStatus(st) {
    st = st || SO.sync.status();
    var box = dom.settingsConnStatus;
    box.className = 'conn-status';
    var text;
    if (st.mode === 'live') {
      box.classList.add('is-live');
      text = (st.message ? st.message + ' · ' : '') + '실시간 DB 연결됨 · 3초마다 동기화';
    } else if (st.mode === 'error') {
      box.classList.add('is-error');
      text = '연결 오류 · ' + st.message;
    } else if (st.mode === 'connecting') {
      text = '연결 확인 중…';
    } else {
      text = '로컬 모드로 동작 중 · 이 기기에만 저장됩니다.';
    }
    box.textContent = text;
  }

  function openSettings() {
    var s = store.get();
    dom.settingOfficeName.value = s.officeName;
    dom.settingFirebaseUrl.value = s.settings.firebaseUrl;
    dom.settingFirebaseEmail.value = s.settings.firebaseEmail || '';
    dom.settingFirebasePassword.value = s.settings.firebasePassword || '';
    dom.settingFirebaseApiKey.value = s.settings.firebaseApiKey || '';
    renderSettingsInfo();
    renderSettingsConnStatus(SO.sync.status());
    openModal('settingsModal');
  }

  function saveSettings() {
    var name = dom.settingOfficeName.value.trim();
    var url = dom.settingFirebaseUrl.value.trim();
    var hadUrl = !!SO.sync.hasUrl();

    store.setSettings({
      firebaseUrl: url,
      firebaseEmail: dom.settingFirebaseEmail.value.trim(),
      firebasePassword: dom.settingFirebasePassword.value,
      firebaseApiKey: dom.settingFirebaseApiKey.value.trim()
    });
    if (name) store.renameOffice(name);

    closeModal('settingsModal');

    if (!url) {
      if (hadUrl || SO.sync.status().mode !== 'local') SO.sync.disconnect();
      toast('설정을 저장했습니다. 로컬 모드로 동작합니다.');
      return;
    }

    toast('설정을 저장했습니다.');
    SO.sync.connect().then(function (res) {
      if (!res || !res.ok) {
        toast('DB 연결 실패: ' + (res && res.error ? res.error : '알 수 없는 오류'), 4200);
        return;
      }
      toast(res.seeded ? '실시간 DB 연결됨 · 현재 내용을 새 DB에 올렸습니다.' : '실시간 DB 연결됨', 3000);
    });
  }

  function testConnection() {
    var url = dom.settingFirebaseUrl.value.trim();
    dom.settingsConnStatus.className = 'conn-status';
    dom.settingsConnStatus.textContent = '연결 확인 중…';
    SO.sync.test(url, {
      email: dom.settingFirebaseEmail.value.trim(),
      password: dom.settingFirebasePassword.value,
      apiKey: dom.settingFirebaseApiKey.value.trim()
    }).then(function (res) {
      dom.settingsConnStatus.className = 'conn-status is-live';
      dom.settingsConnStatus.textContent = '연결 성공 · ' +
        (res && res.authed ? '계정 인증 후 ' : '') + '읽기 가능 (저장을 누르면 동기화 시작)';
    }, function (err) {
      dom.settingsConnStatus.className = 'conn-status is-error';
      dom.settingsConnStatus.textContent = '연결 실패 · ' + (err && err.message ? err.message : '알 수 없는 오류');
    });
  }

  function disconnectDb() {
    store.setSettings({ firebaseUrl: '' });
    dom.settingFirebaseUrl.value = '';
    SO.sync.disconnect();
    renderSettingsConnStatus(SO.sync.status());
    toast('연결을 해제했습니다.');
  }

  function resetData() {
    confirmAction('이 기기 데이터 초기화',
      '이 브라우저에 저장된 메시지·작업·메모를 처음 상태로 되돌립니다.\n연결된 DB의 데이터는 그대로 남습니다.\n계속할까요?',
      function () {
        store.resetLocal();
        closeModal('settingsModal');
        toast('이 기기 데이터를 초기화했습니다.');
        if (SO.sync.hasUrl()) SO.sync.connect();
      });
  }

  /* =======================================================
     이벤트
     ======================================================= */
  function autoGrow() {
    var el = dom.msgInput;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 96) + 'px';
  }

  function insertMention(token) {
    var el = dom.msgInput;
    var start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    var end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
    var insert = token + ' ';
    el.value = el.value.slice(0, start) + insert + el.value.slice(end);
    var pos = start + insert.length;
    el.focus();
    try { el.setSelectionRange(pos, pos); } catch (err) { /* ignore */ }
    autoGrow();
  }

  function sendMessage() {
    var text = dom.msgInput.value;
    if (!text.trim()) return;
    var s = store.get();
    store.addMessage(s.ui.room, text, s.settings.senderId || 'me');
    dom.msgInput.value = '';
    autoGrow();
    renderMessages(true);
  }

  function callMeeting() {
    var s = store.get();
    if (store.meetingActive()) {
      store.dismissMeeting();
      toast('회의를 해산했습니다. 각자 자리로 돌아갑니다.');
      renderMessages(true);
      return;
    }
    store.callMeeting();
    store.addMessage('command',
      '📣 회의 소집 — 다들 다용도 회의실로 모여 주세요.', 'me');
    toast('모두 다용도 회의실로 부릅니다 📣', 2600);
    renderMessages(true);
  }

  function bindEvents() {
    dom.mainTabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.tab');
      if (btn) store.setTab(btn.getAttribute('data-tab'));
    });

    dom.mapToggle.addEventListener('click', function () {
      var on = store.get().ui.mapOpen === false;
      store.setMapOpen(on);
    });

    dom.motionToggle.addEventListener('click', function () {
      var on = !store.get().ui.movement;
      store.setMovement(on);
      toast(on ? '자율 이동을 켰습니다 ✨' : '자율 이동을 껐습니다. 제자리에 머뭅니다.', 2200);
    });

    dom.meetBtn.addEventListener('click', callMeeting);

    SO.office.onSelect(function (sel) {
      if (sel.type === 'agent') { openAgentModal(sel.id); return; }
      if (mapTipRoom === sel.id) {
        mapTipRoom = null;
        dom.mapTip.hidden = true;
        SO.office.highlightRoom(null);
        return;
      }
      mapTipRoom = sel.id;
      renderMapTip(store.get(), sel.id);
      SO.office.highlightRoom(sel.id);
    });

    dom.mapTip.addEventListener('click', function (e) {
      if (e.target.closest('[data-tip-close]')) {
        mapTipRoom = null;
        dom.mapTip.hidden = true;
        SO.office.highlightRoom(null);
        return;
      }
      var go = e.target.closest('[data-tip-chat]');
      if (go) {
        store.setRoom(go.getAttribute('data-tip-chat'));
        store.setTab('chat');
        renderMessages(true);
      }
    });

    dom.roomTabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.room-pill');
      if (btn) {
        store.setRoom(btn.getAttribute('data-room'));
        renderMessages(true);
      }
    });

    dom.mentionChips.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-mention]');
      if (btn) insertMention(btn.getAttribute('data-mention'));
    });

    dom.senderChip.addEventListener('click', function () {
      var s = store.get();
      var opts = store.senderOptions();
      dom.senderList.innerHTML = opts.map(function (o) {
        return '<button type="button" class="sender-item' +
          (o.id === s.settings.senderId ? ' is-active' : '') + '" data-pick-sender="' + esc(o.id) + '">' +
          '<span class="sender-item-icon">' + esc(o.icon) + '</span>' +
          '<span class="sender-item-name">' + esc(o.name) + '</span>' +
          '<span class="sender-item-role">' + esc(o.role) + '</span></button>';
      }).join('');
      openModal('senderModal');
    });

    dom.senderList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-pick-sender]');
      if (!btn) return;
      store.setSender(btn.getAttribute('data-pick-sender'));
      closeModal('senderModal');
    });

    dom.sendBtn.addEventListener('click', sendMessage);

    dom.msgInput.addEventListener('input', autoGrow);
    dom.msgInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage();
      }
    });

    dom.taskForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var title = dom.taskTitle.value.trim();
      if (!title) { dom.taskTitle.focus(); return; }
      store.addTask(title, dom.taskAssignee.value || '미지정');
      dom.taskTitle.value = '';
      toast('작업을 추가했습니다.');
    });

    dom.taskFilters.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-filter]');
      if (btn) store.setTaskFilter(btn.getAttribute('data-filter'));
    });

    dom.taskList.addEventListener('click', function (e) {
      var nextBtn = e.target.closest('[data-task-next]');
      if (nextBtn) {
        var id = nextBtn.getAttribute('data-task-next');
        var task = findById(store.get().tasks, id);
        if (task) {
          var next = task.status === '대기' ? '진행중' : (task.status === '진행중' ? '완료' : '대기');
          store.setTaskStatus(id, next);
        }
        return;
      }
      var delBtn = e.target.closest('[data-task-del]');
      if (delBtn) {
        var tid = delBtn.getAttribute('data-task-del');
        confirmAction('작업 삭제', '이 작업을 삭제할까요?', function () {
          store.removeTask(tid);
          toast('작업을 삭제했습니다.');
        });
      }
    });

    dom.teamList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-agent]');
      if (btn) openAgentModal(btn.getAttribute('data-agent'));
    });

    dom.addAgentBtn.addEventListener('click', function () {
      toast('새 피클은 DB의 /assistants에 스스로 등록하면 자동으로 합류합니다.', 3200);
    });

    dom.agentGoBtn.addEventListener('click', function () {
      var s = store.get();
      var a = findById(s.assistants, agentModalId);
      var report = a ? latestReport(s, a.id) : null;
      if (report && s.rooms[report.roomId]) store.setRoom(report.roomId);
      store.setTab('chat');
      closeModal('agentModal');
      renderMessages(true);
    });

    dom.memoForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = dom.memoInput.value.trim();
      if (!text) { dom.memoInput.focus(); return; }
      store.addMemo(text);
      dom.memoInput.value = '';
      toast('메모를 기록했습니다.');
    });

    dom.memoList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-memo-del]');
      if (!btn) return;
      var id = btn.getAttribute('data-memo-del');
      confirmAction('메모 삭제', '이 메모를 삭제할까요?', function () {
        store.removeMemo(id);
        toast('메모를 삭제했습니다.');
      });
    });

    dom.settingsBtn.addEventListener('click', openSettings);
    dom.saveSettingsBtn.addEventListener('click', saveSettings);
    dom.testConnBtn.addEventListener('click', testConnection);
    dom.disconnectBtn.addEventListener('click', disconnectDb);
    dom.resetDataBtn.addEventListener('click', resetData);

    dom.confirmOkBtn.addEventListener('click', function () {
      var fn = confirmHandler;
      confirmHandler = null;
      closeModal('confirmModal');
      if (typeof fn === 'function') fn();
    });

    dom.confirmCancelBtn.addEventListener('click', function () {
      confirmHandler = null;
      closeModal('confirmModal');
    });

    doc.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) closeModal(closer.getAttribute('data-close'));
    });

    doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      ['agentModal', 'senderModal', 'confirmModal', 'settingsModal'].forEach(function (id) {
        var m = $(id);
        if (m && !m.hidden) closeModal(id);
      });
    });
  }

  /* =======================================================
     초기화
     ======================================================= */
  function cacheDom() {
    dom.officeName = $('officeName');
    dom.connBadge = $('connBadge');
    dom.connText = $('connText');
    dom.meetBtn = $('meetBtn');
    dom.settingsBtn = $('settingsBtn');
    dom.motionToggle = $('motionToggle');
    dom.motionLabel = $('motionLabel');
    dom.mapCount = $('mapCount');
    dom.meetState = $('meetState');
    dom.app = $('app');
    dom.mapToggle = $('mapToggle');
    dom.mapToggleLabel = $('mapToggleLabel');
    dom.mapWrap = $('mapWrap');
    dom.mapStage = $('mapStage');
    dom.mapTip = $('mapTip');
    dom.mainTabs = $('mainTabs');
    dom.panel = $('panel');
    dom.roomTabs = $('roomTabs');
    dom.messageList = $('messageList');
    dom.senderChip = $('senderChip');
    dom.senderChipIcon = $('senderChipIcon');
    dom.senderChipName = $('senderChipName');
    dom.mentionChips = $('mentionChips');
    dom.msgInput = $('msgInput');
    dom.sendBtn = $('sendBtn');
    dom.taskForm = $('taskForm');
    dom.taskTitle = $('taskTitle');
    dom.taskAssignee = $('taskAssignee');
    dom.taskFilters = $('taskFilters');
    dom.taskList = $('taskList');
    dom.taskSummary = $('taskSummary');
    dom.teamList = $('teamList');
    dom.teamSummary = $('teamSummary');
    dom.addAgentBtn = $('addAgentBtn');
    dom.memoForm = $('memoForm');
    dom.memoInput = $('memoInput');
    dom.memoList = $('memoList');
    dom.memoSummary = $('memoSummary');
    dom.agentModal = $('agentModal');
    dom.agentAvatar = $('agentAvatar');
    dom.agentName = $('agentName');
    dom.agentRole = $('agentRole');
    dom.agentStatus = $('agentStatus');
    dom.agentPlace = $('agentPlace');
    dom.agentReport = $('agentReport');
    dom.agentTasks = $('agentTasks');
    dom.agentGoBtn = $('agentGoBtn');
    dom.senderModal = $('senderModal');
    dom.senderList = $('senderList');
    dom.settingsModal = $('settingsModal');
    dom.settingOfficeName = $('settingOfficeName');
    dom.settingFirebaseUrl = $('settingFirebaseUrl');
    dom.settingFirebaseEmail = $('settingFirebaseEmail');
    dom.settingFirebasePassword = $('settingFirebasePassword');
    dom.settingFirebaseApiKey = $('settingFirebaseApiKey');
    dom.settingsConnStatus = $('settingsConnStatus');
    dom.testConnBtn = $('testConnBtn');
    dom.disconnectBtn = $('disconnectBtn');
    dom.resetDataBtn = $('resetDataBtn');
    dom.dataInfo = $('dataInfo');
    dom.saveSettingsBtn = $('saveSettingsBtn');
    dom.confirmModal = $('confirmModal');
    dom.confirmTitle = $('confirmTitle');
    dom.confirmMessage = $('confirmMessage');
    dom.confirmOkBtn = $('confirmOkBtn');
    dom.confirmCancelBtn = $('confirmCancelBtn');
    dom.toast = $('toast');
  }

  function init() {
    cacheDom();
    bindEvents();
    SO.office.init(dom.mapStage);

    store.subscribe(renderAll);
    SO.sync.subscribe(renderConn);

    renderAll();
    renderConn();
    autoGrow();
    SO.sync.init();

    setTimeout(function () { renderMessages(true); }, 60);
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})(window);
