const express = require("express");
const router = express.Router();
const store = require("../store");

router.get("/supply/:supplyId", (req, res) => {
  const supply = store.supplies.find((s) => s.id === req.params.supplyId);
  if (!supply) return res.status(404).json({ error: "货源不存在" });

  const matched = store.demands.filter(
    (d) =>
      d.status === "active" &&
      d.category === supply.category &&
      d.specification === supply.specification,
  );

  const activeSessions = store.negotiationSessions.filter(
    (ns) => ns.supplyId === supply.id && ns.status === "in_progress",
  );

  const supplyMerchantQuality = store.getMerchantQualityStats(
    supply.merchantId,
    5,
  );
  const originQuality = store.getOriginQualityStats(supply.origin, 5);
  const supplyMerchantOrders = store.orders.filter(
    (o) => o.merchantId === supply.merchantId && o.status !== "cancelled",
  );
  const deliveredAmount = supplyMerchantOrders.reduce(
    (sum, o) => sum + (o.totalQty - o.remainingQty) * o.negotiatedPrice,
    0,
  );
  const avgDiscount =
    supplyMerchantOrders.length > 0
      ? supplyMerchantOrders.reduce((s, o) => s + (o.finalDiscount || 1), 0) /
        supplyMerchantOrders.length
      : 1;
  const supplyPopularity = store.calcPopularityScore({
    deliveredAmount,
    avgOverallScore: supplyMerchantQuality
      ? supplyMerchantQuality.avgOverallScore
      : null,
    avgDiscount,
  });

  const results = matched.map((d) => {
    const priceDiff = d.targetPrice - supply.price;
    const fitQty = Math.min(d.quantity, supply.availableQty);
    const existingSession = store.negotiationSessions.find(
      (ns) => ns.supplyId === supply.id && ns.demandId === d.id,
    );
    return {
      demand: d,
      supplyPrice: supply.price,
      priceGap: priceDiff,
      priceGapLabel:
        priceDiff > 0
          ? "采购方可接受"
          : priceDiff === 0
            ? "价格吻合"
            : "需议价",
      possibleQty: fitQty,
      fullFill: fitQty >= d.quantity,
      existingSessionId: existingSession ? existingSession.id : null,
    };
  });

  results.sort((a, b) => Math.abs(b.priceGap) - Math.abs(a.priceGap));

  res.json({
    supply,
    supplyMeta: {
      merchantQuality: supplyMerchantQuality || null,
      originQuality: originQuality || null,
      popularityScore: supplyPopularity,
      risk:
        supplyMerchantQuality && supplyMerchantQuality.highLossRisk
          ? {
              level: "high",
              alert: `⚠️ 该货源供应商（${supply.merchantName}）最近 ${supplyMerchantQuality.consecutiveHighLossCount} 批损耗率连续高于8%，建议撮合前确认整改情况`,
              consecutiveHighLossCount:
                supplyMerchantQuality.consecutiveHighLossCount,
              recentLossRates: supplyMerchantQuality.recentLossRates,
            }
          : supplyMerchantQuality &&
              supplyMerchantQuality.consecutiveHighLossCount > 0
            ? {
                level: "watch",
                alert: `ℹ️ 该货源供应商（${supply.merchantName}）最近 ${supplyMerchantQuality.consecutiveHighLossCount} 批损耗率偏高，撮合时注意观察`,
                consecutiveHighLossCount:
                  supplyMerchantQuality.consecutiveHighLossCount,
              }
            : { level: "normal" },
    },
    matches: results,
    totalMatches: results.length,
    activeNegotiationSessions: activeSessions,
  });
});

