const express = require("express");
const router = express.Router();
const store = require("../store");

const VALID_STATUSES = [
  "pending_confirm",
  "deposit_paid",
  "partial_delivery",
  "completed",
  "cancelled",
];

router.get("/", (req, res) => {
  const { status, merchantId, buyerId, category, origin } = req.query;
  let result = store.orders;
  if (status) result = result.filter((o) => o.status === status);
  if (merchantId) result = result.filter((o) => o.merchantId === merchantId);
  if (buyerId) result = result.filter((o) => o.buyerId === buyerId);
  if (category) result = result.filter((o) => o.category === category);
  if (origin) result = result.filter((o) => o.origin === origin);
  res.json(result);
});

router.get("/:id", (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  const orderNegotiations = store.negotiations
    .filter(
      (n) =>
        n.orderId === order.id || n.sessionId === order.negotiationSessionId,
    )
    .sort((a, b) => a.round - b.round);
  const orderDeliveries = store.deliveries.filter(
    (d) => d.orderId === order.id,
  );
  const orderRatings = store.ratings.filter((r) => r.orderId === order.id);
  const orderQualityReviews = store.qualityReviews
    .filter((q) => q.orderId === order.id)
    .map((q) => ({
      ...q,
      rectification: q.rectificationId
        ? store.rectifications.find((r) => r.id === q.rectificationId) || null
        : null,
    }));
  const session = order.negotiationSessionId
    ? store.negotiationSessions.find(
        (ns) => ns.id === order.negotiationSessionId,
      )
    : null;
  const supply = store.supplies.find((s) => s.id === order.supplyId);
  const demand = order.demandId
    ? store.demands.find((d) => d.id === order.demandId)
    : null;

  const negotiationTimeline = orderNegotiations.map((r) => {
    let actionLabel;
    switch (r.status) {
      case "accepted":
        actionLabel = r.confirmedRound ? "确认成交" : "接受报价";
        break;
      case "rejected":
        actionLabel = "拒绝报价";
        break;
      case "countered":
        actionLabel = "给出新报价";
        break;
      case "expired":
        actionLabel = "报价已过期";
        break;
      case "pending":
      default:
        actionLabel = "提出报价（待回应）";
    }
    return {
      round: r.round,
      actor: r.proposedBy,
      actorLabel:
        r.proposedBy === "merchant"
          ? "供应商"
          : r.proposedBy === "buyer"
            ? "采购商"
            : "系统",
      action: actionLabel,
      price: r.proposedPrice,
      quantity: r.quantity,
      validUntil: r.validUntil,
      note: r.note,
      status: r.status,
      timestamp: r.createdAt,
      respondedAt: r.respondedAt,
      confirmed: r.confirmedRound,
      discountVsInitial:
        order.initialSupplyPrice && order.initialSupplyPrice > 0
          ? Math.round((r.proposedPrice / order.initialSupplyPrice) * 10000) /
            10000
          : null,
    };
  });

  const confirmedRound = orderNegotiations.find((r) => r.confirmedRound);

  res.json({
    ...order,
    supply,
    demand,
    negotiationSession: session,
    negotiations: orderNegotiations,
    negotiationTimeline,
    negotiationSummary: {
      totalRounds: orderNegotiations.length,
      initialSupplyPrice: order.initialSupplyPrice,
      finalNegotiatedPrice: order.negotiatedPrice,
      finalDiscount: order.finalDiscount,
      finalDiscountPct: order.finalDiscount
        ? Math.round((1 - order.finalDiscount) * 10000) / 100
        : 0,
      confirmedAt: confirmedRound ? confirmedRound.respondedAt : null,
      initiatedBy: session ? session.initiatedBy : null,
    },
    deliveries: orderDeliveries,
    ratings: orderRatings,
    qualityReviews: orderQualityReviews,
  });
});

