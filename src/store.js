const { v4: uuid } = require("uuid");

const supplies = [];
const demands = [];
const orders = [];
const negotiations = [];
const negotiationSessions = [];
const deliveries = [];
const ratings = [];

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
}

module.exports = {
  supplies,
  demands,
  orders,
  negotiations,
  negotiationSessions,
  deliveries,
  ratings,
  createSupply,
  createDemand,
  createOrder,
  createNegotiationSession,
  createNegotiation,
  createDelivery,
  createRating,
  lockSupplyForOrder,
  seed,
  now,
  addDays,
};
