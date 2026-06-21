const { v4: uuid } = require("uuid");

const supplies = [];
const demands = [];
const orders = [];
const negotiations = [];
const negotiationSessions = [];
const deliveries = [];
const ratings = [];
const qualityReviews = [];
const rectifications = [];

function now() {
  return new Date().toISOString();
}

function addDays(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function createSupply({
  merchantId,
  merchantName,
  category,
  origin,
  specification,
  price,
  availableQty,
}) {
  const s = {
    id: uuid(),
    merchantId,
    merchantName,
    category,
    origin,
    specification,
    price,
    availableQty,
    lockedQty: 0,
    status: "active",
    createdAt: now(),
  };
  supplies.push(s);
  return s;
}

function createDemand({
  buyerId,
  buyerName,
  category,
  quantity,
  targetPrice,
  deliveryDeadline,
  specification,
}) {
  const d = {
    id: uuid(),
    buyerId,
    buyerName,
    category,
    quantity,
    targetPrice,
    deliveryDeadline,
    specification,
    status: "active",
    createdAt: now(),
  };
  demands.push(d);
  return d;
}

function createOrder({
  supplyId,
  demandId,
  negotiationSessionId,
  merchantId,
  merchantName,
  buyerId,
  buyerName,
  category,
  origin,
  specification,
  negotiatedPrice,
  totalQty,
  initialSupplyPrice,
}) {
  const o = {
    id: uuid(),
    supplyId,
    demandId,
    negotiationSessionId: negotiationSessionId || null,
    merchantId,
    merchantName,
    buyerId,
    buyerName,
    category,
    origin,
    specification,
    negotiatedPrice,
    totalQty,
    remainingQty: totalQty,
    depositPaid: false,
    depositAmount: 0,
    status: "pending_confirm",
    initialSupplyPrice: initialSupplyPrice || negotiatedPrice,
    finalDiscount:
      initialSupplyPrice && initialSupplyPrice > 0
        ? Math.round((negotiatedPrice / initialSupplyPrice) * 10000) / 10000
        : 1,
    createdAt: now(),
    updatedAt: now(),
  };
  orders.push(o);
  return o;
}

function createNegotiationSession({
  supplyId,
  demandId,
  initiatedBy,
  buyerId,
  buyerName,
  merchantId,
  merchantName,
  category,
  specification,
  origin,
}) {
  const ns = {
    id: uuid(),
    supplyId,
    demandId: demandId || null,
    initiatedBy,
    buyerId,
    buyerName,
    merchantId,
    merchantName,
    category,
    specification,
    origin: origin || null,
    status: "in_progress",
    orderId: null,
    finalPrice: null,
    finalQty: null,
    createdAt: now(),
    closedAt: null,
  };
  negotiationSessions.push(ns);
  return ns;
}

function createNegotiation({
  sessionId,
  orderId,
  round,
  proposedBy,
  proposedPrice,
  quantity,
  validUntil,
  note,
  status,
  respondedAt,
  confirmedRound,
}) {
  const n = {
    id: uuid(),
    sessionId: sessionId || null,
    orderId: orderId || null,
    round,
    proposedBy,
    proposedPrice,
    quantity,
    validUntil: validUntil || addDays(now(), 3),
    note: note || "",
    status: status || "pending",
    respondedAt: respondedAt || null,
    confirmedRound: confirmedRound || false,
    createdAt: now(),
  };
  negotiations.push(n);
  return n;
}

function createDelivery({ orderId, batchQty, deliveryDate }) {
  const d = {
    id: uuid(),
    orderId,
    batchQty,
    deliveryDate,
    status: "pending",
    createdAt: now(),
  };
  deliveries.push(d);
  return d;
}

function createRating({ orderId, deliveryBatchId, score, comment }) {
  const r = {
    id: uuid(),
    orderId,
    deliveryBatchId,
    score,
    comment,
    createdAt: now(),
  };
  ratings.push(r);
  return r;
}

function createQualityReview({
  orderId,
  deliveryBatchId,
  buyerId,
  buyerName,
  merchantId,
  merchantName,
  category,
  origin,
  appearanceScore,
  sweetnessScore,
  lossRate,
  punctualityScore,
  overallScore,
  problemDescription,
}) {
  const qr = {
    id: uuid(),
    orderId,
    deliveryBatchId,
    buyerId,
    buyerName,
    merchantId,
    merchantName,
    category,
    origin,
    appearanceScore,
    sweetnessScore,
    lossRate: Number(lossRate),
    punctualityScore,
    overallScore:
      overallScore != null
        ? overallScore
        : calcOverallScore({
            appearanceScore,
            sweetnessScore,
            lossRate,
            punctualityScore,
          }),
    problemDescription: problemDescription || "",
    rectificationId: null,
    status: "pending_rectification",
    createdAt: now(),
  };
  qualityReviews.push(qr);
  return qr;
}

function calcOverallScore({
  appearanceScore,
  sweetnessScore,
  lossRate,
  punctualityScore,
}) {
  const appearance = appearanceScore != null ? Number(appearanceScore) : 3;
  const sweetness = sweetnessScore != null ? Number(sweetnessScore) : 3;
  const punctuality = punctualityScore != null ? Number(punctualityScore) : 3;
  const loss = lossRate != null ? Number(lossRate) : 0;
  const lossScore =
    loss <= 0.02
      ? 5
      : loss <= 0.05
        ? 4
        : loss <= 0.08
          ? 3
          : loss <= 0.12
            ? 2
            : 1;
  const weighted =
    appearance * 0.25 +
    sweetness * 0.25 +
    punctuality * 0.25 +
    lossScore * 0.25;
  return Math.round(weighted * 100) / 100;
}

function createRectification({
  qualityReviewId,
  merchantId,
  measures,
  expectedCompletion,
  responsiblePerson,
}) {
  const r = {
    id: uuid(),
    qualityReviewId,
    merchantId,
    measures: measures || "",
    expectedCompletion: expectedCompletion || null,
    responsiblePerson: responsiblePerson || "",
    status: "submitted",
    createdAt: now(),
    updatedAt: now(),
  };
  rectifications.push(r);
  const qr = qualityReviews.find((q) => q.id === qualityReviewId);
  if (qr) {
    qr.rectificationId = r.id;
    qr.status = "rectified";
  }
  return r;
}

function getMerchantQualityStats(merchantId, recentN) {
  const merchantReviews = qualityReviews
    .filter((q) => q.merchantId === merchantId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const target = recentN ? merchantReviews.slice(0, recentN) : merchantReviews;
  if (target.length === 0) return null;
  const avg = (arr) => {
    const valid = arr.filter((v) => v != null && !isNaN(v));
    if (valid.length === 0) return 0;
    return (
      Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100
    );
  };
  const avgLossRate = (arr) => {
    const valid = arr.filter((v) => v != null && !isNaN(v));
    if (valid.length === 0) return 0;
    return (
      Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10000) /
      10000
    );
  };
  const consecutiveHighLoss = (() => {
    let count = 0;
    for (const r of merchantReviews) {
      if (r.lossRate > 0.08) count += 1;
      else break;
    }
    return count;
  })();
  return {
    reviewCount: merchantReviews.length,
    recentCount: target.length,
    avgAppearanceScore: avg(target.map((r) => r.appearanceScore)),
    avgSweetnessScore: avg(target.map((r) => r.sweetnessScore)),
    avgLossRate: avgLossRate(target.map((r) => r.lossRate)),
    avgPunctualityScore: avg(target.map((r) => r.punctualityScore)),
    avgOverallScore: avg(target.map((r) => r.overallScore)),
    consecutiveHighLossCount: consecutiveHighLoss,
    highLossRisk: consecutiveHighLoss >= 3,
    recentLossRates: merchantReviews.slice(0, 5).map((r) => ({
      reviewId: r.id,
      lossRate: r.lossRate,
      date: r.createdAt.slice(0, 10),
    })),
  };
}

function getOriginQualityStats(origin, recentN) {
  const originReviews = qualityReviews
    .filter((q) => q.origin === origin)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const target = recentN ? originReviews.slice(0, recentN) : originReviews;
  if (target.length === 0) return null;
  const avg = (arr) => {
    const valid = arr.filter((v) => v != null && !isNaN(v));
    if (valid.length === 0) return 0;
    return (
      Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100
    );
  };
  const avgLossRate = (arr) => {
    const valid = arr.filter((v) => v != null && !isNaN(v));
    if (valid.length === 0) return 0;
    return (
      Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10000) /
      10000
    );
  };
  return {
    reviewCount: originReviews.length,
    recentCount: target.length,
    avgAppearanceScore: avg(target.map((r) => r.appearanceScore)),
    avgSweetnessScore: avg(target.map((r) => r.sweetnessScore)),
    avgLossRate: avgLossRate(target.map((r) => r.lossRate)),
    avgPunctualityScore: avg(target.map((r) => r.punctualityScore)),
    avgOverallScore: avg(target.map((r) => r.overallScore)),
  };
}

