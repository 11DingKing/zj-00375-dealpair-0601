const express = require("express");
const store = require("./store");

const supplyRoutes = require("./routes/supply");
const demandRoutes = require("./routes/demand");
const matchRoutes = require("./routes/match");
const orderRoutes = require("./routes/order");
const statsRoutes = require("./routes/stats");

const app = express();

app.use(express.json());

store.seed();

app.get("/", (req, res) => {
  res.json({
    service: "鲜果产销订单撮合服务 DealPair",
    version: "1.0.0",
    endpoints: {
      supplies: "GET/POST /api/supplies, GET/PUT/DELETE /api/supplies/:id",
      demands: "GET/POST /api/demands, GET/PUT/DELETE /api/demands/:id",
      match: {
        matchSupply: "GET /api/match/supply/:supplyId",
        matchDemand: "GET /api/match/demand/:demandId",
        createOrder: "POST /api/match/create-order",
      },
      orders: {
        list: "GET /api/orders",
        detail: "GET /api/orders/:id",
        updateStatus: "PUT /api/orders/:id/status",
        deposit: "POST /api/orders/:id/deposit",
        negotiate: "POST /api/orders/:id/negotiate",
        deliver: "POST /api/orders/:id/deliver",
        receive: "POST /api/orders/:id/deliveries/:deliveryId/receive",
        rate: "POST /api/orders/:id/rate",
        return: "POST /api/orders/:id/return",
      },
      stats: {
        overview: "GET /api/stats/overview",
        amount: "GET /api/stats/amount",
        negotiationRounds: "GET /api/stats/negotiation-rounds",
        originPopularity: "GET /api/stats/origin-popularity",
      },
    },
  });
});

app.use("/api/supplies", supplyRoutes);
app.use("/api/demands", demandRoutes);
app.use("/api/match", matchRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/stats", statsRoutes);

app.use((err, req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ error: "服务内部错误" });
});

module.exports = app;