router.put("/:id/status", (req, res) => {
  const { status } = req.body;
  if (!status || !VALID_STATUSES.includes(status)) {
    return res
      .status(400)
      .json({ error: `无效状态，合法值: ${VALID_STATUSES.join(", ")}` });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  const transitions = {
    pending_confirm: ["deposit_paid", "cancelled"],
    deposit_paid: ["partial_delivery", "cancelled"],
    partial_delivery: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  };

  if (!transitions[order.status].includes(status)) {
    return res.status(400).json({
      error: `不允许从 "${order.status}" 转换到 "${status}"`,
      allowedTransitions: transitions[order.status],
    });
  }

  if (status === "cancelled") {
    const supply = store.supplies.find((s) => s.id === order.supplyId);
    if (supply) {
      supply.lockedQty -= order.remainingQty;
      supply.availableQty += order.remainingQty;
      if (supply.status === "closed") supply.status = "active";
    }
    if (order.negotiationSessionId) {
      const session = store.negotiationSessions.find(
        (ns) => ns.id === order.negotiationSessionId,
      );
      if (session && session.status !== "completed") {
        session.status = "cancelled";
        session.closedAt = store.now();
      }
    }
  }

  order.status = status;
  order.updatedAt = store.now();
  res.json(order);
});

router.post("/:id/deposit", (req, res) => {
  const { depositAmount } = req.body;
  if (depositAmount == null || depositAmount <= 0) {
    return res.status(400).json({ error: "定金金额必须大于0" });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });
  if (order.status !== "pending_confirm") {
    return res.status(400).json({ error: "只有待确认状态的订单才能付定金" });
  }

  order.depositPaid = true;
  order.depositAmount = depositAmount;
  order.status = "deposit_paid";
  order.updatedAt = store.now();
  res.json(order);
});

router.post("/:id/negotiate", (req, res) => {
  const { proposedBy, proposedPrice, quantity, note, validUntil } = req.body;
  if (!proposedBy || !["merchant", "buyer"].includes(proposedBy)) {
    return res
      .status(400)
      .json({ error: "proposedBy 必须为 merchant 或 buyer" });
  }
  if (proposedPrice == null || proposedPrice <= 0) {
    return res.status(400).json({ error: "报价必须大于0" });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });
  if (!["pending_confirm", "deposit_paid"].includes(order.status)) {
    return res.status(400).json({ error: "当前订单状态不允许议价" });
  }

  const sessionId = order.negotiationSessionId;
  const orderNegotiations = store.negotiations.filter(
    (n) => n.sessionId === sessionId || n.orderId === order.id,
  );

  const prevRound =
    orderNegotiations.length > 0
      ? orderNegotiations.reduce(
          (max, n) => (n.round > max.round ? n : max),
          orderNegotiations[0],
        )
      : null;

  if (prevRound && prevRound.status === "pending") {
    if (prevRound.proposedBy !== proposedBy) {
      prevRound.status = "countered";
      prevRound.respondedAt = store.now();
    }
  }

  const nextRound =
    orderNegotiations.length > 0
      ? Math.max(...orderNegotiations.map((n) => n.round)) + 1
      : 1;

  const neg = store.createNegotiation({
    sessionId,
    orderId: order.id,
    round: nextRound,
    proposedBy,
    proposedPrice,
    quantity: quantity || order.totalQty,
    validUntil,
    note: note || "",
    status: "pending",
  });

  order.negotiatedPrice = proposedPrice;
  order.finalDiscount =
    order.initialSupplyPrice && order.initialSupplyPrice > 0
      ? Math.round((proposedPrice / order.initialSupplyPrice) * 10000) / 10000
      : 1;
  order.updatedAt = store.now();

  if (sessionId) {
    const session = store.negotiationSessions.find((ns) => ns.id === sessionId);
    if (session) {
      session.finalPrice = proposedPrice;
      session.finalQty = quantity || order.totalQty;
    }
  }

  res.status(201).json(neg);
});

