const express = require("express");
const router = express.Router();
const store = require("../store");

router.get("/overview", (req, res) => {
  const activeOrders = store.orders.filter((o) => o.status !== "cancelled");

  const contractedAmount = activeOrders.reduce(
    (sum, o) => sum + o.totalQty * o.negotiatedPrice,
    0,
  );

  const deliveredAmount = activeOrders.reduce((sum, o) => {
    const deliveredQty = o.totalQty - o.remainingQty;
    return sum + deliveredQty * o.negotiatedPrice;
  }, 0);

  const pendingAmount = contractedAmount - deliveredAmount;

  const depositAmount = activeOrders.reduce(
    (sum, o) => sum + o.depositAmount,
    0,
  );

  const orderNegotiationCounts = store.negotiations.reduce((acc, n) => {
    acc[n.orderId] = (acc[n.orderId] || 0) + 1;
    return acc;
  }, {});

  const ordersWithNeg = Object.keys(orderNegotiationCounts);
  const avgNegotiationRounds =
    ordersWithNeg.length > 0
      ? ordersWithNeg.reduce(
          (sum, oid) => sum + orderNegotiationCounts[oid],
          0,
        ) / ordersWithNeg.length
      : 0;

  const allNegRounds = ordersWithNeg.map((oid) => ({
    orderId: oid,
    rounds: orderNegotiationCounts[oid],
  }));

  const originStats = {};
  store.orders.forEach((o) => {
    if (!originStats[o.origin]) {
      originStats[o.origin] = {
        origin: o.origin,
        category: o.category,
        orderCount: 0,
        totalQty: 0,
        contractedAmount: 0,
        deliveredAmount: 0,
        pendingAmount: 0,
      };
    }
    originStats[o.origin].orderCount += 1;
    const deliveredQty = o.totalQty - o.remainingQty;
    const orderContracted = o.totalQty * o.negotiatedPrice;
    const orderDelivered = deliveredQty * o.negotiatedPrice;
    originStats[o.origin].totalQty += deliveredQty;
    originStats[o.origin].contractedAmount +=
      Math.round(orderContracted * 100) / 100;
    originStats[o.origin].deliveredAmount +=
      Math.round(orderDelivered * 100) / 100;
    originStats[o.origin].pendingAmount +=
      Math.round((orderContracted - orderDelivered) * 100) / 100;
  });

  const originPopularity = Object.values(originStats).sort(
    (a, b) => b.deliveredAmount - a.deliveredAmount,
  );

  res.json({
    totalOrders: store.orders.length,
    ordersByStatus: {
      pending_confirm: store.orders.filter(
        (o) => o.status === "pending_confirm",
      ).length,
      deposit_paid: store.orders.filter((o) => o.status === "deposit_paid")
        .length,
      partial_delivery: store.orders.filter(
        (o) => o.status === "partial_delivery",
      ).length,
      completed: store.orders.filter((o) => o.status === "completed").length,
      cancelled: store.orders.filter((o) => o.status === "cancelled").length,
    },
    contractedAmount: Math.round(contractedAmount * 100) / 100,
    deliveredAmount: Math.round(deliveredAmount * 100) / 100,
    pendingAmount: Math.round(pendingAmount * 100) / 100,
    totalDepositAmount: Math.round(depositAmount * 100) / 100,
    avgNegotiationRounds: Math.round(avgNegotiationRounds * 100) / 100,
    negotiationDetails: allNegRounds,
    originPopularity,
  });
});

router.get("/amount", (req, res) => {
  const { status, category, origin } = req.query;
  let filtered = store.orders;
  if (status) filtered = filtered.filter((o) => o.status === status);
  if (category) filtered = filtered.filter((o) => o.category === category);
  if (origin) filtered = filtered.filter((o) => o.origin === origin);

  const contractedAmount = filtered.reduce(
    (sum, o) => sum + o.totalQty * o.negotiatedPrice,
    0,
  );

  const deliveredAmount = filtered.reduce((sum, o) => {
    const deliveredQty = o.totalQty - o.remainingQty;
    return sum + deliveredQty * o.negotiatedPrice;
  }, 0);

  const pendingAmount = contractedAmount - deliveredAmount;

  const orderAmount = filtered.map((o) => ({
    orderId: o.id,
    category: o.category,
    origin: o.origin,
    negotiatedPrice: o.negotiatedPrice,
    totalQty: o.totalQty,
    deliveredQty: o.totalQty - o.remainingQty,
    remainingQty: o.remainingQty,
    contractedAmount: Math.round(o.totalQty * o.negotiatedPrice * 100) / 100,
    deliveredAmount:
      Math.round((o.totalQty - o.remainingQty) * o.negotiatedPrice * 100) / 100,
    pendingAmount: Math.round(o.remainingQty * o.negotiatedPrice * 100) / 100,
    depositAmount: o.depositAmount,
    status: o.status,
  }));

  res.json({
    contractedAmount: Math.round(contractedAmount * 100) / 100,
    deliveredAmount: Math.round(deliveredAmount * 100) / 100,
    pendingAmount: Math.round(pendingAmount * 100) / 100,
    orderCount: filtered.length,
    orders: orderAmount,
  });
});