router.get("/demand/:demandId", (req, res) => {
  const demand = store.demands.find((d) => d.id === req.params.demandId);
  if (!demand) return res.status(404).json({ error: "采购需求不存在" });

  const matched = store.supplies.filter(
    (s) =>
      s.status === "active" &&
      s.category === demand.category &&
      s.specification === demand.specification,
  );

  const activeSessions = store.negotiationSessions.filter(
    (ns) => ns.demandId === demand.id && ns.status === "in_progress",
  );

  const results = matched.map((s) => {
    const priceDiff = demand.targetPrice - s.price;
    const fitQty = Math.min(demand.quantity, s.availableQty);
    const existingSession = store.negotiationSessions.find(
      (ns) => ns.supplyId === s.id && ns.demandId === demand.id,
    );
    const sessionRounds = existingSession
      ? store.negotiations.filter((n) => n.sessionId === existingSession.id)
          .length
      : 0;

    const merchantQuality = store.getMerchantQualityStats(s.merchantId, 5);
    const originQuality = store.getOriginQualityStats(s.origin, 5);
    const merchantOrders = store.orders.filter(
      (o) => o.merchantId === s.merchantId && o.status !== "cancelled",
    );
    const deliveredAmount = merchantOrders.reduce(
      (sum, o) => sum + (o.totalQty - o.remainingQty) * o.negotiatedPrice,
      0,
    );
    const avgDiscount =
      merchantOrders.length > 0
        ? merchantOrders.reduce((su, o) => su + (o.finalDiscount || 1), 0) /
          merchantOrders.length
        : 1;
    const popularityScore = store.calcPopularityScore({
      deliveredAmount,
      avgOverallScore: merchantQuality ? merchantQuality.avgOverallScore : null,
      avgDiscount,
    });

    let risk;
    if (merchantQuality && merchantQuality.highLossRisk) {
      risk = {
        level: "high",
        alert: `⚠️ 高风险：供应商（${s.merchantName}）最近 ${merchantQuality.consecutiveHighLossCount} 批损耗率连续高于8%，建议撮合前确认整改`,
        consecutiveHighLossCount: merchantQuality.consecutiveHighLossCount,
        recentLossRates: merchantQuality.recentLossRates,
      };
    } else if (
      merchantQuality &&
      merchantQuality.consecutiveHighLossCount > 0
    ) {
      risk = {
        level: "watch",
        alert: `ℹ️ 关注：供应商（${s.merchantName}）最近 ${merchantQuality.consecutiveHighLossCount} 批损耗率偏高`,
        consecutiveHighLossCount: merchantQuality.consecutiveHighLossCount,
      };
    } else {
      risk = { level: "normal" };
    }

    return {
      supply: s,
      demandTargetPrice: demand.targetPrice,
      priceGap: priceDiff,
      priceGapLabel: priceDiff >= 0 ? "采购方可接受" : "需议价",
      possibleQty: fitQty,
      fullFill: fitQty >= demand.quantity,
      existingSessionId: existingSession ? existingSession.id : null,
      negotiationRounds: sessionRounds,
      supplyMeta: {
        merchantQuality: merchantQuality || null,
        originQuality: originQuality || null,
        popularityScore,
        risk,
      },
    };
  });

  results.sort((a, b) => {
    const riskWeight = { high: -100, watch: -10, normal: 0 };
    const riskDiff =
      (riskWeight[b.supplyMeta.risk.level] || 0) -
      (riskWeight[a.supplyMeta.risk.level] || 0);
    if (riskDiff !== 0) return riskDiff;
    const popularityDiff =
      b.supplyMeta.popularityScore - a.supplyMeta.popularityScore;
    if (Math.abs(popularityDiff) > 0.5) return popularityDiff;
    return Math.abs(a.priceGap) - Math.abs(b.priceGap);
  });

  res.json({
    demand,
    matches: results,
    totalMatches: results.length,
    riskSummary: {
      highRiskCount: results.filter((r) => r.supplyMeta.risk.level === "high")
        .length,
      watchCount: results.filter((r) => r.supplyMeta.risk.level === "watch")
        .length,
      normalCount: results.filter((r) => r.supplyMeta.risk.level === "normal")
        .length,
    },
    activeNegotiationSessions: activeSessions,
  });
});