router.post("/sessions/:sessionId/respond", (req, res) => {
  const { action, respondedBy, proposedPrice, quantity, note, validUntil } =
    req.body;

  if (!respondedBy || !["merchant", "buyer"].includes(respondedBy)) {
    return res
      .status(400)
      .json({ error: "respondedBy 必须为 merchant 或 buyer" });
  }
  if (!action || !["accept", "reject", "counter"].includes(action)) {
    return res
      .status(400)
      .json({ error: "action 必须为 accept、reject 或 counter" });
  }

  const session = store.negotiationSessions.find(
    (ns) => ns.id === req.params.sessionId,
  );
  if (!session) return res.status(404).json({ error: "议价会话不存在" });
  if (session.status !== "in_progress") {
    return res.status(400).json({
      error: `议价会话当前状态为 ${session.status}，不允许回应`,
    });
  }

  const sessionRounds = store.negotiations.filter(
    (n) => n.sessionId === session.id,
  );
  if (sessionRounds.length === 0) {
    return res.status(400).json({ error: "议价会话中没有待回应的报价" });
  }

  const pendingRound = sessionRounds.find((r) => r.status === "pending");
  if (!pendingRound) {
    return res.status(400).json({ error: "没有待回应的报价轮次" });
  }

  if (pendingRound.proposedBy === respondedBy) {
    return res.status(400).json({ error: "不能回应自己发出的报价" });
  }

  const nextRoundNum = Math.max(...sessionRounds.map((r) => r.round)) + 1;

  let createdOrder = null;

  if (action === "accept") {
    pendingRound.status = "accepted";
    pendingRound.respondedAt = store.now();
    pendingRound.confirmedRound = true;

    const supply = store.supplies.find((s) => s.id === session.supplyId);
    if (!supply) return res.status(404).json({ error: "关联货源不存在" });
    if (supply.status !== "active" && !supply.lockedQty) {
      return res.status(400).json({ error: "货源已关闭" });
    }

    const agreedQty = pendingRound.quantity;
    if (!session.orderId) {
      if (agreedQty > supply.availableQty) {
        return res.status(400).json({
          error: `可供量不足: 货源可供 ${supply.availableQty}，成交请求 ${agreedQty}`,
          availableQty: supply.availableQty,
        });
      }

      const lockResult = store.lockSupplyForOrder(session.supplyId, agreedQty);
      if (!lockResult.success) {
        return res.status(400).json(lockResult);
      }

      if (session.demandId) {
        const demand = store.demands.find((d) => d.id === session.demandId);
        if (demand) demand.status = "closed";
      }

      createdOrder = store.createOrder({
        supplyId: session.supplyId,
        demandId: session.demandId,
        negotiationSessionId: session.id,
        merchantId: session.merchantId,
        merchantName: session.merchantName,
        buyerId: session.buyerId,
        buyerName: session.buyerName,
        category: session.category,
        origin: session.origin,
        specification: session.specification,
        negotiatedPrice: pendingRound.proposedPrice,
        totalQty: lockResult.actualQty,
        initialSupplyPrice: supply.price,
      });

      session.orderId = createdOrder.id;
    } else {
      const order = store.orders.find((o) => o.id === session.orderId);
      if (order) {
        order.negotiatedPrice = pendingRound.proposedPrice;
        order.finalDiscount =
          supply.price && supply.price > 0
            ? Math.round((pendingRound.proposedPrice / supply.price) * 10000) /
              10000
            : 1;
        order.updatedAt = store.now();
      }
    }

    session.status = "completed";
    session.finalPrice = pendingRound.proposedPrice;
    session.finalQty = pendingRound.quantity;
    session.closedAt = store.now();

    res.status(200).json({
      message: "报价已接受，订单已生成并锁定货源",
      acceptedRound: pendingRound,
      session,
      order: createdOrder || store.orders.find((o) => o.id === session.orderId),
    });
  } else if (action === "reject") {
    pendingRound.status = "rejected";
    pendingRound.respondedAt = store.now();

    const rejectionNote = note || "拒绝该报价";
    store.createNegotiation({
      sessionId: session.id,
      orderId: session.orderId,
      round: nextRoundNum,
      proposedBy: respondedBy,
      proposedPrice: pendingRound.proposedPrice,
      quantity: pendingRound.quantity,
      validUntil: store.addDays(store.now(), 3),
      note: `[拒绝上一轮报价] ${rejectionNote}`,
      status: "pending",
    });

    res.status(200).json({
      message: "已拒绝报价，议价继续",
      rejectedRound: pendingRound,
      rejectionRound: store.negotiations.find(
        (n) => n.sessionId === session.id && n.round === nextRoundNum,
      ),
      session,
    });
  } else {
    if (proposedPrice == null || proposedPrice <= 0) {
      return res
        .status(400)
        .json({ error: "给出新报价必须指定 proposedPrice" });
    }
    const counterQty = quantity || pendingRound.quantity;
    if (counterQty <= 0) {
      return res.status(400).json({ error: "数量必须大于0" });
    }

    pendingRound.status = "countered";
    pendingRound.respondedAt = store.now();

    const newRound = store.createNegotiation({
      sessionId: session.id,
      orderId: session.orderId,
      round: nextRoundNum,
      proposedBy: respondedBy,
      proposedPrice,
      quantity: counterQty,
      validUntil,
      note: note || "",
      status: "pending",
    });

    if (session.orderId) {
      const order = store.orders.find((o) => o.id === session.orderId);
      if (order) {
        order.negotiatedPrice = proposedPrice;
        const supply = store.supplies.find((s) => s.id === session.supplyId);
        order.finalDiscount =
          supply && supply.price && supply.price > 0
            ? Math.round((proposedPrice / supply.price) * 10000) / 10000
            : 1;
        order.updatedAt = store.now();
      }
    }
    session.finalPrice = proposedPrice;
    session.finalQty = counterQty;

    res.status(201).json({
      message: "已给出新报价，等待对方回应",
      counteredRound: pendingRound,
      newRound,
      session,
    });
  }
});

