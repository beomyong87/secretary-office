/* 로켓그로스 마진 계산 핵심 로직 (UI와 분리, 브라우저/Node 공용) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RGCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 쿠팡 공개 요금표의 사이즈별 최저가(입출고비 + 배송비, 2027-01-31까지 프로모션 기준).
  // VAT 별도 표기이며, 실제 청구액은 상품 치수·무게에 따라 더 높을 수 있습니다.
  var SHIP_SIZES = [
    { id: 'tiny',   label: '극소형', desc: '세 변 합 80cm · 2kg 이하',  fee: 1950 },
    { id: 'small',  label: '소형',   desc: '세 변 합 100cm · 5kg 이하', fee: 2200 },
    { id: 'medium', label: '중형',   desc: '세 변 합 120cm · 10kg 이하', fee: 3350 },
    { id: 'large1', label: '대형1',  desc: '세 변 합 140cm · 15kg 이하', fee: 3575 },
    { id: 'large2', label: '대형2',  desc: '세 변 합 160cm · 20kg 이하', fee: 5475 },
    { id: 'xlarge', label: '특대형', desc: '세 변 합 250cm · 30kg 이하', fee: 6975 }
  ];

  var SIMPLE_VAT_RATE = 0.15; // 간이과세 소매업 부가율 가정값

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  // 입력 요율(예: 10.8%)에 수수료 부가세 10%를 곱해 실효 요율(11.88%)을 냅니다.
  function effectiveFeeRate(ratePct, vatIncluded) {
    return (clamp(num(ratePct), 0, 100) / 100) * (vatIncluded ? 1.1 : 1);
  }

  function fmtRate(rate) {
    return (rate * 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + '%';
  }

  /**
   * input: { price, cost, feeRatePct, feeVatIncluded, shipFee, adCost, taxMode }
   * taxMode: 'general' | 'simple' | 'none'
   */
  function compute(input) {
    input = input || {};
    var price = Math.max(0, num(input.price));
    var cost = Math.max(0, num(input.cost));
    var ship = Math.max(0, num(input.shipFee));
    var ad = Math.max(0, num(input.adCost));
    var rate = effectiveFeeRate(input.feeRatePct, input.feeVatIncluded);
    var mode = input.taxMode || 'general';

    var supply = price / 1.1;
    var fee = price * rate;
    var settlement = price - fee - ship - ad;
    var net;
    var vatSales = supply * 0.1;
    var vatCredit = 0;
    var vatSimple = 0;

    if (mode === 'general') {
      vatCredit = (fee + cost + ship + ad) / 11;
      net = (price - fee - cost - ship - ad) / 1.1;
    } else if (mode === 'simple') {
      vatSimple = supply * SIMPLE_VAT_RATE * 0.1;
      net = price - fee - cost - ship - ad - vatSimple;
    } else {
      net = price - fee - cost - ship - ad;
    }

    var rows = [
      { label: '판매가 (VAT 포함)', value: price, kind: 'in' },
      { label: '공급가액 (÷1.1)', value: supply, kind: 'sub' },
      { label: '카테고리 수수료 (' + fmtRate(rate) + ')', value: -fee, kind: 'out' },
      { label: '입출고·배송비', value: -ship, kind: 'out' },
      { label: '광고비·기타', value: -ad, kind: 'out' },
      { label: '상품 원가', value: -cost, kind: 'out' }
    ];
    if (mode === 'general') {
      rows.push({ label: '부가세 납부 (매출세액)', value: -vatSales, kind: 'out' });
      rows.push({ label: '매입세액 공제', value: vatCredit, kind: 'in' });
    } else if (mode === 'simple') {
      rows.push({ label: '간이과세 부가세 (소매 부가율 15%)', value: -vatSimple, kind: 'out' });
    }
    rows.push({ label: '순이익', value: net, kind: 'total' });

    return {
      price: price,
      cost: cost,
      shipFee: ship,
      adCost: ad,
      feeRate: rate,
      fee: fee,
      supply: supply,
      settlement: settlement,
      net: net,
      marginPct: price > 0 ? (net / price) * 100 : null,
      roiPct: cost + ad > 0 ? (net / (cost + ad)) * 100 : null,
      rows: rows,
      taxMode: mode
    };
  }

  // 손익분기 판가: 순이익이 0이 되는 최소 판매가 (원 단위, 올림 전 값)
  function breakeven(input) {
    input = input || {};
    var rate = effectiveFeeRate(input.feeRatePct, input.feeVatIncluded);
    if (rate >= 1) return null;

    function netAt(p) {
      var copy = {};
      for (var k in input) if (Object.prototype.hasOwnProperty.call(input, k)) copy[k] = input[k];
      copy.price = p;
      return compute(copy).net;
    }

    if (netAt(0) >= 0) return 0;

    var lo = 0;
    var hi = 1000000;
    var guard = 0;
    while (netAt(hi) < 0) {
      hi *= 2;
      if (++guard > 40) return null; // 사실상 도달 불가
    }
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      if (netAt(mid) < 0) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  // 판매가를 100원 단위로 올림 (손익분기 최소 판가 표시용)
  function roundUp100(v) {
    return Math.ceil(v / 100) * 100;
  }

  return {
    SHIP_SIZES: SHIP_SIZES,
    SIMPLE_VAT_RATE: SIMPLE_VAT_RATE,
    effectiveFeeRate: effectiveFeeRate,
    compute: compute,
    breakeven: breakeven,
    roundUp100: roundUp100
  };
});
