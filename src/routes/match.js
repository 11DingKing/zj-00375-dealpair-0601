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

  const results = matched.map((d) => {
    const priceDiff = d.targetPrice - supply.price;
    const fitQty = Math.min(d.quantity, supply.availableQty);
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
    };
  });

  results.sort((a, b) => Math.abs(b.priceGap) - Math.abs(a.priceGap));

  res.json({ supply, matches: results, totalMatches: results.length });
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

  const results = matched.map((s) => {
    const priceDiff = demand.targetPrice - s.price;
    const fitQty = Math.min(demand.quantity, s.availableQty);
    return {
      supply: s,
      demandTargetPrice: demand.targetPrice,
      priceGap: priceDiff,
      priceGapLabel: priceDiff >= 0 ? "采购方可接受" : "需议价",
      possibleQty: fitQty,
      fullFill: fitQty >= demand.quantity,
    };
  });

  results.sort((a, b) => Math.abs(a.priceGap) - Math.abs(b.priceGap));

  res.json({ demand, matches: results, totalMatches: results.length });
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

  if (totalQty > supply.availableQty) {
    return res.status(400).json({
      error: `可供量不足: 货源可供 ${supply.availableQty}，订单请求 ${totalQty}`,
      availableQty: supply.availableQty,
    });
  }

  const actualQty = Math.min(totalQty, supply.availableQty);
  supply.availableQty -= actualQty;
  supply.lockedQty += actualQty;
  if (supply.availableQty === 0) supply.status = "closed";

  demand.status = "closed";

  const order = store.createOrder({
    supplyId,
    demandId,
    merchantId: supply.merchantId,
    merchantName: supply.merchantName,
    buyerId: demand.buyerId,
    buyerName: demand.buyerName,
    category: supply.category,
    origin: supply.origin,
    specification: supply.specification,
    negotiatedPrice,
    totalQty: actualQty,
  });

  store.createNegotiation({
    orderId: order.id,
    round: 1,
    proposedBy: "merchant",
    proposedPrice: supply.price,
    quantity: actualQty,
    note: "初始报价（系统自动记录）",
  });
  store.createNegotiation({
    orderId: order.id,
    round: 2,
    proposedBy: "buyer",
    proposedPrice: demand.targetPrice,
    quantity: actualQty,
    note: "初始心理价位（系统自动记录）",
  });

  res.status(201).json(order);
});

module.exports = router;
