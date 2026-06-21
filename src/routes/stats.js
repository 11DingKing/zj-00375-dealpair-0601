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

  const sessionRoundsMap = {};
  store.negotiations.forEach((n) => {
    if (n.sessionId) {
      if (!sessionRoundsMap[n.sessionId]) sessionRoundsMap[n.sessionId] = 0;
      sessionRoundsMap[n.sessionId]++;
    }
  });

  const ordersWithNeg = activeOrders.filter(
    (o) => o.negotiationSessionId && sessionRoundsMap[o.negotiationSessionId],
  );
  const totalNegotiationRounds = ordersWithNeg.reduce(
    (sum, o) => sum + (sessionRoundsMap[o.negotiationSessionId] || 0),
    0,
  );
  const avgNegotiationRounds =
    ordersWithNeg.length > 0
      ? totalNegotiationRounds / ordersWithNeg.length
      : 0;

  const completedOrdersWithDiscount = activeOrders.filter(
    (o) => o.initialSupplyPrice && o.initialSupplyPrice > 0,
  );
  const totalDiscountRatio = completedOrdersWithDiscount.reduce(
    (sum, o) => sum + (o.finalDiscount || 1),
    0,
  );
  const avgFinalDiscount =
    completedOrdersWithDiscount.length > 0
      ? totalDiscountRatio / completedOrdersWithDiscount.length
      : 1;
  const avgFinalDiscountPct = (1 - avgFinalDiscount) * 100;

  const totalSavingAmount = completedOrdersWithDiscount.reduce((sum, o) => {
    const original = o.totalQty * (o.initialSupplyPrice || o.negotiatedPrice);
    const actual = o.totalQty * o.negotiatedPrice;
    return sum + (original - actual);
  }, 0);

  const orderNegotiationDetails = activeOrders
    .filter((o) => o.negotiationSessionId)
    .map((o) => ({
      orderId: o.id,
      sessionId: o.negotiationSessionId,
      category: o.category,
      rounds: sessionRoundsMap[o.negotiationSessionId] || 0,
      initialSupplyPrice: o.initialSupplyPrice,
      finalPrice: o.negotiatedPrice,
      finalDiscount: o.finalDiscount,
      finalDiscountPct: o.finalDiscount
        ? Math.round((1 - o.finalDiscount) * 10000) / 100
        : 0,
      savingAmount:
        o.initialSupplyPrice && o.initialSupplyPrice > 0
          ? Math.round(
              o.totalQty * (o.initialSupplyPrice - o.negotiatedPrice) * 100,
            ) / 100
          : 0,
      status: o.status,
    }));

  const sessionStatusStats = {};
  store.negotiationSessions.forEach((ns) => {
    if (!sessionStatusStats[ns.status]) sessionStatusStats[ns.status] = 0;
    sessionStatusStats[ns.status]++;
  });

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
        avgNegotiationRounds: { sum: 0, count: 0 },
        avgFinalDiscount: { sum: 0, count: 0 },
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
    if (o.negotiationSessionId && sessionRoundsMap[o.negotiationSessionId]) {
      originStats[o.origin].avgNegotiationRounds.sum +=
        sessionRoundsMap[o.negotiationSessionId];
      originStats[o.origin].avgNegotiationRounds.count += 1;
    }
    if (o.finalDiscount != null) {
      originStats[o.origin].avgFinalDiscount.sum += o.finalDiscount;
      originStats[o.origin].avgFinalDiscount.count += 1;
    }
  });

  const originPopularity = Object.values(originStats)
    .map((s) => ({
      ...s,
      avgNegotiationRounds:
        s.avgNegotiationRounds.count > 0
          ? Math.round(
              (s.avgNegotiationRounds.sum / s.avgNegotiationRounds.count) * 100,
            ) / 100
          : 0,
      avgFinalDiscount:
        s.avgFinalDiscount.count > 0
          ? Math.round(
              (s.avgFinalDiscount.sum / s.avgFinalDiscount.count) * 10000,
            ) / 10000
          : 1,
      avgFinalDiscountPct:
        s.avgFinalDiscount.count > 0
          ? Math.round(
              (1 - s.avgFinalDiscount.sum / s.avgFinalDiscount.count) * 10000,
            ) / 100
          : 0,
    }))
    .sort((a, b) => b.deliveredAmount - a.deliveredAmount);

  res.json({
    totalOrders: store.orders.length,
    totalNegotiationSessions: store.negotiationSessions.length,
    negotiationSessionStatus: sessionStatusStats,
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
    negotiationStats: {
      avgNegotiationRounds: Math.round(avgNegotiationRounds * 100) / 100,
      totalNegotiatedOrders: ordersWithNeg.length,
      totalNegotiationRounds,
    },
    discountStats: {
      avgFinalDiscount: Math.round(avgFinalDiscount * 10000) / 10000,
      avgFinalDiscountPct: Math.round(avgFinalDiscountPct * 100) / 100,
      ordersWithDiscount: completedOrdersWithDiscount.length,
      totalSavingAmount: Math.round(totalSavingAmount * 100) / 100,
    },
    orderNegotiationDetails,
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

  const orderAmount = filtered.map((o) => {
    const rounds = o.negotiationSessionId
      ? store.negotiations.filter((n) => n.sessionId === o.negotiationSessionId)
          .length
      : 0;
    return {
      orderId: o.id,
      negotiationSessionId: o.negotiationSessionId,
      category: o.category,
      origin: o.origin,
      initialSupplyPrice: o.initialSupplyPrice,
      negotiatedPrice: o.negotiatedPrice,
      finalDiscount: o.finalDiscount,
      finalDiscountPct: o.finalDiscount
        ? Math.round((1 - o.finalDiscount) * 10000) / 100
        : 0,
      negotiationRounds: rounds,
      totalQty: o.totalQty,
      deliveredQty: o.totalQty - o.remainingQty,
      remainingQty: o.remainingQty,
      contractedAmount: Math.round(o.totalQty * o.negotiatedPrice * 100) / 100,
      deliveredAmount:
        Math.round((o.totalQty - o.remainingQty) * o.negotiatedPrice * 100) /
        100,
      pendingAmount: Math.round(o.remainingQty * o.negotiatedPrice * 100) / 100,
      depositAmount: o.depositAmount,
      status: o.status,
    };
  });

  res.json({
    contractedAmount: Math.round(contractedAmount * 100) / 100,
    deliveredAmount: Math.round(deliveredAmount * 100) / 100,
    pendingAmount: Math.round(pendingAmount * 100) / 100,
    orderCount: filtered.length,
    orders: orderAmount,
  });
});