router.get("/negotiation-rounds", (req, res) => {
  const orderId = req.query.orderId;
  let negs = store.negotiations;
  if (orderId) negs = negs.filter((n) => n.orderId === orderId);

  const byOrder = {};
  negs.forEach((n) => {
    if (!byOrder[n.orderId]) byOrder[n.orderId] = [];
    byOrder[n.orderId].push(n);
  });

  const results = Object.entries(byOrder).map(([oid, rounds]) => ({
    orderId: oid,
    rounds: rounds.sort((a, b) => a.round - b.round),
    totalRounds: rounds.length,
  }));

  const totalRounds = negs.length;
  const avgRounds = results.length > 0 ? totalRounds / results.length : 0;

  res.json({
    avgNegotiationRounds: Math.round(avgRounds * 100) / 100,
    orders: results,
  });
});

router.get("/origin-popularity", (req, res) => {
  const originStats = {};
  store.orders.forEach((o) => {
    if (!originStats[o.origin]) {
      originStats[o.origin] = {
        origin: o.origin,
        categories: new Set(),
        orderCount: 0,
        totalOrderedQty: 0,
        totalDeliveredQty: 0,
        contractedAmount: 0,
        deliveredAmount: 0,
        pendingAmount: 0,
        avgNegotiatedPrice: { sum: 0, count: 0 },
      };
    }
    const stat = originStats[o.origin];
    stat.categories.add(o.category);
    stat.orderCount += 1;
    stat.totalOrderedQty += o.totalQty;
    const deliveredQty = o.totalQty - o.remainingQty;
    stat.totalDeliveredQty += deliveredQty;
    const orderContracted = o.totalQty * o.negotiatedPrice;
    const orderDelivered = deliveredQty * o.negotiatedPrice;
    stat.contractedAmount += Math.round(orderContracted * 100) / 100;
    stat.deliveredAmount += Math.round(orderDelivered * 100) / 100;
    stat.pendingAmount +=
      Math.round((orderContracted - orderDelivered) * 100) / 100;
    stat.avgNegotiatedPrice.sum += o.negotiatedPrice;
    stat.avgNegotiatedPrice.count += 1;
  });

  const results = Object.values(originStats).map((s) => ({
    origin: s.origin,
    categories: Array.from(s.categories),
    orderCount: s.orderCount,
    totalOrderedQty: s.totalOrderedQty,
    totalDeliveredQty: s.totalDeliveredQty,
    contractedAmount: Math.round(s.contractedAmount * 100) / 100,
    deliveredAmount: Math.round(s.deliveredAmount * 100) / 100,
    pendingAmount: Math.round(s.pendingAmount * 100) / 100,
    avgNegotiatedPrice:
      Math.round(
        (s.avgNegotiatedPrice.sum / s.avgNegotiatedPrice.count) * 100,
      ) / 100,
  }));

  results.sort((a, b) => b.deliveredAmount - a.deliveredAmount);

  const supplyByOrigin = {};
  store.supplies.forEach((s) => {
    if (!supplyByOrigin[s.origin])
      supplyByOrigin[s.origin] = { totalQty: 0, activeQty: 0, lockedQty: 0 };
    supplyByOrigin[s.origin].totalQty += s.availableQty + s.lockedQty;
    supplyByOrigin[s.origin].lockedQty += s.lockedQty;
    if (s.status === "active")
      supplyByOrigin[s.origin].activeQty += s.availableQty;
  });

  res.json({ originStats: results, supplyByOrigin });
});

module.exports = router;
