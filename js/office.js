/* =========================================================
   office.js — 2D 평면도 오피스 · 복도 경유 이동 · 걷는 애니메이션
   ========================================================= */
(function (global) {
  'use strict';

  var SO = global.SO = global.SO || {};

  /* ---------- 평면도 좌표계 (390 x 352) ---------- */
  var W = 390;
  var H = 352;

  var WALL = '#c9a878';
  var WALL_SOFT = '#e2d0ae';
  var CORRIDOR = '#f0e2c6';

  var ROOMS = {
    office: {
      key: 'office', name: '오픈형 사무실', icon: '🖥️',
      x: 12, y: 22, w: 162, h: 142,
      floor: '#fcf4e2', door: { x: 174, y: 96 }, inner: { x: 150, y: 96 },
      seats: [[52, 72], [116, 72], [52, 122], [116, 122],
              [144, 42], [144, 100], [144, 150], [32, 150]],
      chat: 'command'
    },
    meeting: {
      key: 'meeting', name: '다용도 회의실', icon: '📊',
      x: 218, y: 22, w: 160, h: 174,
      floor: '#fbf1d9', door: { x: 218, y: 104 }, inner: { x: 244, y: 104 },
      seats: [[262, 70], [298, 60], [334, 70], [262, 148], [298, 156], [334, 148],
              [248, 110], [348, 110]],
      chat: 'main'
    },
    cafe: {
      key: 'cafe', name: '셀프카페', icon: '☕',
      x: 12, y: 170, w: 162, h: 78,
      floor: '#fdf5e6', door: { x: 174, y: 214 }, inner: { x: 152, y: 214 },
      seats: [[26, 212], [58, 212], [88, 212], [30, 230], [58, 230], [86, 230], [114, 230], [150, 196]]
    },
    lounge: {
      key: 'lounge', name: '사랑방', icon: '🛋️',
      x: 12, y: 254, w: 162, h: 76,
      floor: '#fdf3e2', door: { x: 174, y: 300 }, inner: { x: 152, y: 300 },
      seats: [[42, 280], [42, 306], [98, 280], [124, 302], [98, 312], [150, 286]],
      chat: 'lounge'
    },
    play: {
      key: 'play', name: '놀이공간', icon: '🎮',
      x: 218, y: 202, w: 160, h: 128,
      floor: '#fcf4e4', door: { x: 218, y: 272 }, inner: { x: 242, y: 272 },
      seats: [[302, 264], [302, 314], [268, 288], [336, 288],
              [248, 318], [352, 240], [352, 314], [248, 240]]
    }
  };

  var ROOM_ORDER = ['office', 'meeting', 'cafe', 'lounge', 'play'];
  var CORRIDOR_X = 196;

  /* ---------- 작은 유틸 ---------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function rect(x, y, w, h, fill, extra) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
      '" fill="' + fill + '"' + (extra || '') + '/>';
  }

  function circle(cx, cy, r, fill, extra) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill +
      '"' + (extra || '') + '/>';
  }

  function line(x1, y1, x2, y2, stroke, width) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
      '" stroke="' + stroke + '" stroke-width="' + (width || 1) + '" stroke-linecap="round"/>';
  }

  function text(x, y, str, size, fill, weight) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 9) +
      '" fill="' + (fill || '#6b563c') + '"' + (weight ? ' font-weight="' + weight + '"' : '') +
      '>' + esc(str) + '</text>';
  }

  /* ---------- 방 가구 ---------- */
  function desk(x, y) {
    var s = '';
    s += rect(x, y, 46, 14, '#e8cfa4', ' rx="3" stroke="#cfae7e" stroke-width="1"');
    s += rect(x + 11, y + 2.5, 24, 9, '#d5e4ec', ' rx="2" stroke="#aebfc9" stroke-width=".8"');
    s += line(x + 14, y + 6, x + 22, y + 6, '#9fb4c0', 1);
    s += circle(x + 24, y + 26, 5.6, '#eebb8c', ' stroke="#d39f71" stroke-width="1"');
    return s;
  }

  function furniture(key) {
    var s = '';

    if (key === 'office') {
      [[28, 46], [92, 46], [28, 96], [92, 96]].forEach(function (d) {
        s += desk(d[0], d[1]);
      });
      /* 화분 · 서류함 */
      s += rect(16, 138, 12, 14, '#d8b98c', ' rx="2"');
      s += circle(22, 136, 6, '#8fc08a');
      s += circle(140, 136, 6, '#9ecb95');
      s += rect(134, 140, 12, 12, '#dcc096', ' rx="2"');
    }

    if (key === 'meeting') {
      s += '<ellipse cx="298" cy="108" rx="47" ry="32" fill="#edd7b2" stroke="#d3b585" stroke-width="1.2"/>';
      s += '<ellipse cx="298" cy="108" rx="37" ry="23" fill="#f4e3c6"/>';
      s += rect(276, 96, 16, 10, '#fffaf0', ' rx="1.5" stroke="#ded0b4"');
      s += rect(300, 104, 18, 9, '#f6efdd', ' rx="1.5" stroke="#ded0b4"');
      s += circle(290, 116, 2.6, '#e8b48c');
      [[262, 70], [298, 60], [334, 70], [262, 148], [298, 156], [334, 148], [248, 110], [348, 110]]
        .forEach(function (c) {
          s += circle(c[0], c[1], 5.6, '#e6c9a0', ' stroke="#cfa87a" stroke-width=".9"');
        });
      /* 화이트보드 (라벨 오른쪽) · 벽 모니터 */
      s += rect(312, 26, 58, 10, '#fffdf7', ' rx="2" stroke="#cbd6db" stroke-width="1"');
      s += line(318, 30, 344, 30, '#9fb6c2', 1);
      s += line(318, 33, 336, 33, '#c3d2d9', 1);
      s += rect(352, 44, 18, 10, '#c6d8e2', ' rx="2" stroke="#a9bcc7"');
    }

    if (key === 'cafe') {
      s += rect(18, 192, 110, 13, '#e0c59b', ' rx="3" stroke="#c9a878" stroke-width="1"');
      s += rect(24, 186, 22, 10, '#c0ab90', ' rx="2" stroke="#a99277"');
      s += circle(30, 197, 1.6, '#d9725f');
      s += circle(52, 193, 2.2, '#fffaf0');
      s += circle(60, 193, 2.2, '#fffaf0');
      s += circle(26, 212, 4.6, '#f0e0c6', ' stroke="#d9c2a0" stroke-width=".8"');
      s += circle(58, 212, 4.6, '#f0e0c6', ' stroke="#d9c2a0" stroke-width=".8"');
      s += circle(88, 212, 4.6, '#f0e0c6', ' stroke="#d9c2a0" stroke-width=".8"');
      s += circle(44, 230, 11, '#f2e4cb', ' stroke="#dbc49f" stroke-width="1"');
      s += circle(100, 230, 11, '#f2e4cb', ' stroke="#dbc49f" stroke-width="1"');
      s += circle(44, 230, 4, '#c9a878');
      s += circle(100, 230, 4, '#c9a878');
      s += circle(160, 240, 6, '#9ecb95');
      s += rect(156, 244, 8, 6, '#d3b183', ' rx="1.5"');
    }

    if (key === 'lounge') {
      /* 소파 (왼쪽 벽) */
      s += rect(16, 272, 22, 52, '#eeb6a4', ' rx="7"');
      s += rect(16, 272, 7, 52, '#e2a592', ' rx="4"');
      s += circle(28, 284, 5, '#f4c6b5');
      s += circle(28, 308, 5, '#f4c6b5');
      /* 러그 */
      s += '<ellipse cx="104" cy="300" rx="44" ry="24" fill="#f6e3ca" stroke="#e4c9a6" stroke-width="1"/>';
      s += '<ellipse cx="104" cy="300" rx="32" ry="16" fill="none" stroke="#e8cfae" stroke-width="1" stroke-dasharray="3 3"/>';
      /* 책장 */
      s += rect(78, 258, 56, 10, '#d9b68a', ' rx="2" stroke="#c09b6f" stroke-width=".8"');
      s += rect(80, 259, 5, 8, '#c98b6b');
      s += rect(86, 259, 5, 8, '#8fb2c9');
      s += rect(92, 259, 5, 8, '#c7bd7f');
      s += rect(98, 259, 5, 8, '#b58fb5');
      /* 스탠드 · 사이드 테이블 */
      s += circle(150, 266, 4.6, '#f7d98d', ' stroke="#e0bd6d" stroke-width=".8"');
      s += line(150, 270, 150, 276, '#c9a878', 1.4);
      s += rect(144, 276, 12, 3, '#c9a878', ' rx="1.5"');
      s += circle(126, 302, 6.2, '#f0dfc2', ' stroke="#d9c2a0" stroke-width=".9"');
      s += circle(160, 318, 5.4, '#9ecb95');
    }

    if (key === 'play') {
      /* 오락기 */
      s += rect(226, 240, 28, 34, '#8aa9d6', ' rx="3" stroke="#6f8cba" stroke-width="1"');
      s += rect(230, 244, 20, 12, '#d9f0e6', ' rx="2"');
      s += circle(234, 262, 2, '#e2645a');
      s += circle(240, 262, 2, '#e8b23c');
      s += rect(228, 268, 24, 3, '#6f8cba', ' rx="1.5"');
      /* 보드게임 테이블 */
      s += '<polygon points="302,262 326,275 326,301 302,314 278,301 278,275" fill="#ecd8b6" stroke="#d3b585" stroke-width="1.2"/>';
      s += circle(292, 284, 2.4, '#d68f6b');
      s += circle(310, 290, 2.4, '#8fb2c9');
      s += circle(303, 298, 2.4, '#c7bd7f');
      /* 빈백 */
      s += '<ellipse cx="248" cy="318" rx="13" ry="8" fill="#f0b6a6" stroke="#dda08f" stroke-width=".9"/>';
      s += '<ellipse cx="352" cy="240" rx="12" ry="8" fill="#a9c9ea" stroke="#8fafd2" stroke-width=".9"/>';
      s += '<ellipse cx="352" cy="314" rx="12" ry="8" fill="#c9d9a5" stroke="#aebf8c" stroke-width=".9"/>';
      s += circle(362, 214, 5.6, '#9ecb95');
      s += circle(230, 216, 3.2, '#b9d8a9');
    }

    return s;
  }

  function roomLabel(key) {
    var m = ROOMS[key];
    var label = m.icon + ' ' + m.name;
    var w = 16 + m.name.length * 8.6 + 12;
    var x = m.x + 6;
    var y = m.y + 6;
    return '<g class="room-label" pointer-events="none">' +
      rect(x, y, w, 14, '#fffaf0', ' rx="7" stroke="#e5d3b2" stroke-width=".9" opacity=".97"') +
      text(x + 6, y + 10, label, 9) +
      '</g>';
  }

  function doorGap(key) {
    var m = ROOMS[key];
    var d = m.door;
    var s = '';
    if (d.x >= m.x + m.w - 1) {
      /* 오른쪽 벽 */
      s += rect(d.x - 1.4, d.y - 10, 3.2, 20, CORRIDOR, ' rx="1"');
      s += line(d.x, d.y - 10, d.x - 12, d.y - 10, WALL, 1.2);
      s += line(d.x, d.y + 10, d.x - 12, d.y + 10, WALL, 1.2);
    } else {
      /* 왼쪽 벽 */
      s += rect(d.x - 1.4, d.y - 10, 3.2, 20, CORRIDOR, ' rx="1"');
      s += line(d.x, d.y - 10, d.x + 12, d.y - 10, WALL, 1.2);
      s += line(d.x, d.y + 10, d.x + 12, d.y + 10, WALL, 1.2);
    }
    return s;
  }

  /* ---------- SVG 조립 ---------- */
  function buildSvg() {
    var s = '';

    s += '<defs>' +
      '<linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#d8bb90"/><stop offset="1" stop-color="#c19f70"/>' +
      '</linearGradient>' +
      '<linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#dcf0f7"/><stop offset="1" stop-color="#eef8fb"/>' +
      '</linearGradient>' +
      '<filter id="roomShadow" x="-10%" y="-10%" width="130%" height="130%">' +
      '<feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#8b6a3f" flood-opacity=".16"/>' +
      '</filter>' +
      '</defs>';

    /* 바깥 벽 · 바닥 */
    s += rect(2, 2, 386, 348, '#ead9ba', ' rx="18"');
    s += rect(6, 6, 378, 340, '#f8f0dc', ' rx="15" stroke="#c9a878" stroke-width="2.4"');

    /* 위쪽 창문 띠 */
    s += rect(20, 9, 350, 11, 'url(#skyGrad)', ' rx="5" stroke="#b9d6df" stroke-width=".9"');
    for (var wx = 20; wx < 370; wx += 44) {
      s += line(wx, 9, wx, 20, '#cfe3ea', 0.9);
    }

    /* 복도 */
    s += rect(174, 22, 44, 308, CORRIDOR, '');
    s += rect(184, 46, 24, 262, '#f7ead2', ' rx="11" stroke="#e3d1ae" stroke-width="1"');
    s += line(174, 22, 174, 330, WALL_SOFT, 1);
    s += line(218, 22, 218, 330, WALL_SOFT, 1);

    /* 방들 */
    ROOM_ORDER.forEach(function (key) {
      var m = ROOMS[key];
      s += '<g class="room" data-room="' + key + '">';
      s += rect(m.x, m.y, m.w, m.h, m.floor, ' rx="7" stroke="' + WALL +
        '" stroke-width="2" filter="url(#roomShadow)"');
      s += rect(m.x + 3.4, m.y + 3.4, m.w - 6.8, m.h - 6.8, 'none',
        ' rx="5" stroke="#e6d6b6" stroke-width=".8"');
      s += furniture(key);
      s += roomLabel(key);
      s += doorGap(key);
      s += '</g>';
    });

    /* 입구 */
    s += rect(184, 328, 24, 6, CORRIDOR, '');
    s += rect(180, 334, 32, 6, '#e6cda6', ' rx="3" stroke="#c9a878" stroke-width="1"');
    s += text(196, 348, '입구', 7.5, '#9b8262');
    s += line(180, 341, 212, 341, '#c9a878', 1);

    /* 방 탭 영역 (투명) */
    ROOM_ORDER.forEach(function (key) {
      var m = ROOMS[key];
      s += '<rect class="room-hit" data-room="' + key + '" x="' + m.x + '" y="' + m.y +
        '" width="' + m.w + '" height="' + m.h + '" rx="7" fill="transparent"/>';
    });

    return s;
  }

  /* ---------- 길찾기 그래프 ---------- */
  var nodes = {};
  var adj = {};

  function addNode(id, x, y) {
    nodes[id] = { x: x, y: y };
    adj[id] = adj[id] || [];
  }

  function link(a, b) {
    if (!nodes[a] || !nodes[b]) return;
    var d = Math.sqrt(Math.pow(nodes[a].x - nodes[b].x, 2) + Math.pow(nodes[a].y - nodes[b].y, 2));
    adj[a].push({ id: b, w: d });
    adj[b].push({ id: a, w: d });
  }

  var CORRIDOR_YS = [40, 72, 96, 140, 178, 214, 252, 272, 300, 326];

  function buildGraph() {
    nodes = {};
    adj = {};

    CORRIDOR_YS.forEach(function (y, i) { addNode('c' + i, CORRIDOR_X, y); });
    for (var i = 0; i < CORRIDOR_YS.length - 1; i++) link('c' + i, 'c' + (i + 1));

    ROOM_ORDER.forEach(function (key) {
      var m = ROOMS[key];
      addNode('d_' + key, m.door.x, m.door.y);
      addNode('i_' + key, m.inner.x, m.inner.y);
      link('d_' + key, 'i_' + key);

      var best = 'c0';
      var bd = 1e9;
      CORRIDOR_YS.forEach(function (y, j) {
        var d = Math.abs(y - m.door.y);
        if (d < bd) { bd = d; best = 'c' + j; }
      });
      link('d_' + key, best);

      m.seats.forEach(function (sp, si) {
        var id = 's_' + key + '_' + si;
        addNode(id, sp[0], sp[1]);
        link(id, 'i_' + key);
      });
    });
  }

  function dijkstra(startId, goalId) {
    if (!nodes[startId] || !nodes[goalId]) return null;
    var dist = {};
    var prev = {};
    var visited = {};
    Object.keys(nodes).forEach(function (id) { dist[id] = Infinity; });
    dist[startId] = 0;

    while (true) {
      var cur = null;
      var cd = Infinity;
      Object.keys(dist).forEach(function (id) {
        if (!visited[id] && dist[id] < cd) { cd = dist[id]; cur = id; }
      });
      if (cur === null) break;
      if (cur === goalId) break;
      visited[cur] = 1;
      adj[cur].forEach(function (e) {
        var nd = dist[cur] + e.w;
        if (nd < dist[e.id]) { dist[e.id] = nd; prev[e.id] = cur; }
      });
    }

    if (dist[goalId] === Infinity) return null;
    var path = [];
    var n = goalId;
    while (n && n !== startId) { path.unshift(n); n = prev[n]; }
    return path;
  }

  /* ---------- 캐릭터 ---------- */
  var stageEl = null;
  var layerEl = null;
  var agents = {};
  var desired = {};
  var wanderOn = true;
  var selectHandler = null;
  var rafId = null;
  var lastTs = 0;
  var wanderTimer = 0;

  var SPEED = 56;

  function critter(color) {
    return '<svg class="critter" viewBox="0 0 36 32" aria-hidden="true">' +
      '<ellipse cx="18" cy="29.6" rx="10" ry="2.4" fill="#5a3c1e" opacity=".13"/>' +
      '<ellipse cx="18" cy="17" rx="12" ry="11.4" fill="' + color + '"/>' +
      '<ellipse cx="18" cy="17" rx="12" ry="11.4" fill="none" stroke="#405a38" stroke-opacity=".28" stroke-width="1"/>' +
      '<path d="M18 6.4c.2-2.6 1.9-4.4 4.4-4.8-.4 2.7-1.9 4.3-4.4 4.8z" fill="#8fc98a" stroke="#6aa864" stroke-width=".7"/>' +
      '<circle cx="13.4" cy="15.4" r="2.7" fill="#fffdf8"/>' +
      '<circle cx="22.6" cy="15.4" r="2.7" fill="#fffdf8"/>' +
      '<circle cx="13.9" cy="16" r="1.35" fill="#38302a"/>' +
      '<circle cx="22.1" cy="16" r="1.35" fill="#38302a"/>' +
      '<path d="M15.3 21.2c1.6 1.4 3.8 1.4 5.4 0" stroke="#38302a" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
      '<circle cx="9.6" cy="20.2" r="1.6" fill="#f2a0a0" opacity=".5"/>' +
      '<circle cx="26.4" cy="20.2" r="1.6" fill="#f2a0a0" opacity=".5"/>' +
      '<ellipse cx="14" cy="27.2" rx="2.3" ry="1.3" fill="#000" opacity=".17"/>' +
      '<ellipse cx="22" cy="27.2" rx="2.3" ry="1.3" fill="#000" opacity=".17"/>' +
      '</svg>';
  }

  function createAgentEl(a) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'agent';
    el.setAttribute('data-id', a.id);
    el.setAttribute('aria-label', a.name + ' 정보 보기');
    el.style.setProperty('--accent', a.color || '#7dbb74');
    el.innerHTML =
      '<span class="agent-bob">' + critter(a.color || '#7dbb74') + '</span>' +
      '<span class="agent-tag"><i class="agent-dot" aria-hidden="true"></i>' +
      '<span class="agent-tag-name">' + esc(a.name) + '</span></span>';
    el.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (typeof selectHandler === 'function') selectHandler({ type: 'agent', id: a.id });
    });
    return el;
  }

  function step(a, dt) {
    /* 한꺼번에 몰려 나가지 않게 조금씩 시차를 두고 출발한다 */
    if (a.waitUntil) {
      if (Date.now() < a.waitUntil) return;
      a.waitUntil = 0;
    }
    if (!a.path.length) {
      if (a.walking) {
        a.walking = false;
        a.el.classList.remove('is-walk');
        a.el.classList.add('is-settled');
        a.roomKey = a.targetRoom;
        a.nodeId = a.targetNode;
      }
      return;
    }
    var next = a.path[0];
    var dx = next.x - a.x;
    var dy = next.y - a.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var move = a.speed * dt;
    if (dist <= move) {
      a.x = next.x;
      a.y = next.y;
      a.path.shift();
      if (a.path.length) a.nodeId = next.node;
    } else {
      a.x += dx / dist * move;
      a.y += dy / dist * move;
      if (Math.abs(dx) > 0.4) {
        var left = dx < 0;
        if (left !== a.facingLeft) {
          a.facingLeft = left;
          a.el.classList.toggle('is-left', left);
        }
      }
    }
    place(a);
  }

  function place(a) {
    a.el.style.left = (a.x / W * 100).toFixed(3) + '%';
    a.el.style.top = (a.y / H * 100).toFixed(3) + '%';
  }

  function nearestStartNode(a) {
    if (a.roomKey && nodes['i_' + a.roomKey]) {
      var bestSeat = null;
      var bd = 1e9;
      ROOMS[a.roomKey].seats.forEach(function (sp, i) {
        var d = Math.sqrt(Math.pow(sp[0] - a.x, 2) + Math.pow(sp[1] - a.y, 2));
        if (d < bd) { bd = d; bestSeat = 's_' + a.roomKey + '_' + i; }
      });
      if (bd < 26) return bestSeat;
      return 'i_' + a.roomKey;
    }
    var best = 'c0';
    var bd2 = 1e9;
    Object.keys(nodes).forEach(function (id) {
      if (id.charAt(0) !== 'c') return;
      var d = Math.sqrt(Math.pow(nodes[id].x - a.x, 2) + Math.pow(nodes[id].y - a.y, 2));
      if (d < bd2) { bd2 = d; best = id; }
    });
    return best;
  }

  function walkTo(a, roomKey, seatIndex) {
    var m = ROOMS[roomKey];
    if (!m) return;
    var targetNode = 's_' + roomKey + '_' + seatIndex;
    if (!nodes[targetNode]) targetNode = 'i_' + roomKey;
    if (a.walking && a.targetNode === targetNode && a.targetRoom === roomKey) return;

    var startId = nearestStartNode(a);
    var route = dijkstra(startId, targetNode) || [];
    var lane = a.lane || 0;
    var pts = route.map(function (id) {
      /* 복도에서는 서로 부딪히지 않게 차선을 살짝 비켜 걷는다 */
      var dx = id.charAt(0) === 'c' ? lane : (id.charAt(0) === 'd' ? lane / 2 : 0);
      return { x: nodes[id].x + dx, y: nodes[id].y, node: id };
    });

    a.path = pts;
    a.targetNode = targetNode;
    a.targetRoom = roomKey;
    a.roomKey = null;
    if (!a.walking && pts.length) {
      a.walking = true;
      a.el.classList.add('is-walk');
      a.el.classList.remove('is-seated', 'is-idle');
    }
    if (!pts.length) {
      a.walking = false;
      a.roomKey = roomKey;
      a.el.classList.remove('is-walk');
    }
  }

  /* 방마다 자리 배분 */
  function assignSeats(list) {
    var byRoom = {};
    list.forEach(function (a) {
      var r = desired[a.id];
      if (!ROOMS[r]) return;
      if (!byRoom[r]) byRoom[r] = [];
      byRoom[r].push(a);
    });
    Object.keys(byRoom).forEach(function (roomKey) {
      var room = ROOMS[roomKey];
      byRoom[roomKey].forEach(function (a, i) {
        var idx = i % room.seats.length;
        var seat = room.seats[idx];
        var jitter = i >= room.seats.length ? (i >= room.seats.length * 2 ? 4 : -4) : 0;
        a.seatIndex = idx;
        a.seatTarget = { x: seat[0] + jitter, y: seat[1] + (i >= room.seats.length ? 4 : 0) };

        /* 새로 합류한 피클은 제자리에서 시작 */
        if (a.isNew) {
          a.isNew = false;
          a.x = a.seatTarget.x;
          a.y = a.seatTarget.y;
          a.roomKey = roomKey;
          a.nodeId = 's_' + roomKey + '_' + idx;
          a.path = [];
          a.walking = false;
          a.el.classList.remove('is-walk');
          place(a);
        } else if (a.roomKey === roomKey && !a.walking) {
          /* 이미 그 방에 있으면 가까운 자리로만 살짝 이동 */
          var dx = a.x - a.seatTarget.x;
          var dy = a.y - a.seatTarget.y;
          if (Math.sqrt(dx * dx + dy * dy) > 5) walkTo(a, roomKey, idx);
          else {
            a.x = a.seatTarget.x;
            a.y = a.seatTarget.y;
            place(a);
          }
        } else {
          if (a.roomKey !== roomKey && !a.walking) {
            a.waitUntil = Date.now() + Math.round(Math.random() * 900) + i * 180;
          }
          walkTo(a, roomKey, idx);
        }
        a.el.classList.toggle('is-work', !!(a.working && roomKey === 'office'));
        /* 이름표가 서로 겹치지 않게 한 명 걸러 위/아래로 번갈아 붙인다 */
        a.el.classList.toggle('is-tag-top', idx % 2 === 1);
      });
    });
  }

  function wanderRoom(current) {
    var pool = ['cafe', 'lounge', 'play', 'office', 'cafe', 'lounge', 'play'];
    var pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick === current) pick = pool[Math.floor(Math.random() * pool.length)];
    return pick;
  }

  function tickWander(dt) {
    if (!wanderOn) return;
    wanderTimer += dt;
    if (wanderTimer < 6) return;
    wanderTimer = 0;
    Object.keys(agents).forEach(function (id) {
      var a = agents[id];
      if (!a.auto || a.walking) return;
      if (a.nextWander && Date.now() < a.nextWander) return;
      var nowRoom = a.roomKey || 'office';
      var nextRoom = wanderRoom(nowRoom);
      desired[id] = nextRoom;
      a.nextWander = Date.now() + 16000 + Math.random() * 26000;
      a.working = false;
    });
    assignSeats(Object.keys(agents).map(function (id) { return agents[id]; }));
  }

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.06, (ts - lastTs) / 1000);
    lastTs = ts;
    Object.keys(agents).forEach(function (id) { step(agents[id], dt); });
    tickWander(dt);
    rafId = global.requestAnimationFrame(loop);
  }

  /* ---------- 공개 ---------- */
  var api = {
    W: W,
    H: H,
    ROOMS: ROOMS,

    init: function (stage) {
      stageEl = stage;
      stage.innerHTML =
        '<svg class="office-svg" viewBox="0 0 ' + W + ' ' + H + '" ' +
        'preserveAspectRatio="xMidYMid meet" role="img" ' +
        'aria-label="오픈형 사무실, 다용도 회의실, 셀프카페, 사랑방, 놀이공간이 복도로 이어진 2D 평면도">' +
        buildSvg() + '</svg>' +
        '<div class="agent-layer"></div>';
      layerEl = stage.querySelector('.agent-layer');
      buildGraph();

      stage.addEventListener('click', function (ev) {
        var hit = ev.target.closest('.room-hit');
        if (hit && typeof selectHandler === 'function') {
          selectHandler({ type: 'room', id: hit.getAttribute('data-room') });
        }
      });

      if (rafId) global.cancelAnimationFrame(rafId);
      lastTs = 0;
      rafId = global.requestAnimationFrame(loop);
    },

    onSelect: function (fn) { selectHandler = fn; },

    setWander: function (on) { wanderOn = !!on; },

    /**
     * data = {
     *   agents: [{id,name,icon,color,working}],
     *   targets: { id: 'office'|'meeting'|'cafe'|'lounge'|'play'|'auto' }
     * }
     */
    update: function (data) {
      if (!layerEl) return;
      var list = (data && data.agents) || [];
      var targets = (data && data.targets) || {};
      var seen = {};

      list.forEach(function (a) {
        var id = a.id;
        seen[id] = 1;
        var ag = agents[id];
        if (!ag) {
          var room = (targets[id] && ROOMS[targets[id]]) ? targets[id] : 'office';
          var seat = ROOMS[room].seats[0];
          ag = {
            id: id,
            x: seat[0],
            y: seat[1],
            path: [],
            walking: false,
            isNew: true,
            roomKey: room,
            nodeId: 's_' + room + '_0',
            seatIndex: 0,
            lane: ((a.id.charCodeAt(1) || 0) % 3 - 1) * 6,
            facingLeft: false,
            speed: SPEED * (0.9 + Math.random() * 0.25),
            el: null,
            color: a.color
          };
          ag.el = createAgentEl(a);
          layerEl.appendChild(ag.el);
          agents[id] = ag;
          place(ag);
        }
        ag.name = a.name;
        ag.working = !!a.working;
        ag.auto = targets[id] === 'auto' || !targets[id];
        if (targets[id] && ROOMS[targets[id]]) desired[id] = targets[id];
        else if (!desired[id]) desired[id] = ag.roomKey || 'office';
        ag.el.setAttribute('aria-label', a.name + ' 정보 보기');
        ag.el.classList.toggle('is-work', !!(ag.working && (desired[id] === 'office')));
        var tag = ag.el.querySelector('.agent-tag-name');
        if (tag && tag.textContent !== a.name) tag.textContent = a.name;
      });

      Object.keys(agents).forEach(function (id) {
        if (seen[id]) return;
        if (agents[id].el.parentNode) agents[id].el.parentNode.removeChild(agents[id].el);
        delete agents[id];
        delete desired[id];
      });

      assignSeats(Object.keys(agents).map(function (id) { return agents[id]; }));
    },

    highlightRoom: function (roomKey) {
      if (!stageEl) return;
      var rects = stageEl.querySelectorAll('.room-hit');
      for (var i = 0; i < rects.length; i++) {
        rects[i].classList.toggle('is-active', rects[i].getAttribute('data-room') === roomKey);
      }
    },

    state: function () {
      return Object.keys(agents).map(function (id) {
        var a = agents[id];
        return {
          id: id,
          name: a.name,
          x: Math.round(a.x),
          y: Math.round(a.y),
          room: a.roomKey || null,
          target: a.targetRoom || desired[id] || null,
          walking: !!a.walking
        };
      });
    },

    roomOf: function (id) {
      var a = agents[id];
      return a ? (a.roomKey || a.targetRoom || null) : null;
    },

    membersOf: function (roomKey) {
      return Object.keys(agents).filter(function (id) {
        var a = agents[id];
        return (a.roomKey === roomKey) || (!a.roomKey && a.targetRoom === roomKey);
      }).map(function (id) { return agents[id].name; });
    }
  };

  SO.office = api;

})(window);
