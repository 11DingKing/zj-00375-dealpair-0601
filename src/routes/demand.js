const express = require("express");
const router = express.Router();
const store = require("../store");

router.get("/", (req, res) => {
  const { category, specification, status, buyerId } = req.query;
  let result = store.demands;
  if (category) result = result.filter((d) => d.category === category);
  if (specification)
    result = result.filter((d) => d.specification === specification);
  if (status) result = result.filter((d) => d.status === status);
  if (buyerId) result = result.filter((d) => d.buyerId === buyerId);
  res.json(result);
});

router.get("/:id", (req, res) => {
  const d = store.demands.find((d) => d.id === req.params.id);
  if (!d) return res.status(404).json({ error: "采购需求不存在" });
  res.json(d);
});

router.post("/", (req, res) => {
  const {
    buyerId,
    buyerName,
    category,
    quantity,
    targetPrice,
    deliveryDeadline,
    specification,
  } = req.body;
  if (
    !buyerId ||
    !buyerName ||
    !category ||
    !quantity ||
    targetPrice == null ||
    !deliveryDeadline ||
    !specification
  ) {
    return res
      .status(400)
      .json({
        error:
          "缺少必填字段: buyerId, buyerName, category, quantity, targetPrice, deliveryDeadline, specification",
      });
  }
  if (quantity <= 0 || targetPrice <= 0) {
    return res.status(400).json({ error: "数量和心理价位必须大于0" });
  }
  const d = store.createDemand({
    buyerId,
    buyerName,
    category,
    quantity,
    targetPrice,
    deliveryDeadline,
    specification,
  });
  res.status(201).json(d);
});

router.put("/:id", (req, res) => {
  const d = store.demands.find((d) => d.id === req.params.id);
  if (!d) return res.status(404).json({ error: "采购需求不存在" });
  if (d.status === "closed")
    return res.status(400).json({ error: "已关闭的采购需求不可修改" });
  const { quantity, targetPrice, deliveryDeadline } = req.body;
  if (quantity != null && quantity <= 0)
    return res.status(400).json({ error: "数量必须大于0" });
  if (targetPrice != null && targetPrice <= 0)
    return res.status(400).json({ error: "心理价位必须大于0" });
  if (quantity != null) d.quantity = quantity;
  if (targetPrice != null) d.targetPrice = targetPrice;
  if (deliveryDeadline != null) d.deliveryDeadline = deliveryDeadline;
  res.json(d);
});

router.delete("/:id", (req, res) => {
  const idx = store.demands.findIndex((d) => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "采购需求不存在" });
  store.demands[idx].status = "closed";
  res.json({ message: "采购需求已关闭", demand: store.demands[idx] });
});

module.exports = router;