function calcPopularityScore({
  deliveredAmount,
  avgOverallScore,
  avgDiscount,
}) {
  const amount = deliveredAmount || 0;
  const score = avgOverallScore != null ? Number(avgOverallScore) : 3;
  const discount =
    avgDiscount != null && avgDiscount > 0 ? Number(avgDiscount) : 1;
  const normalizedAmount = amount > 0 ? Math.min(1, amount / 500000) * 50 : 0;
  const normalizedScore = ((score - 1) / 4) * 30;
  const normalizedDiscount = (1 - Math.min(1, Math.max(0.8, discount))) * 20;
  return (
    Math.round(
      (normalizedAmount + normalizedScore + normalizedDiscount) * 100,
    ) / 100
  );
}

function lockSupplyForOrder(supplyId, qty) {
  const supply = supplies.find((s) => s.id === supplyId);
  if (!supply) return { success: false, error: "货源不存在" };
  if (qty > supply.availableQty) {
    return {
      success: false,
      error: `可供量不足: 货源可供 ${supply.availableQty}，请求 ${qty}`,
      availableQty: supply.availableQty,
    };
  }
  const actualQty = Math.min(qty, supply.availableQty);
  supply.availableQty -= actualQty;
  supply.lockedQty += actualQty;
  if (supply.availableQty === 0) supply.status = "closed";
  return { success: true, supply, actualQty };
}