router.post("/sessions/:sessionId/cancel", (req, res) => {
  const { cancelledBy, reason } = req.body;

  const session = store.negotiationSessions.find(
    (ns) => ns.id === req.params.sessionId,
  );
  if (!session) return res.status(404).json({ error: "议价会话不存在" });
  if (session.status !== "in_progress") {
    return res.status(400).json({
      error: `议价会话当前状态为 ${session.status}，无法取消`,
    });
  }

  session.status = "cancelled";
  session.closedAt = store.now();

  if (session.orderId) {
    const order = store.orders.find((o) => o.id === session.orderId);
    if (order && order.status === "pending_confirm") {
      const supply = store.supplies.find((s) => s.id === order.supplyId);
      if (supply) {
        supply.lockedQty -= order.remainingQty;
        supply.availableQty += order.remainingQty;
        if (supply.status === "closed") supply.status = "active";
      }
      order.status = "cancelled";
      order.updatedAt = store.now();
    }
  }

  const sessionRounds = store.negotiations.filter(
    (n) => n.sessionId === session.id,
  );
  const nextRoundNum =
    sessionRounds.length > 0
      ? Math.max(...sessionRounds.map((r) => r.round)) + 1
      : 1;

  store.createNegotiation({
    sessionId: session.id,
    orderId: session.orderId,
    round: nextRoundNum,
    proposedBy: cancelledBy || "system",
    proposedPrice: session.finalPrice || 0,
    quantity: session.finalQty || 0,
    validUntil: store.now(),
    note: `[议价会话取消] ${reason || "未提供原因"}`,
    status: "rejected",
    respondedAt: store.now(),
  });

  res.json({
    message: "议价会话已取消",
    session,
  });
});

router.post("/:id/deliver", (req, res) => {
  const { batchQty, deliveryDate } = req.body;
  if (!batchQty || batchQty <= 0) {
    return res.status(400).json({ error: "交货数量必须大于0" });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });
  if (!["deposit_paid", "partial_delivery"].includes(order.status)) {
    return res.status(400).json({ error: "当前订单状态不允许交货" });
  }

  if (batchQty > order.remainingQty) {
    return res.status(400).json({
      error: `交货量超出剩余待交量: 剩余 ${order.remainingQty}，请求 ${batchQty}`,
      remainingQty: order.remainingQty,
    });
  }

  const supply = store.supplies.find((s) => s.id === order.supplyId);
  if (supply && batchQty > supply.lockedQty) {
    return res.status(400).json({
      error: `货源锁定量不足: 锁定 ${supply.lockedQty}，请求 ${batchQty}`,
      lockedQty: supply.lockedQty,
      suggestion: "只能部分成交，请减少交货数量",
    });
  }

  if (supply) {
    supply.lockedQty -= batchQty;
  }

  const delivery = store.createDelivery({
    orderId: order.id,
    batchQty,
    deliveryDate: deliveryDate || store.now().slice(0, 10),
  });

  order.remainingQty -= batchQty;
  if (order.remainingQty === 0) {
    order.status = "completed";
  } else {
    order.status = "partial_delivery";
  }
  order.updatedAt = store.now();

  res.status(201).json({ delivery, order });
});

router.post("/:id/deliveries/:deliveryId/receive", (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  const delivery = store.deliveries.find(
    (d) => d.id === req.params.deliveryId && d.orderId === order.id,
  );
  if (!delivery) return res.status(404).json({ error: "交货批次不存在" });
  if (delivery.status === "received")
    return res.status(400).json({ error: "该批次已签收" });

  delivery.status = "received";
  order.updatedAt = store.now();
  res.json({ delivery, order });
});

