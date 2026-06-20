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

  const orderNegotiations = store.negotiations.filter(
    (n) => n.orderId === order.id,
  );
  const orderDeliveries = store.deliveries.filter(
    (d) => d.orderId === order.id,
  );
  const orderRatings = store.ratings.filter((r) => r.orderId === order.id);

  res.json({
    ...order,
    negotiations: orderNegotiations,
    deliveries: orderDeliveries,
    ratings: orderRatings,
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
  const { proposedBy, proposedPrice, quantity, note } = req.body;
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

  const orderNegotiations = store.negotiations.filter(
    (n) => n.orderId === order.id,
  );
  const nextRound =
    orderNegotiations.length > 0
      ? Math.max(...orderNegotiations.map((n) => n.round)) + 1
      : 1;

  const neg = store.createNegotiation({
    orderId: order.id,
    round: nextRound,
    proposedBy,
    proposedPrice,
    quantity: quantity || order.totalQty,
    note: note || "",
  });

  order.negotiatedPrice = proposedPrice;
  order.updatedAt = store.now();

  res.status(201).json(neg);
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

  res.status(201).json(rating);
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