function seed() {
  const s1 = createSupply({
    merchantId: "M001",
    merchantName: "洛川果业",
    category: "红富士苹果",
    origin: "陕西洛川",
    specification: "80mm果径",
    price: 4.5,
    availableQty: 8000,
  });
  const s2 = createSupply({
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "红富士苹果",
    origin: "山东烟台",
    specification: "80mm果径",
    price: 4.8,
    availableQty: 5000,
  });
  const s3 = createSupply({
    merchantId: "M001",
    merchantName: "洛川果业",
    category: "冰糖心苹果",
    origin: "新疆阿克苏",
    specification: "85mm果径",
    price: 6.0,
    availableQty: 3000,
  });
  const s4 = createSupply({
    merchantId: "M003",
    merchantName: "赣南果园",
    category: "脐橙",
    origin: "江西赣南",
    specification: "75mm果径",
    price: 3.8,
    availableQty: 10000,
  });
  const s5 = createSupply({
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "大樱桃",
    origin: "山东烟台",
    specification: "JJ级28mm+",
    price: 35.0,
    availableQty: 1500,
  });

  const d1 = createDemand({
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    category: "红富士苹果",
    quantity: 5000,
    targetPrice: 4.2,
    deliveryDeadline: "2026-07-15",
    specification: "80mm果径",
  });
  const d2 = createDemand({
    buyerId: "B002",
    buyerName: "天天鲜超市",
    category: "红富士苹果",
    quantity: 3000,
    targetPrice: 4.6,
    deliveryDeadline: "2026-07-20",
    specification: "80mm果径",
  });
  const d3 = createDemand({
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    category: "脐橙",
    quantity: 8000,
    targetPrice: 3.5,
    deliveryDeadline: "2026-08-01",
    specification: "75mm果径",
  });
  const d4 = createDemand({
    buyerId: "B003",
    buyerName: "果味轩",
    category: "大樱桃",
    quantity: 1000,
    targetPrice: 32.0,
    deliveryDeadline: "2026-07-10",
    specification: "JJ级28mm+",
  });

  const ns1 = createNegotiationSession({
    supplyId: s1.id,
    demandId: d1.id,
    initiatedBy: "buyer",
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    merchantId: "M001",
    merchantName: "洛川果业",
    category: "红富士苹果",
    specification: "80mm果径",
    origin: "陕西洛川",
  });

  const lock1 = lockSupplyForOrder(s1.id, 5000);
  const o1 = createOrder({
    supplyId: s1.id,
    demandId: d1.id,
    negotiationSessionId: ns1.id,
    merchantId: "M001",
    merchantName: "洛川果业",
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    category: "红富士苹果",
    origin: "陕西洛川",
    specification: "80mm果径",
    negotiatedPrice: 4.35,
    totalQty: lock1.actualQty,
    initialSupplyPrice: s1.price,
  });
  o1.depositPaid = true;
  o1.depositAmount = 4350;
  o1.status = "partial_delivery";
  o1.remainingQty = 2000;
  s1.lockedQty = 2000;
  d1.status = "closed";
  ns1.status = "completed";
  ns1.orderId = o1.id;
  ns1.finalPrice = 4.35;
  ns1.finalQty = 5000;
  ns1.closedAt = now();

  createNegotiation({
    sessionId: ns1.id,
    orderId: o1.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: 4.5,
    quantity: 5000,
    note: "洛川红富士，品质上乘",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns1.id,
    orderId: o1.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: 4.2,
    quantity: 5000,
    note: "量大望优惠",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns1.id,
    orderId: o1.id,
    round: 3,
    proposedBy: "merchant",
    proposedPrice: 4.35,
    quantity: 5000,
    note: "最低价，诚心合作",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns1.id,
    orderId: o1.id,
    round: 4,
    proposedBy: "buyer",
    proposedPrice: 4.35,
    quantity: 5000,
    note: "成交",
    status: "accepted",
    respondedAt: now(),
    confirmedRound: true,
  });

  const dl1 = createDelivery({
    orderId: o1.id,
    batchQty: 3000,
    deliveryDate: "2026-07-01",
  });
  dl1.status = "received";
  s1.lockedQty -= 3000;
  createRating({
    orderId: o1.id,
    deliveryBatchId: dl1.id,
    score: 4,
    comment: "果径达标，口感好，个别果面有轻微碰伤",
  });

  const ns2 = createNegotiationSession({
    supplyId: s2.id,
    demandId: d2.id,
    initiatedBy: "merchant",
    buyerId: "B002",
    buyerName: "天天鲜超市",
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "红富士苹果",
    specification: "80mm果径",
    origin: "山东烟台",
  });

  const lock2 = lockSupplyForOrder(s2.id, 3000);
  const o2 = createOrder({
    supplyId: s2.id,
    demandId: d2.id,
    negotiationSessionId: ns2.id,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B002",
    buyerName: "天天鲜超市",
    category: "红富士苹果",
    origin: "山东烟台",
    specification: "80mm果径",
    negotiatedPrice: 4.6,
    totalQty: lock2.actualQty,
    initialSupplyPrice: s2.price,
  });
  o2.depositPaid = true;
  o2.depositAmount = 2760;
  o2.status = "deposit_paid";
  o2.remainingQty = 3000;
  d2.status = "closed";
  ns2.status = "completed";
  ns2.orderId = o2.id;
  ns2.finalPrice = 4.6;
  ns2.finalQty = 3000;
  ns2.closedAt = now();

  createNegotiation({
    sessionId: ns2.id,
    orderId: o2.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: 4.8,
    quantity: 3000,
    note: "烟台红富士，脆甜多汁",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns2.id,
    orderId: o2.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: 4.5,
    quantity: 3000,
    note: "再让一点",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns2.id,
    orderId: o2.id,
    round: 3,
    proposedBy: "merchant",
    proposedPrice: 4.6,
    quantity: 3000,
    note: "诚意价",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns2.id,
    orderId: o2.id,
    round: 4,
    proposedBy: "buyer",
    proposedPrice: 4.6,
    quantity: 3000,
    note: "同意",
    status: "accepted",
    respondedAt: now(),
    confirmedRound: true,
  });

  const ns3 = createNegotiationSession({
    supplyId: s4.id,
    demandId: d3.id,
    initiatedBy: "buyer",
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    merchantId: "M003",
    merchantName: "赣南果园",
    category: "脐橙",
    specification: "75mm果径",
    origin: "江西赣南",
  });

  const lock3 = lockSupplyForOrder(s4.id, 8000);
  const o3 = createOrder({
    supplyId: s4.id,
    demandId: d3.id,
    negotiationSessionId: ns3.id,
    merchantId: "M003",
    merchantName: "赣南果园",
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    category: "脐橙",
    origin: "江西赣南",
    specification: "75mm果径",
    negotiatedPrice: 3.65,
    totalQty: lock3.actualQty,
    initialSupplyPrice: s4.price,
  });
  o3.status = "pending_confirm";
  d3.status = "closed";
  ns3.status = "in_progress";
  ns3.orderId = o3.id;
  ns3.finalPrice = 3.65;
  ns3.finalQty = 8000;

  createNegotiation({
    sessionId: ns3.id,
    orderId: o3.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: 3.8,
    quantity: 8000,
    note: "赣南脐橙当季鲜果",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns3.id,
    orderId: o3.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: 3.5,
    quantity: 8000,
    note: "量大再低",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns3.id,
    orderId: o3.id,
    round: 3,
    proposedBy: "merchant",
    proposedPrice: 3.65,
    quantity: 8000,
    note: "底价了",
    status: "pending",
  });

  const ns4 = createNegotiationSession({
    supplyId: s5.id,
    demandId: d4.id,
    initiatedBy: "buyer",
    buyerId: "B003",
    buyerName: "果味轩",
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "大樱桃",
    specification: "JJ级28mm+",
    origin: "山东烟台",
  });

  const lock4 = lockSupplyForOrder(s5.id, 1000);
  const o4 = createOrder({
    supplyId: s5.id,
    demandId: d4.id,
    negotiationSessionId: ns4.id,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B003",
    buyerName: "果味轩",
    category: "大樱桃",
    origin: "山东烟台",
    specification: "JJ级28mm+",
    negotiatedPrice: 33.0,
    totalQty: lock4.actualQty,
    initialSupplyPrice: s5.price,
  });
  o4.status = "pending_confirm";
  d4.status = "closed";
  ns4.status = "in_progress";
  ns4.orderId = o4.id;
  ns4.finalPrice = 33.0;
  ns4.finalQty = 1000;

  createNegotiation({
    sessionId: ns4.id,
    orderId: o4.id,
    round: 1,
    proposedBy: "buyer",
    proposedPrice: 32.0,
    quantity: 1000,
    note: "樱桃走量，望优惠",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns4.id,
    orderId: o4.id,
    round: 2,
    proposedBy: "merchant",
    proposedPrice: 34.0,
    quantity: 1000,
    note: "JJ级品质，最低34",
    status: "countered",
    respondedAt: now(),
  });
  createNegotiation({
    sessionId: ns4.id,
    orderId: o4.id,
    round: 3,
    proposedBy: "buyer",
    proposedPrice: 33.0,
    quantity: 1000,
    note: "33成交不？",
    status: "pending",
  });

  const dl2 = createDelivery({
    orderId: o2.id,
    batchQty: 3000,
    deliveryDate: "2026-07-05",
  });
  dl2.status = "received";
  s2.lockedQty = 0;
  o2.status = "completed";
  o2.remainingQty = 0;

  const qr1 = createQualityReview({
    orderId: o1.id,
    deliveryBatchId: dl1.id,
    buyerId: o1.buyerId,
    buyerName: o1.buyerName,
    merchantId: o1.merchantId,
    merchantName: o1.merchantName,
    category: o1.category,
    origin: o1.origin,
    appearanceScore: 4,
    sweetnessScore: 5,
    lossRate: 0.03,
    punctualityScore: 5,
    problemDescription: "个别果面有轻微碰伤，整体达标",
  });
  createRectification({
    qualityReviewId: qr1.id,
    merchantId: "M001",
    measures: "已加强二次分拣环节，在包装箱内增加缓冲珍珠棉层，减少运输碰撞",
    expectedCompletion: "2026-07-10",
    responsiblePerson: "张经理",
  });

  const qr2 = createQualityReview({
    orderId: o2.id,
    deliveryBatchId: dl2.id,
    buyerId: o2.buyerId,
    buyerName: o2.buyerName,
    merchantId: o2.merchantId,
    merchantName: o2.merchantName,
    category: o2.category,
    origin: o2.origin,
    appearanceScore: 3,
    sweetnessScore: 4,
    lossRate: 0.095,
    punctualityScore: 3,
    problemDescription: "运输途中部分苹果被压坏，到货较约定晚1天，损耗率偏高",
  });

  const o5 = createOrder({
    supplyId: s2.id,
    demandId: null,
    negotiationSessionId: null,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B004",
    buyerName: "惠民生鲜",
    category: "红富士苹果",
    origin: "山东烟台",
    specification: "80mm果径",
    negotiatedPrice: 4.55,
    totalQty: 2000,
    initialSupplyPrice: s2.price,
  });
  const dl_fake1 = createDelivery({
    orderId: o5.id,
    batchQty: 2000,
    deliveryDate: "2026-06-10",
  });
  dl_fake1.status = "received";
  o5.status = "completed";
  o5.remainingQty = 0;
  createQualityReview({
    orderId: o5.id,
    deliveryBatchId: dl_fake1.id,
    buyerId: "B004",
    buyerName: "惠民生鲜",
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "红富士苹果",
    origin: "山东烟台",
    appearanceScore: 3,
    sweetnessScore: 3,
    lossRate: 0.11,
    punctualityScore: 2,
    problemDescription: "包装破损较多，损耗严重，到货延迟",
  });

  const o6 = createOrder({
    supplyId: s2.id,
    demandId: null,
    negotiationSessionId: null,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B005",
    buyerName: "果香源",
    category: "红富士苹果",
    origin: "山东烟台",
    specification: "80mm果径",
    negotiatedPrice: 4.5,
    totalQty: 1500,
    initialSupplyPrice: s2.price,
  });
  const dl_fake2 = createDelivery({
    orderId: o6.id,
    batchQty: 1500,
    deliveryDate: "2026-06-15",
  });
  dl_fake2.status = "received";
  o6.status = "completed";
  o6.remainingQty = 0;
  createQualityReview({
    orderId: o6.id,
    deliveryBatchId: dl_fake2.id,
    buyerId: "B005",
    buyerName: "果香源",
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "红富士苹果",
    origin: "山东烟台",
    appearanceScore: 2,
    sweetnessScore: 3,
    lossRate: 0.105,
    punctualityScore: 3,
    problemDescription: "与上一批类似，损耗仍偏高，需整改",
  });

  const o7 = createOrder({
    supplyId: s2.id,
    demandId: null,
    negotiationSessionId: null,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B006",
    buyerName: "邻里优选",
    category: "红富士苹果",
    origin: "山东烟台",
    specification: "80mm果径",
    negotiatedPrice: 4.52,
    totalQty: 1800,
    initialSupplyPrice: s2.price,
  });
  const dl_fake3 = createDelivery({
    orderId: o7.id,
    batchQty: 1800,
    deliveryDate: "2026-06-18",
  });
  dl_fake3.status = "received";
  o7.status = "completed";
  o7.remainingQty = 0;
  const qr_high = createQualityReview({
    orderId: o7.id,
    deliveryBatchId: dl_fake3.id,
    buyerId: "B006",
    buyerName: "邻里优选",
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    category: "红富士苹果",
    origin: "山东烟台",
    appearanceScore: 3,
    sweetnessScore: 3,
    lossRate: 0.092,
    punctualityScore: 3,
    problemDescription: "连续3批损耗率偏高，采购商意见很大",
  });
  createRectification({
    qualityReviewId: qr_high.id,
    merchantId: "M002",
    measures:
      "已更换运输冷链合作方，并在产地仓库增加预冷分级线，预计下批次改善",
    expectedCompletion: "2026-07-01",
    responsiblePerson: "李主管",
  });
}

module.exports = {
  supplies,
  demands,
  orders,
  negotiations,
  negotiationSessions,
  deliveries,
  ratings,
  qualityReviews,
  rectifications,
  createSupply,
  createDemand,
  createOrder,
  createNegotiationSession,
  createNegotiation,
  createDelivery,
  createRating,
  createQualityReview,
  createRectification,
  getMerchantQualityStats,
  getOriginQualityStats,
  calcPopularityScore,
  calcOverallScore,
  lockSupplyForOrder,
  seed,
  now,
  addDays,
};
