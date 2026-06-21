const express = require("express");
const store = require("./store");

const supplyRoutes = require("./routes/supply");
const demandRoutes = require("./routes/demand");
const matchRoutes = require("./routes/match");
const orderRoutes = require("./routes/order");
const statsRoutes = require("./routes/stats");
const qualityReviewRoutes = require("./routes/quality-review");

const app = express();

app.use(express.json());

store.seed();

app.get("/", (req, res) => {
  res.json({
    service: "鲜果产销订单撮合服务 DealPair",
    version: "2.0.0 (多轮议价升级)",
    endpoints: {
      supplies: "GET/POST /api/supplies, GET/PUT/DELETE /api/supplies/:id",
      demands: "GET/POST /api/demands, GET/PUT/DELETE /api/demands/:id",
      match: {
        matchSupply:
          "GET /api/match/supply/:supplyId (匹配需求，带活跃议价会话)",
        matchDemand: "GET /api/match/demand/:demandId (匹配货源，带议价轮次)",
        initiateNegotiation:
          "POST /api/match/initiate-negotiation (采购商/供应商发起议价会话)",
        listSessions:
          "GET /api/match/negotiation-sessions (议价会话列表，可按货源/需求/状态过滤)",
        sessionDetail:
          "GET /api/match/negotiation-sessions/:id (议价会话详情，含时间线)",
        createOrder:
          "POST /api/match/create-order (直接建单，自动生成议价记录)",
      },
      orders: {
        list: "GET /api/orders",
        detail: "GET /api/orders/:id (订单详情，含完整议价时间线+折扣汇总)",
        updateStatus: "PUT /api/orders/:id/status",
        deposit: "POST /api/orders/:id/deposit",
        negotiate: "POST /api/orders/:id/negotiate (订单内议价，追加轮次)",
        respondSession:
          "POST /api/orders/sessions/:sessionId/respond (回应报价: accept/reject/counter，accept自动建单锁货源)",
        cancelSession:
          "POST /api/orders/sessions/:sessionId/cancel (取消议价会话，回滚货源锁定)",
        deliver: "POST /api/orders/:id/deliver",
        receive: "POST /api/orders/:id/deliveries/:deliveryId/receive",
        qualityReview:
          "POST /api/orders/:id/quality-review (采购商提交细化回访：外观/甜度/损耗率/准时性/问题描述)",
        rate: "POST /api/orders/:id/rate (简单评分，兼容旧接口，自动同步生成回访)",
        return: "POST /api/orders/:id/return",
      },
      stats: {
        overview:
          "GET /api/stats/overview (总览，含平均议价轮次、平均成交折扣、省金额)",
        amount: "GET /api/stats/amount (金额统计，每单含议价轮次与折扣信息)",
        negotiationRounds:
          "GET /api/stats/negotiation-rounds (议价分析，含完整时间线、轮次分布、平均折扣)",
        originPopularity:
          "GET /api/stats/origin-popularity (产地走俏度：已纳入质量评分加权，综合成交额/评分/折扣)",
        supplierRanking:
          "GET /api/stats/supplier-ranking?category=&origin= (供应商走俏度榜单：综合近5批质量评分/损耗率风险，支持品类/产地过滤)",
      },
      qualityReviews: {
        list: "GET /api/quality-reviews (支持 merchantId/buyerId/orderId/category/origin/status/highLoss 过滤)",
        detail:
          "GET /api/quality-reviews/:id (回访详情，含整改说明、关联订单/交货/供需、供应商近5批统计)",
        rectify:
          "PUT /api/quality-reviews/:id/rectify (供应商提交/更新整改说明：measures/expectedCompletion/responsiblePerson)",
        supplierProfile:
          "GET /api/quality-reviews/merchant/:merchantId/profile (供应商画像：基础数据+质量统计+走俏度+风险等级)",
      },
      negotiationModel: {
        sessionStatuses: ["in_progress", "completed", "cancelled"],
        roundStatuses: [
          "pending",
          "accepted",
          "rejected",
          "countered",
          "expired",
        ],
        respondActions: ["accept", "reject", "counter"],
        roundFields:
          "round, proposedBy, proposedPrice, quantity, validUntil, note, status, respondedAt, confirmedRound",
      },
    },
  });
});

app.use("/api/supplies", supplyRoutes);
app.use("/api/demands", demandRoutes);
app.use("/api/match", matchRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/quality-reviews", qualityReviewRoutes);

app.use((err, req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ error: "服务内部错误" });
});

module.exports = app;
