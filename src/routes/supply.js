const express = require("express");
const router = express.Router();
const store = require("../store");

router.get("/", (req, res) => {
  const { category, origin, specification, status, merchantId } = req.query;
  let result = store.supplies;
  if (category) result = result.filter((s) => s.category === category);
  if (origin) result = result.filter((s) => s.origin === origin);
  if (specification)
    result = result.filter((s) => s.specification === specification);
  if (status) result = result.filter((s) => s.status === status);
  if (merchantId) result = result.filter((s) => s.merchantId === merchantId);
  res.json(result);
});

router.get("/:id", (req, res) => {
  const s = store.supplies.find((s) => s.id === req.params.id);
  if (!s) return res.status(404).json({ error: "货源不存在" });
  res.json(s);
});

router.post("/", (req, res) => {
  const {
    merchantId,
    merchantName,
    category,
    origin,
    specification,
    price,
    availableQty,
  } = req.body;
  if (
    !merchantId ||
    !merchantName ||
    !category ||
    !origin ||
    !specification ||
    price == null ||
    !availableQty
  ) {
    return res
      .status(400)
      .json({
        error:
          "缺少必填字段: merchantId, merchantName, category, origin, specification, price, availableQty",
      });
  }
  if (price <= 0 || availableQty <= 0) {
    return res.status(400).json({ error: "报价和可供数量必须大于0" });
  }
  const s = store.createSupply({
    merchantId,
    merchantName,
    category,
    origin,
    specification,
    price,
    availableQty,
  });
  res.status(201).json(s);
});

router.put("/:id", (req, res) => {
  const s = store.supplies.find((s) => s.id === req.params.id);
  if (!s) return res.status(404).json({ error: "货源不存在" });
  if (s.status === "closed")
    return res.status(400).json({ error: "已关闭的货源不可修改" });
  const { price, availableQty } = req.body;
  if (price != null && price <= 0)
    return res.status(400).json({ error: "报价必须大于0" });
  if (availableQty != null && availableQty < 0)
    return res.status(400).json({ error: "可供数量不能为负" });
  if (price != null) s.price = price;
  if (availableQty != null) s.availableQty = availableQty;
  res.json(s);
});

router.delete("/:id", (req, res) => {
  const idx = store.supplies.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "货源不存在" });
  store.supplies[idx].status = "closed";
  res.json({ message: "货源已关闭", supply: store.supplies[idx] });
});

module.exports = router;