router.post("/initiate-negotiation", (req, res) => {
  const {
    supplyId,
    demandId,
    initiatedBy,
    proposedPrice,
    quantity,
    validUntil,
    note,
  } = req.body;

  if (!supplyId) {
    return res.status(400).json({ error: "缺少 supplyId" });
  }
  if (!initiatedBy || !["merchant", "buyer"].includes(initiatedBy)) {
    return res
      .status(400)
      .json({ error: "initiatedBy 必须为 merchant 或 buyer" });
  }
  if (proposedPrice == null || proposedPrice <= 0) {
    return res.status(400).json({ error: "报价必须大于0" });
  }
  if (!quantity || quantity <= 0) {
    return res.status(400).json({ error: "数量必须大于0" });
  }

  const supply = store.supplies.find((s) => s.id === supplyId);
  if (!supply) return res.status(404).json({ error: "货源不存在" });
  if (supply.status !== "active") {
    return res.status(400).json({ error: "货源已关闭" });
  }

  let demand = null;
  if (demandId) {
    demand = store.demands.find((d) => d.id === demandId);
    if (!demand) return res.status(404).json({ error: "采购需求不存在" });
    if (demand.status !== "active") {
      return res.status(400).json({ error: "采购需求已关闭" });
    }
    if (
      supply.category !== demand.category ||
      supply.specification !== demand.specification
    ) {
      return res.status(400).json({ error: "品类或规格不匹配，无法撮合" });
    }
  }

  if (quantity > supply.availableQty) {
    return res.status(400).json({
      error: `可供量不足: 货源可供 ${supply.availableQty}，请求 ${quantity}`,
      availableQty: supply.availableQty,
    });
  }

  let buyerId, buyerName, merchantId, merchantName;
  if (initiatedBy === "buyer") {
    if (!demand) {
      return res.status(400).json({ error: "采购商发起议价必须指定 demandId" });
    }
    buyerId = demand.buyerId;
    buyerName = demand.buyerName;
    merchantId = supply.merchantId;
    merchantName = supply.merchantName;
  } else {
    buyerId = demand ? demand.buyerId : null;
    buyerName = demand ? demand.buyerName : null;
    merchantId = supply.merchantId;
    merchantName = supply.merchantName;
    if (!demand && (!buyerId || !buyerName)) {
      return res
        .status(400)
        .json({ error: "供应商发起议价需指定 demandId 或买方信息" });
    }
  }

  const existingSession = store.negotiationSessions.find(
    (ns) =>
      ns.supplyId === supplyId &&
      (demandId ? ns.demandId === demandId : true) &&
      ns.status === "in_progress",
  );
  if (existingSession) {
    return res.status(400).json({
      error: "该货源与需求之间已有进行中的议价会话",
      existingSessionId: existingSession.id,
    });
  }

  const session = store.createNegotiationSession({
    supplyId,
    demandId: demandId || null,
    initiatedBy,
    buyerId,
    buyerName,
    merchantId,
    merchantName,
    category: supply.category,
    specification: supply.specification,
    origin: supply.origin,
  });

  store.createNegotiation({
    sessionId: session.id,
    round: 1,
    proposedBy: initiatedBy,
    proposedPrice,
    quantity,
    validUntil,
    note,
    status: "pending",
  });

  res.status(201).json({
    message: "议价会话已创建",
    session,
    firstRound: store.negotiations.find(
      (n) => n.sessionId === session.id && n.round === 1,
    ),
  });
});

router.get("/negotiation-sessions", (req, res) => {
  const { supplyId, demandId, status, buyerId, merchantId } = req.query;
  let result = store.negotiationSessions;
  if (supplyId) result = result.filter((ns) => ns.supplyId === supplyId);
  if (demandId) result = result.filter((ns) => ns.demandId === demandId);
  if (status) result = result.filter((ns) => ns.status === status);
  if (buyerId) result = result.filter((ns) => ns.buyerId === buyerId);
  if (merchantId) result = result.filter((ns) => ns.merchantId === merchantId);

  const enriched = result.map((ns) => {
    const rounds = store.negotiations
      .filter((n) => n.sessionId === ns.id)
      .sort((a, b) => a.round - b.round);
    return {
      ...ns,
      totalRounds: rounds.length,
      latestRound: rounds.length > 0 ? rounds[rounds.length - 1] : null,
    };
  });

  res.json(enriched);
});