router.get("/negotiation-rounds", (req, res) => {
  const { sessionId, orderId, category, status } = req.query;

  let targetSessions = store.negotiationSessions;
  if (category)
    targetSessions = targetSessions.filter((ns) => ns.category === category);
  if (status)
    targetSessions = targetSessions.filter((ns) => ns.status === status);
  if (sessionId)
    targetSessions = targetSessions.filter((ns) => ns.id === sessionId);
  if (orderId)
    targetSessions = targetSessions.filter((ns) => ns.orderId === orderId);

  const results = targetSessions
    .map((ns) => {
      const rounds = store.negotiations
        .filter((n) => n.sessionId === ns.id)
        .sort((a, b) => a.round - b.round);
      const order = ns.orderId
        ? store.orders.find((o) => o.id === ns.orderId)
        : null;
      const supply = store.supplies.find((s) => s.id === ns.supplyId);
      return {
        sessionId: ns.id,
        orderId: ns.orderId,
        supplyId: ns.supplyId,
        demandId: ns.demandId,
        category: ns.category,
        initiatedBy: ns.initiatedBy,
        status: ns.status,
        initialSupplyPrice: supply ? supply.price : null,
        finalPrice: ns.finalPrice,
        finalQty: ns.finalQty,
        finalDiscount:
          supply && supply.price > 0 && ns.finalPrice
            ? Math.round((ns.finalPrice / supply.price) * 10000) / 10000
            : null,
        finalDiscountPct:
          supply && supply.price > 0 && ns.finalPrice
            ? Math.round((1 - ns.finalPrice / supply.price) * 10000) / 100
            : null,
        orderStatus: order ? order.status : null,
        rounds,
        totalRounds: rounds.length,
        timeline: rounds.map((r) => ({
          round: r.round,
          actor: r.proposedBy,
          action:
            r.status === "accepted"
              ? r.confirmedRound
                ? "确认成交"
                : "接受报价"
              : r.status === "rejected"
                ? "拒绝报价"
                : r.status === "countered"
                  ? "给出新报价"
                  : "提出报价（待回应）",
          price: r.proposedPrice,
          quantity: r.quantity,
          validUntil: r.validUntil,
          note: r.note,
          timestamp: r.createdAt,
          confirmed: r.confirmedRound,
        })),
        createdAt: ns.createdAt,
        closedAt: ns.closedAt,
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const totalRounds = results.reduce((sum, r) => sum + r.totalRounds, 0);
  const avgRounds = results.length > 0 ? totalRounds / results.length : 0;

  const completedSessions = results.filter(
    (r) => r.status === "completed" && r.finalDiscount != null,
  );
  const avgFinalDiscount =
    completedSessions.length > 0
      ? completedSessions.reduce((sum, r) => sum + r.finalDiscount, 0) /
        completedSessions.length
      : 1;

  const roundsDistribution = {};
  results.forEach((r) => {
    const bucket =
      r.totalRounds <= 2
        ? "1-2轮"
        : r.totalRounds <= 4
          ? "3-4轮"
          : r.totalRounds <= 6
            ? "5-6轮"
            : "7轮以上";
    if (!roundsDistribution[bucket]) roundsDistribution[bucket] = 0;
    roundsDistribution[bucket]++;
  });

  res.json({
    avgNegotiationRounds: Math.round(avgRounds * 100) / 100,
    totalSessions: results.length,
    totalRounds,
    avgFinalDiscount: Math.round(avgFinalDiscount * 10000) / 10000,
    avgFinalDiscountPct: Math.round((1 - avgFinalDiscount) * 10000) / 100,
    roundsDistribution,
    sessions: results,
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
        avgNegotiationRounds: { sum: 0, count: 0 },
        avgFinalDiscount: { sum: 0, count: 0 },
        totalSavingAmount: 0,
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
    if (o.negotiationSessionId) {
      const rounds = store.negotiations.filter(
        (n) => n.sessionId === o.negotiationSessionId,
      ).length;
      if (rounds > 0) {
        stat.avgNegotiationRounds.sum += rounds;
        stat.avgNegotiationRounds.count += 1;
      }
    }
    if (o.finalDiscount != null) {
      stat.avgFinalDiscount.sum += o.finalDiscount;
      stat.avgFinalDiscount.count += 1;
      if (o.initialSupplyPrice && o.initialSupplyPrice > 0) {
        stat.totalSavingAmount +=
          Math.round(
            o.totalQty * (o.initialSupplyPrice - o.negotiatedPrice) * 100,
          ) / 100;
      }
    }
  });

  const results = Object.values(originStats).map((s) => {
    const originQuality = store.getOriginQualityStats(s.origin, 5);
    const avgOverallScore = originQuality
      ? originQuality.avgOverallScore
      : null;
    const avgFinalDiscountFinal =
      s.avgFinalDiscount.count > 0
        ? Math.round(
            (s.avgFinalDiscount.sum / s.avgFinalDiscount.count) * 10000,
          ) / 10000
        : 1;
    const popularityScore = store.calcPopularityScore({
      deliveredAmount: s.deliveredAmount,
      avgOverallScore,
      avgDiscount: avgFinalDiscountFinal,
    });
    return {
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
      avgNegotiationRounds:
        s.avgNegotiationRounds.count > 0
          ? Math.round(
              (s.avgNegotiationRounds.sum / s.avgNegotiationRounds.count) * 100,
            ) / 100
          : 0,
      avgFinalDiscount: avgFinalDiscountFinal,
      avgFinalDiscountPct:
        s.avgFinalDiscount.count > 0
          ? Math.round(
              (1 - s.avgFinalDiscount.sum / s.avgFinalDiscount.count) * 10000,
            ) / 100
          : 0,
      totalSavingAmount: Math.round(s.totalSavingAmount * 100) / 100,
      quality: originQuality || {
        reviewCount: 0,
        avgOverallScore: null,
        avgAppearanceScore: null,
        avgSweetnessScore: null,
        avgLossRate: null,
        avgPunctualityScore: null,
      },
      popularityScore,
    };
  });

  results.sort((a, b) => b.popularityScore - a.popularityScore);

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

router.get("/supplier-ranking", (req, res) => {
  const { category, origin } = req.query;
  const merchantMap = {};

  store.orders.forEach((o) => {
    if (category && o.category !== category) return;
    if (origin && o.origin !== origin) return;
    if (!merchantMap[o.merchantId]) {
      merchantMap[o.merchantId] = {
        merchantId: o.merchantId,
        merchantName: o.merchantName,
        origins: new Set(),
        categories: new Set(),
        orderCount: 0,
        totalOrderedQty: 0,
        totalDeliveredQty: 0,
        contractedAmount: 0,
        deliveredAmount: 0,
        avgFinalDiscount: { sum: 0, count: 0 },
      };
    }
    const m = merchantMap[o.merchantId];
    m.origins.add(o.origin);
    m.categories.add(o.category);
    m.orderCount += 1;
    m.totalOrderedQty += o.totalQty;
    const deliveredQty = o.totalQty - o.remainingQty;
    m.totalDeliveredQty += deliveredQty;
    m.contractedAmount += o.totalQty * o.negotiatedPrice;
    m.deliveredAmount += deliveredQty * o.negotiatedPrice;
    if (o.finalDiscount != null) {
      m.avgFinalDiscount.sum += o.finalDiscount;
      m.avgFinalDiscount.count += 1;
    }
  });

  const ranking = Object.values(merchantMap)
    .map((m) => {
      const quality = store.getMerchantQualityStats(m.merchantId, 5);
      const avgFinalDiscount =
        m.avgFinalDiscount.count > 0
          ? Math.round(
              (m.avgFinalDiscount.sum / m.avgFinalDiscount.count) * 10000,
            ) / 10000
          : 1;
      const popularityScore = store.calcPopularityScore({
        deliveredAmount: m.deliveredAmount,
        avgOverallScore: quality ? quality.avgOverallScore : null,
        avgDiscount: avgFinalDiscount,
      });
      return {
        merchantId: m.merchantId,
        merchantName: m.merchantName,
        origins: Array.from(m.origins),
        categories: Array.from(m.categories),
        orderCount: m.orderCount,
        totalOrderedQty: m.totalOrderedQty,
        totalDeliveredQty: m.totalDeliveredQty,
        contractedAmount: Math.round(m.contractedAmount * 100) / 100,
        deliveredAmount: Math.round(m.deliveredAmount * 100) / 100,
        avgFinalDiscount,
        avgFinalDiscountPct: Math.round((1 - avgFinalDiscount) * 10000) / 100,
        quality: quality || {
          reviewCount: 0,
          avgOverallScore: null,
          avgLossRate: null,
          consecutiveHighLossCount: 0,
          highLossRisk: false,
        },
        risk:
          quality && quality.highLossRisk
            ? {
                level: "high",
                alert: `该供应商最近 ${quality.consecutiveHighLossCount} 批损耗率连续高于8%，撮合时需留意`,
                consecutiveHighLossCount: quality.consecutiveHighLossCount,
                recentLossRates: quality.recentLossRates,
              }
            : quality && quality.consecutiveHighLossCount > 0
              ? {
                  level: "watch",
                  alert: `该供应商最近 ${quality.consecutiveHighLossCount} 批损耗率偏高，注意观察`,
                  consecutiveHighLossCount: quality.consecutiveHighLossCount,
                }
              : { level: "normal", consecutiveHighLossCount: 0 },
        popularityScore,
      };
    })
    .sort((a, b) => b.popularityScore - a.popularityScore)
    .map((r, idx) => ({ ...r, rank: idx + 1 }));

  const highRiskCount = ranking.filter((r) => r.risk.level === "high").length;
  const watchCount = ranking.filter((r) => r.risk.level === "watch").length;

  res.json({
    totalSuppliers: ranking.length,
    highRiskCount,
    watchCount,
    ranking,
  });
});

module.exports = router;
