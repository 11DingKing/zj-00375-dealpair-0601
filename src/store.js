const { v4: uuid } = require("uuid");

const supplies = [];
const demands = [];
const orders = [];
const negotiations = [];
const deliveries = [];
const ratings = [];

function now() {
  return new Date().toISOString();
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
  merchantId,
  merchantName,
  buyerId,
  buyerName,
  category,
  origin,
  specification,
  negotiatedPrice,
  totalQty,
}) {
  const o = {
    id: uuid(),
    supplyId,
    demandId,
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
    createdAt: now(),
    updatedAt: now(),
  };
  orders.push(o);
  return o;
}

function createNegotiation({
  orderId,
  round,
  proposedBy,
  proposedPrice,
  quantity,
  note,
}) {
  const n = {
    id: uuid(),
    orderId,
    round,
    proposedBy,
    proposedPrice,
    quantity,
    note,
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

  const o1 = createOrder({
    supplyId: s1.id,
    demandId: d1.id,
    merchantId: "M001",
    merchantName: "洛川果业",
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    category: "红富士苹果",
    origin: "陕西洛川",
    specification: "80mm果径",
    negotiatedPrice: 4.35,
    totalQty: 5000,
  });
  o1.depositPaid = true;
  o1.depositAmount = 4350;
  o1.status = "partial_delivery";
  o1.remainingQty = 2000;
  s1.availableQty = 3000;
  s1.lockedQty = 2000;
  d1.status = "closed";

  createNegotiation({
    orderId: o1.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: 4.5,
    quantity: 5000,
    note: "洛川红富士，品质上乘",
  });
  createNegotiation({
    orderId: o1.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: 4.2,
    quantity: 5000,
    note: "量大望优惠",
  });
  createNegotiation({
    orderId: o1.id,
    round: 3,
    proposedBy: "merchant",
    proposedPrice: 4.35,
    quantity: 5000,
    note: "最低价，诚心合作",
  });
  createNegotiation({
    orderId: o1.id,
    round: 4,
    proposedBy: "buyer",
    proposedPrice: 4.35,
    quantity: 5000,
    note: "成交",
  });

  const dl1 = createDelivery({
    orderId: o1.id,
    batchQty: 3000,
    deliveryDate: "2026-07-01",
  });
  dl1.status = "received";
  createRating({
    orderId: o1.id,
    deliveryBatchId: dl1.id,
    score: 4,
    comment: "果径达标，口感好，个别果面有轻微碰伤",
  });

  const o2 = createOrder({
    supplyId: s2.id,
    demandId: d2.id,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B002",
    buyerName: "天天鲜超市",
    category: "红富士苹果",
    origin: "山东烟台",
    specification: "80mm果径",
    negotiatedPrice: 4.6,
    totalQty: 3000,
  });
  o2.depositPaid = true;
  o2.depositAmount = 2760;
  o2.status = "deposit_paid";
  o2.remainingQty = 3000;
  s2.availableQty = 2000;
  s2.lockedQty = 3000;
  d2.status = "closed";

  createNegotiation({
    orderId: o2.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: 4.8,
    quantity: 3000,
    note: "烟台红富士，脆甜多汁",
  });
  createNegotiation({
    orderId: o2.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: 4.5,
    quantity: 3000,
    note: "再让一点",
  });
  createNegotiation({
    orderId: o2.id,
    round: 3,
    proposedBy: "merchant",
    proposedPrice: 4.6,
    quantity: 3000,
    note: "诚意价",
  });
  createNegotiation({
    orderId: o2.id,
    round: 4,
    proposedBy: "buyer",
    proposedPrice: 4.6,
    quantity: 3000,
    note: "同意",
  });

  const o3 = createOrder({
    supplyId: s4.id,
    demandId: d3.id,
    merchantId: "M003",
    merchantName: "赣南果园",
    buyerId: "B001",
    buyerName: "鲜果多连锁",
    category: "脐橙",
    origin: "江西赣南",
    specification: "75mm果径",
    negotiatedPrice: 3.65,
    totalQty: 8000,
  });
  o3.status = "pending_confirm";
  s4.availableQty = 2000;
  s4.lockedQty = 8000;
  d3.status = "closed";

  createNegotiation({
    orderId: o3.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: 3.8,
    quantity: 8000,
    note: "赣南脐橙当季鲜果",
  });
  createNegotiation({
    orderId: o3.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: 3.5,
    quantity: 8000,
    note: "量大再低",
  });
  createNegotiation({
    orderId: o3.id,
    round: 3,
    proposedBy: "merchant",
    proposedPrice: 3.65,
    quantity: 8000,
    note: "底价了",
  });

  const o4 = createOrder({
    supplyId: s5.id,
    demandId: d4.id,
    merchantId: "M002",
    merchantName: "烟台鲜果行",
    buyerId: "B003",
    buyerName: "果味轩",
    category: "大樱桃",
    origin: "山东烟台",
    specification: "JJ级28mm+",
    negotiatedPrice: 33.0,
    totalQty: 1000,
  });
  o4.status = "pending_confirm";
  s5.availableQty = 500;
  s5.lockedQty = 1000;
  d4.status = "closed";

  createNegotiation({
    orderId: o4.id,
    round: 1,
    proposedBy: "buyer",
    proposedPrice: 32.0,
    quantity: 1000,
    note: "樱桃走量，望优惠",
  });
  createNegotiation({
    orderId: o4.id,
    round: 2,
    proposedBy: "merchant",
    proposedPrice: 34.0,
    quantity: 1000,
    note: "JJ级品质，最低34",
  });
  createNegotiation({
    orderId: o4.id,
    round: 3,
    proposedBy: "buyer",
    proposedPrice: 33.0,
    quantity: 1000,
    note: "33成交不？",
  });
}

module.exports = {
  supplies,
  demands,
  orders,
  negotiations,
  deliveries,
  ratings,
  createSupply,
  createDemand,
  createOrder,
  createNegotiation,
  createDelivery,
  createRating,
  seed,
  now,
};