router.get("/negotiation-sessions/:id", (req, res) => {
  const session = store.negotiationSessions.find(
    (ns) => ns.id === req.params.id,
  );
  if (!session) return res.status(404).json({ error: "议价会话不存在" });

  const rounds = store.negotiations
    .filter((n) => n.sessionId === session.id)
    .sort((a, b) => a.round - b.round);

  const supply = store.supplies.find((s) => s.id === session.supplyId);
  const demand = session.demandId
    ? store.demands.find((d) => d.id === session.demandId)
    : null;
  const order = session.orderId
    ? store.orders.find((o) => o.id === session.orderId)
    : null;

  res.json({
    session,
    rounds,
    totalRounds: rounds.length,
    supply,
    demand,
    order,
    timeline: rounds.map((r) => ({
      round: r.round,
      actor: r.proposedBy,
      action:
        r.status === "accepted"
          ? "接受报价"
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
  });
});

router.post("/create-order", (req, res) => {
  const { supplyId, demandId, negotiatedPrice, totalQty } = req.body;
  if (!supplyId || !demandId || negotiatedPrice == null || !totalQty) {
    return res.status(400).json({
      error: "缺少必填字段: supplyId, demandId, negotiatedPrice, totalQty",
    });
  }

  const supply = store.supplies.find((s) => s.id === supplyId);
  if (!supply) return res.status(404).json({ error: "货源不存在" });
  if (supply.status !== "active")
    return res.status(400).json({ error: "货源已关闭" });

  const demand = store.demands.find((d) => d.id === demandId);
  if (!demand) return res.status(404).json({ error: "采购需求不存在" });
  if (demand.status !== "active")
    return res.status(400).json({ error: "采购需求已关闭" });

  if (
    supply.category !== demand.category ||
    supply.specification !== demand.specification
  ) {
    return res.status(400).json({ error: "品类或规格不匹配，无法撮合" });
  }

  const lockResult = store.lockSupplyForOrder(supplyId, totalQty);
  if (!lockResult.success) {
    return res.status(400).json(lockResult);
  }
  const actualQty = lockResult.actualQty;

  demand.status = "closed";

  const session = store.createNegotiationSession({
    supplyId,
    demandId,
    initiatedBy: "system",
    buyerId: demand.buyerId,
    buyerName: demand.buyerName,
    merchantId: supply.merchantId,
    merchantName: supply.merchantName,
    category: supply.category,
    specification: supply.specification,
    origin: supply.origin,
  });

  const order = store.createOrder({
    supplyId,
    demandId,
    negotiationSessionId: session.id,
    merchantId: supply.merchantId,
    merchantName: supply.merchantName,
    buyerId: demand.buyerId,
    buyerName: demand.buyerName,
    category: supply.category,
    origin: supply.origin,
    specification: supply.specification,
    negotiatedPrice,
    totalQty: actualQty,
    initialSupplyPrice: supply.price,
  });

  session.orderId = order.id;
  session.finalPrice = negotiatedPrice;
  session.finalQty = actualQty;

  store.createNegotiation({
    sessionId: session.id,
    orderId: order.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: supply.price,
    quantity: actualQty,
    note: "初始报价（系统自动记录）",
    status: "countered",
    respondedAt: store.now(),
  });
  store.createNegotiation({
    sessionId: session.id,
    orderId: order.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: demand.targetPrice,
    quantity: actualQty,
    note: "初始心理价位（系统自动记录）",
    status: "countered",
    respondedAt: store.now(),
  });
  store.createNegotiation({
    sessionId: session.id,
    orderId: order.id,
    round: 3,
    proposedBy: "system",
    proposedPrice: negotiatedPrice,
    quantity: actualQty,
    note: "双方确认成交价（直接创建订单）",
    status: "accepted",
    respondedAt: store.now(),
    confirmedRound: true,
  });

  session.status = "completed";
  session.closedAt = store.now();

  res.status(201).json(order);
});

module.exports = router;
