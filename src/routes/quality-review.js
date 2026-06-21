const express = require("express");
const router = express.Router();
const store = require("../store");

router.get("/", (req, res) => {
  const { merchantId, buyerId, orderId, category, origin, status, highLoss } = req.query;
  let result = store.qualityReviews;
  if (merchantId) result = result.filter((q) => q.merchantId === merchantId);
  if (buyerId) result = result.filter((q) => q.buyerId === buyerId);
  if (orderId) result = result.filter((q) => q.orderId === orderId);
  if (category) result = result.filter((q) => q.category === category);
  if (origin) result = result.filter((q) => q.origin === origin);
  if (status) result = result.filter((q) => q.status === status);
  if (highLoss === "true") result = result.filter((q) => q.lossRate > 0.08);

  const enriched = result
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((q) => ({
      ...q,
      rectification: q.rectificationId
        ? store.rectifications.find((r) => r.id === q.rectificationId) || null
        : null,
      order: store.orders.find((o) => o.id === q.orderId)
        ? {
            orderId: q.orderId,
            status: store.orders.find((o) => o.id === q.orderId).status,
            totalQty: store.orders.find((o) => o.id === q.orderId).totalQty,
            negotiatedPrice: store.orders.find((o) => o.id === q.orderId).negotiatedPrice,
          }
        : null,
      delivery: store.deliveries.find((d) => d.id === q.deliveryBatchId) || null,
    }));

  res.json({
    total: enriched.length,
    lossAlertCount: result.filter((q) => q.lossRate > 0.08).length,
    pendingRectificationCount: result.filter(
      (q) => q.status === "pending_rectification",
    ).length,
    reviews: enriched,
  });
});

