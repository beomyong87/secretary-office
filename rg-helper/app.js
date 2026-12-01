/* 로켓그로스 마진 도우미 — 화면 동작 */
(function () {
  'use strict';

  var Core = window.RGCore;
  var $ = function (id) { return document.getElementById(id); };

  var CALC_KEY = 'rg-helper:calc:v1';
  var STORE_KEY = 'rg-helper:products:v1';

  var CHECK_SECTIONS = [
    {
      id: 'thumb', title: '썸네일', items: [
        { id: 'thumb_cut', label: '제품 단독 컷 촬영·누끼 보정' },
        { id: 'thumb_size', label: '정사각 1000×1000px 이상, 배경 규칙 확인' },
        { id: 'thumb_copy', label: '한 줄 후킹 카피 얹기' }
      ]
    },
    {
      id: 'detail', title: '상세페이지', items: [
        { id: 'detail_flow', label: '문제 → 해결 → 스펙 → 후기 순서 설계' },
        { id: 'detail_shot', label: '실사용·비교 컷 촬영' },
        { id: 'detail_spec', label: '소재·사이즈·구성 표 정리' },
        { id: 'detail_policy', label: '배송·교환·반품 안내 문구' }
      ]
    },
    {
      id: 'wing', title: 'WING 등록', items: [
        { id: 'wing_cat', label: '카테고리와 수수료율 확인' },
        { id: 'wing_name', label: '상품명·검색어 최적화' },
        { id: 'wing_price', label: '판매가·재고·배송비 입력' },
        { id: 'wing_rg', label: '로켓그로스 입고 신청 (포장 사이즈)' },
        { id: 'wing_check', label: '등록 후 검수 상태 확인' }
      ]
    }
  ];

  var TOTAL_CHECKS = CHECK_SECTIONS.reduce(function (n, s) { return n + s.items.length; }, 0);

  /* ---------------- 공통 ---------------- */

  function money(n) {
    return Math.round(n).toLocaleString('ko-KR');
  }

  function fmtWon(v) {
    var sign = v < 0 ? '−' : '';
    return sign + money(Math.abs(v)) + '원';
  }

  function digits(str) {
    var d = String(str == null ? '' : str).replace(/[^0-9]/g, '');
    return d ? parseInt(d, 10) : 0;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }

  /* ---------------- 화면 전환 ---------------- */

  var SUBTITLES = {
    calc: '판매가만 넣으면 순이익·손익분기 판가까지',
    prep: '상품별 가설과 준비 체크리스트를 한곳에'
  };

  function setView(name) {
    var isCalc = name === 'calc';
    $('view-calc').hidden = !isCalc;
    $('view-prep').hidden = isCalc;
    $('tabCalc').classList.toggle('is-active', isCalc);
    $('tabPrep').classList.toggle('is-active', !isCalc);
    $('tabCalc').setAttribute('aria-selected', String(isCalc));
    $('tabPrep').setAttribute('aria-selected', String(!isCalc));
    $('subtitle').textContent = SUBTITLES[name] || SUBTITLES.calc;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  $('tabCalc').addEventListener('click', function () { setView('calc'); });
  $('tabPrep').addEventListener('click', function () { setView('prep'); });

  /* ---------------- 계산기 ---------------- */

  var calc = {
    price: 0,
    cost: 0,
    feeRate: 10.8,
    feeVat: true,
    ship: 2200,
    shipSize: 'small',
    ad: 0,
    taxMode: 'general'
  };

  function restoreCalc() {
    var raw = safeGet(CALC_KEY);
    if (!raw) return;
    try {
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.price === 'number') calc.price = saved.price;
      if (typeof saved.cost === 'number') calc.cost = saved.cost;
      if (typeof saved.feeRate === 'number') calc.feeRate = saved.feeRate;
      if (typeof saved.feeVat === 'boolean') calc.feeVat = saved.feeVat;
      if (typeof saved.ship === 'number') calc.ship = saved.ship;
      if (typeof saved.shipSize === 'string') calc.shipSize = saved.shipSize;
      if (typeof saved.ad === 'number') calc.ad = saved.ad;
      if (typeof saved.taxMode === 'string') calc.taxMode = saved.taxMode;
    } catch (e) { /* 저장값이 깨졌으면 기본값 사용 */ }
  }

  function persistCalc() {
    safeSet(CALC_KEY, JSON.stringify(calc));
  }

  function bindMoney(el, key) {
    el.addEventListener('input', function () {
      var selStart = el.selectionStart == null ? el.value.length : el.selectionStart;
      var digitsBefore = el.value.slice(0, selStart).replace(/[^0-9]/g, '').length;
      var all = el.value.replace(/[^0-9]/g, '').slice(0, 12);
      var formatted = all ? Number(all).toLocaleString('ko-KR') : '';
      el.value = formatted;

      if (document.activeElement === el) {
        var pos = 0;
        var seen = 0;
        while (pos < formatted.length && seen < digitsBefore) {
          if (/[0-9]/.test(formatted.charAt(pos))) seen++;
          pos++;
        }
        try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      }

      calc[key] = digits(all);
      if (key === 'ship') {
        calc.shipSize = matchShipSize(calc.ship);
        $('shipSize').value = calc.shipSize;
      }
      update();
    });
  }

  function bindRate(el) {
    el.addEventListener('input', function () {
      var v = el.value.replace(/[^0-9.]/g, '');
      var firstDot = v.indexOf('.');
      if (firstDot !== -1) {
        v = v.slice(0, firstDot + 1) + v.slice(firstDot + 1).replace(/\./g, '');
        var parts = v.split('.');
        v = parts[0].slice(0, 3) + '.' + (parts[1] || '').slice(0, 2);
      } else {
        v = v.slice(0, 3);
      }
      el.value = v;
      var n = parseFloat(v);
      calc.feeRate = isFinite(n) ? n : 0;
      update();
    });
  }

  function matchShipSize(fee) {
    for (var i = 0; i < Core.SHIP_SIZES.length; i++) {
      if (Core.SHIP_SIZES[i].fee === fee) return Core.SHIP_SIZES[i].id;
    }
    return 'custom';
  }

  function buildShipOptions() {
    var sel = $('shipSize');
    sel.innerHTML = '';
    Core.SHIP_SIZES.forEach(function (s) {
      var opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.label + ' · ' + money(s.fee) + '원';
      sel.appendChild(opt);
    });
    var custom = document.createElement('option');
    custom.value = 'custom';
    custom.textContent = '직접 입력';
    sel.appendChild(custom);
  }

  function readCalc() {
    return {
      price: calc.price,
      cost: calc.cost,
      feeRatePct: calc.feeRate,
      feeVatIncluded: calc.feeVat,
      shipFee: calc.ship,
      adCost: calc.ad,
      taxMode: calc.taxMode
    };
  }

  function renderRows(rows) {
    var ul = $('rows');
    ul.innerHTML = '';
    rows.forEach(function (r) {
      var li = document.createElement('li');
      if (r.kind === 'sub') li.className = 'sub';
      if (r.kind === 'total') li.className = 'total';

      var span = document.createElement('span');
      span.textContent = r.label;
      var b = document.createElement('b');
      b.textContent = fmtWon(r.value);
      if (r.kind !== 'sub') {
        if (r.value < 0) b.className = 'neg';
        else if (r.value > 0 && r.kind !== 'total') b.className = 'pos';
        if (r.kind === 'total') b.className = r.value < 0 ? 'neg' : (r.value > 0 ? 'pos' : '');
      }
      li.appendChild(span);
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function update() {
    var inp = readCalc();
    var res = Core.compute(inp);
    var effPct = (res.feeRate * 100).toFixed(2).replace(/\.?0+$/, '');

    $('feeHint').textContent = '실효 ' + effPct + '% 적용 중 · 수수료 ' + money(res.fee) + '원'
      + (calc.feeVat ? ' (부가세 포함)' : ' (부가세 별도)');

    var netEl = $('net');
    var noteEl = $('netNote');
    var hasPrice = calc.price > 0;

    if (!hasPrice) {
      netEl.textContent = '—';
      netEl.className = 'big zero';
      noteEl.textContent = '판매가를 입력하면 바로 계산돼요';
      $('margin').textContent = '—';
      $('roi').textContent = '—';
      $('settle').textContent = '—';
      $('bep').textContent = '—';
      $('bepNote').textContent = '판매가를 먼저 넣어 주세요';
    } else {
      netEl.textContent = fmtWon(res.net);
      netEl.className = 'big ' + (res.net > 0 ? 'pos' : (res.net < 0 ? 'neg' : 'zero'));
      noteEl.textContent = res.net > 0
        ? '판매가의 ' + res.marginPct.toFixed(1) + '%가 내 몫이에요'
        : (res.net < 0 ? '팔수록 손해예요 · 판가를 올리거나 원가를 낮춰 보세요' : '본전이에요');

      $('margin').textContent = res.marginPct == null ? '—' : res.marginPct.toFixed(1) + '%';
      $('roi').textContent = res.roiPct == null ? '—' : res.roiPct.toFixed(1) + '%';
      $('settle').textContent = fmtWon(res.settlement);

      var bepRaw = Core.breakeven(inp);
      if (bepRaw == null) {
        $('bep').textContent = '계산 불가';
        $('bepNote').textContent = '수수료율을 확인해 주세요';
      } else if (bepRaw <= 0) {
        $('bep').textContent = '0원';
        $('bepNote').textContent = '비용이 없어 어떤 가격에서도 본전 이상이에요';
      } else {
        var bep = Core.roundUp100(bepRaw);
        var gap = calc.price - bep;
        $('bep').textContent = money(bep) + '원';
        $('bepNote').textContent = gap >= 0
          ? '본전까지 ' + money(gap) + '원 여유'
          : '본전까지 ' + money(-gap) + '원 부족';
      }
    }

    renderRows(res.rows);
    persistCalc();
  }

  function setInputValue(id, value) {
    var el = $(id);
    el.value = value > 0 ? money(value) : '';
  }

  function syncInputs() {
    setInputValue('price', calc.price);
    setInputValue('cost', calc.cost);
    setInputValue('ship', calc.ship);
    setInputValue('ad', calc.ad);
    $('feeRate').value = calc.feeRate ? String(calc.feeRate) : '';
    $('feeVat').checked = calc.feeVat;
    $('taxMode').value = calc.taxMode;
    $('shipSize').value = calc.shipSize === 'custom' ? 'custom' : matchShipSize(calc.ship);

    var size = null;
    for (var i = 0; i < Core.SHIP_SIZES.length; i++) {
      if (Core.SHIP_SIZES[i].id === calc.shipSize) size = Core.SHIP_SIZES[i];
    }
    $('shipHint').textContent = (size ? size.label + ' · ' + size.desc + ' — ' : '')
      + '요금표 최저가 기준(프로모션, VAT 별도). 실제 청구액은 WING에서 확인하세요.';
  }

  function initCalc() {
    buildShipOptions();
    restoreCalc();
    syncInputs();

    bindMoney($('price'), 'price');
    bindMoney($('cost'), 'cost');
    bindMoney($('ship'), 'ship');
    bindMoney($('ad'), 'ad');
    bindRate($('feeRate'));

    $('feeRate').addEventListener('blur', function () {
      if ($('feeRate').value === '') {
        calc.feeRate = 10.8;
        $('feeRate').value = '10.8';
        update();
      }
    });

    $('feeVat').addEventListener('change', function () {
      calc.feeVat = $('feeVat').checked;
      update();
    });

    $('shipSize').addEventListener('change', function () {
      var id = $('shipSize').value;
      calc.shipSize = id;
      if (id !== 'custom') {
        for (var i = 0; i < Core.SHIP_SIZES.length; i++) {
          if (Core.SHIP_SIZES[i].id === id) {
            calc.ship = Core.SHIP_SIZES[i].fee;
            setInputValue('ship', calc.ship);
          }
        }
      }
      syncInputs();
      update();
    });

    $('taxMode').addEventListener('change', function () {
      calc.taxMode = $('taxMode').value;
      update();
    });

    $('presetBtn').addEventListener('click', function () {
      calc.price = 21900;
      calc.cost = 13500;
      calc.feeRate = 10.8;
      calc.feeVat = true;
      calc.ship = 2200;
      calc.shipSize = 'small';
      calc.ad = 0;
      calc.taxMode = 'general';
      syncInputs();
      update();
      toast('압축파우치 예시 값을 넣었어요');
      $('resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('resetBtn').addEventListener('click', function () {
      calc.price = 0;
      calc.cost = 0;
      calc.feeRate = 10.8;
      calc.feeVat = true;
      calc.ship = 2200;
      calc.shipSize = 'small';
      calc.ad = 0;
      calc.taxMode = 'general';
      syncInputs();
      update();
      toast('입력을 초기화했어요');
    });

    update();
  }

  /* ---------------- 상품 준비 ---------------- */

  var store = { products: [] };
  var editingId = null;

  function loadStore() {
    var raw = safeGet(STORE_KEY);
    if (!raw) return;
    try {
      var data = JSON.parse(raw);
      if (data && Array.isArray(data.products)) {
        store.products = data.products.filter(function (p) { return p && typeof p === 'object'; });
      }
    } catch (e) {
      toast('저장된 상품 데이터를 읽지 못했어요');
    }
  }

  function saveStore() {
    if (!safeSet(STORE_KEY, JSON.stringify({ version: 1, products: store.products }))) {
      toast('저장 공간을 쓸 수 없어요 (시크릿 모드 확인)');
      return false;
    }
    return true;
  }

  function countChecked(checks) {
    var n = 0;
    for (var k in checks) if (Object.prototype.hasOwnProperty.call(checks, k) && checks[k]) n++;
    return n;
  }

  function renderProductList() {
    var list = $('prodList');
    list.innerHTML = '';
    var sorted = store.products.slice().sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    $('prodCount').textContent = String(sorted.length);
    $('prodEmpty').hidden = sorted.length > 0;

    sorted.forEach(function (p) {
      var done = countChecked(p.checks || {});
      var pct = Math.round((done / TOTAL_CHECKS) * 100);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prod-item';

      var main = document.createElement('span');
      main.className = 'pi-main';
      var name = document.createElement('span');
      name.className = 'pi-name';
      name.textContent = p.name || '(이름 없음)';
      var hypo = document.createElement('span');
      hypo.className = 'pi-hypo';
      hypo.textContent = p.hypo || '1줄 가설을 아직 안 적었어요';
      main.appendChild(name);
      main.appendChild(hypo);

      var prog = document.createElement('span');
      prog.className = 'pi-prog';
      var b = document.createElement('b');
      b.textContent = done + '/' + TOTAL_CHECKS;
      var bar = document.createElement('span');
      bar.className = 'bar';
      var fill = document.createElement('i');
      fill.style.width = pct + '%';
      bar.appendChild(fill);
      prog.appendChild(b);
      prog.appendChild(bar);

      btn.appendChild(main);
      btn.appendChild(prog);
      btn.addEventListener('click', function () { openEditor(p.id); });
      list.appendChild(btn);
    });
  }

  function renderChecks(checks) {
    var box = $('checks');
    box.innerHTML = '';
    CHECK_SECTIONS.forEach(function (section) {
      var group = document.createElement('div');
      group.className = 'chk-group';
      var title = document.createElement('div');
      title.className = 'chk-title';
      var t1 = document.createElement('span');
      t1.textContent = section.title;
      var doneInSection = section.items.filter(function (it) { return !!checks[it.id]; }).length;
      var t2 = document.createElement('span');
      t2.textContent = doneInSection + '/' + section.items.length;
      title.appendChild(t1);
      title.appendChild(t2);
      group.appendChild(title);

      section.items.forEach(function (item) {
        var label = document.createElement('label');
        label.className = 'chk' + (checks[item.id] ? ' done' : '');
        var input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!checks[item.id];
        input.setAttribute('data-check', item.id);
        input.addEventListener('change', function () {
          label.classList.toggle('done', input.checked);
          var secDone = section.items.filter(function (it) {
            var el = document.querySelector('input[data-check="' + it.id + '"]');
            return el && el.checked;
          }).length;
          t2.textContent = secDone + '/' + section.items.length;
          updateCheckCounts();
        });
        var text = document.createElement('span');
        text.textContent = item.label;
        label.appendChild(input);
        label.appendChild(text);
        group.appendChild(label);
      });

      box.appendChild(group);
    });
  }

  function updateCheckCounts() {
    var done = 0;
    CHECK_SECTIONS.forEach(function (s) {
      s.items.forEach(function (it) {
        var el = document.querySelector('input[data-check="' + it.id + '"]');
        if (el && el.checked) done++;
      });
    });
    var titleSpan = $('editorTitle');
    if (editingId) {
      titleSpan.textContent = '상품 준비 수정 · ' + done + '/' + TOTAL_CHECKS;
    } else {
      titleSpan.textContent = '새 상품 준비 · ' + done + '/' + TOTAL_CHECKS;
    }
  }

  function collectChecks() {
    var checks = {};
    CHECK_SECTIONS.forEach(function (s) {
      s.items.forEach(function (it) {
        var el = document.querySelector('input[data-check="' + it.id + '"]');
        checks[it.id] = !!(el && el.checked);
      });
    });
    return checks;
  }

  function fillComplaints(list) {
    for (var i = 0; i < 3; i++) {
      $('pc' + i).value = (list && list[i]) ? list[i] : '';
    }
  }

  function openEditor(id) {
    editingId = id || null;
    var p = null;
    if (editingId) {
      for (var i = 0; i < store.products.length; i++) {
        if (store.products[i].id === editingId) p = store.products[i];
      }
    }

    $('pName').value = p ? (p.name || '') : '';
    $('pHypo').value = p ? (p.hypo || '') : '';
    fillComplaints(p ? p.complaints : []);
    $('pHook').value = p ? (p.hook || '') : '';
    renderChecks(p ? (p.checks || {}) : {});
    $('deleteBtn').hidden = !p;
    updateCheckCounts();

    $('editorCard').hidden = false;
    $('editorCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeEditor() {
    editingId = null;
    $('editorCard').hidden = true;
  }

  function newId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function saveProduct() {
    var name = $('pName').value.trim();
    if (!name) {
      toast('상품명을 먼저 적어 주세요');
      $('pName').focus();
      return;
    }
    var complaints = [];
    for (var i = 0; i < 3; i++) {
      var v = $('pc' + i).value.trim();
      if (v) complaints.push(v);
    }
    var payload = {
      name: name,
      hypo: $('pHypo').value.trim(),
      complaints: complaints,
      hook: $('pHook').value.trim(),
      checks: collectChecks(),
      updatedAt: Date.now()
    };

    if (editingId) {
      for (var j = 0; j < store.products.length; j++) {
        if (store.products[j].id === editingId) {
          payload.id = editingId;
          payload.createdAt = store.products[j].createdAt || payload.updatedAt;
          store.products[j] = payload;
        }
      }
    } else {
      payload.id = newId();
      payload.createdAt = payload.updatedAt;
      store.products.push(payload);
    }

    if (!saveStore()) return;
    renderProductList();
    closeEditor();
    toast('저장했어요');
  }

  function deleteProduct() {
    if (!editingId) return;
    var p = null;
    for (var i = 0; i < store.products.length; i++) {
      if (store.products[i].id === editingId) p = store.products[i];
    }
    if (!p) return;
    if (!window.confirm('‘' + (p.name || '이 상품') + '’을(를) 삭제할까요?')) return;
    store.products = store.products.filter(function (x) { return x.id !== editingId; });
    saveStore();
    renderProductList();
    closeEditor();
    toast('삭제했어요');
  }

  function exportJson() {
    if (!store.products.length) {
      toast('내보낼 상품이 아직 없어요');
      return;
    }
    var d = new Date();
    var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    var data = {
      app: 'rg-helper',
      version: 1,
      exportedAt: d.toISOString(),
      products: store.products
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'rg-helper-products-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    toast('JSON 파일로 내보냈어요');
  }

  function initPrep() {
    loadStore();
    renderProductList();
    $('newBtn').addEventListener('click', function () { openEditor(null); });
    $('closeEditorBtn').addEventListener('click', closeEditor);
    $('cancelBtn').addEventListener('click', closeEditor);
    $('saveBtn').addEventListener('click', saveProduct);
    $('deleteBtn').addEventListener('click', deleteProduct);
    $('exportBtn').addEventListener('click', exportJson);
    $('pName').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); saveProduct(); }
    });
  }

  /* ---------------- 시작 ---------------- */

  initCalc();
  initPrep();
})();