router.post("/:id/rate", (req, res) => {
  const { deliveryBatchId, score, comment } = req.body;
  if (!deliveryBatchId)
    return res.status(400).json({ error: "缺少 deliveryBatchId" });
  if (score == null || score < 1 || score > 5) {
    return res.status(400).json({ error: "评分必须在1-5之间" });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  const delivery = store.deliveries.find(
    (d) => d.id === deliveryBatchId && d.orderId === order.id,
  );
  if (!delivery) return res.status(404).json({ error: "交货批次不存在" });
  if (delivery.status !== "received")
    return res.status(400).json({ error: "批次未签收，无法评分" });

  const existing = store.ratings.find(
    (r) => r.deliveryBatchId === deliveryBatchId,
  );
  if (existing) return res.status(400).json({ error: "该批次已评分" });

  const rating = store.createRating({
    orderId: order.id,
    deliveryBatchId,
    score,
    comment: comment || "",
  });

  if (
    !store.qualityReviews.find((q) => q.deliveryBatchId === deliveryBatchId)
  ) {
    store.createQualityReview({
      orderId: order.id,
      deliveryBatchId,
      buyerId: order.buyerId,
      buyerName: order.buyerName,
      merchantId: order.merchantId,
      merchantName: order.merchantName,
      category: order.category,
      origin: order.origin,
      appearanceScore: score,
      sweetnessScore: score,
      lossRate: 0.03,
      punctualityScore: score,
      overallScore: score,
      problemDescription: comment || "",
    });
  }

  res.status(201).json(rating);
});

router.post("/:id/quality-review", (req, res) => {
  const {
    deliveryBatchId,
    appearanceScore,
    sweetnessScore,
    lossRate,
    punctualityScore,
    overallScore,
    problemDescription,
  } = req.body;

  if (!deliveryBatchId)
    return res.status(400).json({ error: "缺少 deliveryBatchId" });
  for (const [k, v] of [
    ["appearanceScore", appearanceScore],
    ["sweetnessScore", sweetnessScore],
    ["punctualityScore", punctualityScore],
  ]) {
    if (v == null || v < 1 || v > 5) {
      return res.status(400).json({ error: `${k} 必须在1-5之间` });
    }
  }
  if (lossRate == null || isNaN(lossRate) || lossRate < 0 || lossRate > 1) {
    return res
      .status(400)
      .json({ error: "lossRate 必须在 0-1 之间的小数（如 0.03=3%）" });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  const delivery = store.deliveries.find(
    (d) => d.id === deliveryBatchId && d.orderId === order.id,
  );
  if (!delivery) return res.status(404).json({ error: "交货批次不存在" });
  if (delivery.status !== "received")
    return res.status(400).json({ error: "批次未签收，无法提交回访" });

  const existing = store.qualityReviews.find(
    (q) => q.deliveryBatchId === deliveryBatchId,
  );
  if (existing) return res.status(400).json({ error: "该批次已提交质量回访" });

  const review = store.createQualityReview({
    orderId: order.id,
    deliveryBatchId,
    buyerId: order.buyerId,
    buyerName: order.buyerName,
    merchantId: order.merchantId,
    merchantName: order.merchantName,
    category: order.category,
    origin: order.origin,
    appearanceScore: Number(appearanceScore),
    sweetnessScore: Number(sweetnessScore),
    lossRate,
    punctualityScore: Number(punctualityScore),
    overallScore: overallScore != null ? Number(overallScore) : null,
    problemDescription,
  });

  res.status(201).json({
    review,
    merchantQualityStats: store.getMerchantQualityStats(order.merchantId, 5),
  });
});

router.post("/:id/return", (req, res) => {
  const { qty, reason } = req.body;
  if (!qty || qty <= 0) {
    return res.status(400).json({ error: "退货数量必须大于0" });
  }

  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });
  if (!["partial_delivery", "completed"].includes(order.status)) {
    return res.status(400).json({ error: "当前订单状态不允许退货" });
  }

  const deliveredQty = order.totalQty - order.remainingQty;
  if (qty > deliveredQty) {
    return res.status(400).json({
      error: `退货量超出已交付量: 已交付 ${deliveredQty}，请求 ${qty}`,
      deliveredQty,
    });
  }

  const supply = store.supplies.find((s) => s.id === order.supplyId);
  if (supply) {
    supply.availableQty += qty;
    if (supply.status === "closed") supply.status = "active";
  }

  order.remainingQty += qty;
  if (order.status === "completed") {
    order.status = "partial_delivery";
  }
  order.updatedAt = store.now();

  res.json({
    message: "退货成功",
    returnedQty: qty,
    reason: reason || "",
    order,
  });
});

module.exports = router;