router.get("/:id", (req, res) => {
  const review = store.qualityReviews.find((q) => q.id === req.params.id);
  if (!review) return res.status(404).json({ error: "质量回访记录不存在" });

  const rectification = review.rectificationId
    ? store.rectifications.find((r) => r.id === review.rectificationId) || null
    : null;
  const order = store.orders.find((o) => o.id === review.orderId) || null;
  const delivery = store.deliveries.find((d) => d.id === review.deliveryBatchId) || null;
  const supply = order ? store.supplies.find((s) => s.id === order.supplyId) || null : null;
  const demand = order && order.demandId
    ? store.demands.find((d) => d.id === order.demandId) || null
    : null;

  const merchantReviews = store.qualityReviews
    .filter((q) => q.merchantId === review.merchantId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const buyerReviews = store.qualityReviews
    .filter((q) => q.buyerId === review.buyerId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({
    review,
    rectification,
    order,
    delivery,
    supply,
    demand,
    related: {
      merchantRecentReviews: merchantReviews.slice(0, 5).map((r) => ({
        reviewId: r.id,
        overallScore: r.overallScore,
        lossRate: r.lossRate,
        status: r.status,
        date: r.createdAt.slice(0, 10),
      })),
      buyerRecentReviews: buyerReviews.slice(0, 5).map((r) => ({
        reviewId: r.id,
        merchantId: r.merchantId,
        merchantName: r.merchantName,
        overallScore: r.overallScore,
        lossRate: r.lossRate,
        date: r.createdAt.slice(0, 10),
      })),
      merchantQualityStats: store.getMerchantQualityStats(review.merchantId, 5),
    },
  });
});

router.put("/:id/rectify", (req, res) => {
  const review = store.qualityReviews.find((q) => q.id === req.params.id);
  if (!review) return res.status(404).json({ error: "质量回访记录不存在" });

  const { merchantId, measures, expectedCompletion, responsiblePerson } = req.body;
  if (!merchantId) return res.status(400).json({ error: "缺少 merchantId" });
  if (merchantId !== review.merchantId) {
    return res.status(403).json({ error: "只有对应供应商才能提交整改说明" });
  }
  if (!measures || measures.trim().length === 0) {
    return res.status(400).json({ error: "整改措施 measures 不能为空" });
  }

  let rectification;
  if (review.rectificationId) {
    rectification = store.rectifications.find((r) => r.id === review.rectificationId);
    if (rectification) {
      rectification.measures = measures;
      if (expectedCompletion != null) rectification.expectedCompletion = expectedCompletion;
      if (responsiblePerson != null) rectification.responsiblePerson = responsiblePerson;
      rectification.status = "updated";
      rectification.updatedAt = store.now();
    }
  } else {
    rectification = store.createRectification({
      qualityReviewId: review.id,
      merchantId,
      measures,
      expectedCompletion,
      responsiblePerson,
    });
  }

  res.json({
    message: "整改说明已提交",
    review,
    rectification,
    merchantQualityStats: store.getMerchantQualityStats(merchantId, 5),
  });
});

router.get("/merchant/:merchantId/profile", (req, res) => {
  const { merchantId } = req.params;
  const merchantOrders = store.orders.filter((o) => o.merchantId === merchantId);
  const merchantReviews = store.qualityReviews
    .filter((q) => q.merchantId === merchantId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const merchantSupplies = store.supplies.filter((s) => s.merchantId === merchantId);

  if (merchantOrders.length === 0 && merchantReviews.length === 0) {
    return res.status(404).json({ error: "供应商画像不存在，暂无订单或回访记录" });
  }

  const qualityStats = store.getMerchantQualityStats(merchantId, 5);

  const deliveredQty = merchantOrders.reduce((sum, o) => sum + (o.totalQty - o.remainingQty), 0);
  const contractedAmount = merchantOrders.reduce(
    (sum, o) => sum + o.totalQty * o.negotiatedPrice,
    0,
  );
  const deliveredAmount = merchantOrders.reduce(
    (sum, o) => sum + (o.totalQty - o.remainingQty) * o.negotiatedPrice,
    0,
  );

  const avgDiscountStats = merchantOrders.filter(
    (o) => o.initialSupplyPrice && o.initialSupplyPrice > 0,
  );
  const avgFinalDiscount =
    avgDiscountStats.length > 0
      ? Math.round(
          (avgDiscountStats.reduce((s, o) => s + (o.finalDiscount || 1), 0) /
            avgDiscountStats.length) *
            10000,
        ) / 10000
      : 1;

  const sessionRoundsMap = {};
  store.negotiations.forEach((n) => {
    if (n.sessionId) {
      if (!sessionRoundsMap[n.sessionId]) sessionRoundsMap[n.sessionId] = 0;
      sessionRoundsMap[n.sessionId]++;
    }
  });
  const sessionsWithRounds = merchantOrders
    .filter((o) => o.negotiationSessionId && sessionRoundsMap[o.negotiationSessionId])
    .map((o) => sessionRoundsMap[o.negotiationSessionId]);
  const avgNegotiationRounds =
    sessionsWithRounds.length > 0
      ? Math.round(
          (sessionsWithRounds.reduce((a, b) => a + b, 0) / sessionsWithRounds.length) * 100,
        ) / 100
      : 0;

  const categoryStats = {};
  merchantReviews.forEach((r) => {
    if (!categoryStats[r.category]) {
      categoryStats[r.category] = {
        category: r.category,
        count: 0,
        overallSum: 0,
        lossSum: 0,
      };
    }
    categoryStats[r.category].count += 1;
    categoryStats[r.category].overallSum += r.overallScore;
    categoryStats[r.category].lossSum += r.lossRate;
  });
  const categoryBreakdown = Object.values(categoryStats).map((c) => ({
    category: c.category,
    reviewCount: c.count,
    avgOverallScore: c.count > 0 ? Math.round((c.overallSum / c.count) * 100) / 100 : 0,
    avgLossRate: c.count > 0 ? Math.round((c.lossSum / c.count) * 10000) / 10000 : 0,
  }));

  const rectificationStats = {
    total: merchantReviews.filter((r) => r.rectificationId).length,
    rate:
      merchantReviews.length > 0
        ? Math.round(
            (merchantReviews.filter((r) => r.rectificationId).length /
              merchantReviews.length) *
              10000,
          ) / 100
        : 0,
  };

  const popularityScore = store.calcPopularityScore({
    deliveredAmount,
    avgOverallScore: qualityStats ? qualityStats.avgOverallScore : null,
    avgDiscount: avgFinalDiscount,
  });

  res.json({
    merchantId,
    merchantName: merchantReviews.length > 0
      ? merchantReviews[0].merchantName
      : merchantSupplies.length > 0
        ? merchantSupplies[0].merchantName
        : merchantOrders[0].merchantName,
    basics: {
      totalOrders: merchantOrders.length,
      totalDeliveredQty: deliveredQty,
      contractedAmount: Math.round(contractedAmount * 100) / 100,
      deliveredAmount: Math.round(deliveredAmount * 100) / 100,
      activeSupplies: merchantSupplies.filter((s) => s.status === "active").length,
      avgFinalDiscount,
      avgFinalDiscountPct: Math.round((1 - avgFinalDiscount) * 10000) / 100,
      avgNegotiationRounds,
    },
    quality: qualityStats || {
      reviewCount: 0,
      avgOverallScore: 0,
      avgLossRate: 0,
      consecutiveHighLossCount: 0,
      highLossRisk: false,
    },
    categoryBreakdown,
    rectificationStats,
    popularityScore,
    risk: qualityStats && qualityStats.highLossRisk
      ? {
          level: "high",
          alert: `该供应商最近 ${qualityStats.consecutiveHighLossCount} 批损耗率连续高于8%，撮合时需留意`,
          consecutiveHighLossCount: qualityStats.consecutiveHighLossCount,
          recentLossRates: qualityStats.recentLossRates,
        }
      : {
          level: qualityStats && qualityStats.consecutiveHighLossCount > 0 ? "watch" : "normal",
          consecutiveHighLossCount: qualityStats ? qualityStats.consecutiveHighLossCount : 0,
        },
    recentReviews: merchantReviews.slice(0, 10).map((r) => ({
      reviewId: r.id,
      orderId: r.orderId,
      category: r.category,
      overallScore: r.overallScore,
      lossRate: r.lossRate,
      status: r.status,
      problemDescription: r.problemDescription,
      rectified: !!r.rectificationId,
      date: r.createdAt.slice(0, 10),
    })),
  });
});

module.exports = router;
