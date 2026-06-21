# 数量流转说明

## 一、核心概念定义

### 1.1 数量字段概览

| 字段 | 所在实体 | 含义 | 计算方式 |
|------|---------|------|---------|
| `availableQty` | Supply（货源） | **可供量** - 货源中还未被锁定的可售数量 | 发布时设定，随锁定/退货变化 |
| `lockedQty` | Supply（货源） | **锁定量** - 已被订单锁定、不能再出售给其他采购商的数量 | 随锁定/交货变化 |
| `quantity` | Demand（采购意向） | **需求量** - 采购商想要采购的数量 | 采购商发布时设定 |
| `quantity` | Negotiation（议价轮次） | **意向成交量** - 该轮议价中提出的交易数量 | 议价双方报价时设定 |
| `finalQty` | NegotiationSession（议价会话） | **最终成交量** - 议价达成一致的数量 | 议价成交时记录 |
| `totalQty` | Order（订单） | **成交量** - 订单确认的总交易数量 | 订单创建时 = 实际锁定量 |
| `remainingQty` | Order（订单） | **剩余待交付量** - 订单中还未交货的数量 | 随交货/退货变化 |
| `batchQty` | Delivery（交货批次） | **批次交付量** - 本次交货的数量 | 交货时设定 |
| `deliveredQty` | （派生） | **已交付量** - 订单中已交货的总量 | `totalQty - remainingQty` |

---

## 二、各阶段数量流转详解

### 2.1 货源发布阶段

**代码位置**：
- 接口：[supply.js#L23-L62](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/supply.js#L23-L62)
- 核心函数：[createSupply()](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L23-L47)

**数据结构**：
```javascript
{
  id: uuid(),
  availableQty: 8000,  // 商户填写的可供销售总量
  lockedQty: 0,        // 初始无锁定
  status: "active"
}
```

**数量来源**：
- `availableQty` = 商户发布货源时填写的数量
- `lockedQty` = 0（初始值）

**后续变化时机**：
- 可修改：[supply.js#L64-L77](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/supply.js#L64-L77) 支持修改 `price` 和 `availableQty`
- 可关闭：[supply.js#L79-L84](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/supply.js#L79-L84) 将 `status` 设为 `"closed"`

---

### 2.2 采购意向阶段

**代码位置**：
- 接口：[demand.js#L22-L61](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/demand.js#L22-L61)
- 核心函数：[createDemand()](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L49-L72)

**数据结构**：
```javascript
{
  id: uuid(),
  quantity: 5000,  // 采购商想要采购的数量
  status: "active"
}
```

**数量来源**：
- `quantity` = 采购商发布需求时填写的数量

**关键逻辑**：
- 仅记录采购商的**需求数量**，**不影响**货源的 `availableQty`
- 撮合匹配时计算：`possibleQty = min(demand.quantity, supply.availableQty)`
  - 代码位置：[match.js#L47](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L47) 和 [match.js#L117](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L117)

---

### 2.3 议价阶段

**代码位置**：
- 发起议价：[match.js#L213-L332](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L213-L332)
- 议价回应：[order.js#L267-L456](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L267-L456)
- 核心函数：[createNegotiation()](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L154-L184)

**每轮议价数据结构**：
```javascript
{
  sessionId: "...",
  round: 1,
  proposedBy: "merchant",
  proposedPrice: 4.5,
  quantity: 5000,      // 该轮报价对应的意向成交量
  status: "pending"    // pending / countered / accepted / rejected
}
```

**议价会话数据结构**：
```javascript
{
  id: uuid(),
  finalPrice: 4.35,  // 最终成交价
  finalQty: 5000,    // 最终成交量（议价达成一致的数量）
  status: "in_progress" // in_progress / completed / cancelled
}
```

**数量校验**（发起议价时）[match.js#L260-L265](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L260-L265)：
```javascript
if (quantity > supply.availableQty) {
  return res.status(400).json({
    error: `可供量不足: 货源可供 ${supply.availableQty}，请求 ${quantity}`
  });
}
```

**关键特性**：
- 议价阶段**不实际锁定**货源数量，仅做前置校验
- 每轮议价可以调整意向成交数量（`quantity` 字段）
- 议价会话会记录 `finalQty` 作为最终达成的数量
- 还可以对已创建的订单继续议价：[order.js#L195-L265](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L195-L265)

---

### 2.4 订单生成（数量锁定）

**代码位置**：
- 直接创建订单：[match.js#L403-L508](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L403-L508)
- 议价接受生成订单：[order.js#L312-L382](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L312-L382)
- 核心函数：[lockSupplyForOrder()](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L413-L428)

**核心锁定逻辑** [store.js#L413-L428](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L413-L428)：
```javascript
function lockSupplyForOrder(supplyId, qty) {
  const supply = supplies.find(s => s.id === supplyId);
  if (!supply) return { success: false, error: "货源不存在" };
  if (qty > supply.availableQty) {
    return {
      success: false,
      error: `可供量不足: 货源可供 ${supply.availableQty}，请求 ${qty}`
    };
  }
  const actualQty = Math.min(qty, supply.availableQty);
  supply.availableQty -= actualQty;  // 可供量减少
  supply.lockedQty += actualQty;     // 锁定量增加
  if (supply.availableQty === 0) supply.status = "closed";
  return { success: true, supply, actualQty };
}
```

**订单数据结构** [store.js#L74-L117](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L74-L117)：
```javascript
{
  id: uuid(),
  supplyId: "...",
  demandId: "...",
  totalQty: 5000,        // 成交量 = 锁定的数量
  remainingQty: 5000,    // 剩余待交付量 = 成交量（初始）
  negotiatedPrice: 4.35,
  status: "pending_confirm"
}
```

**锁定时机**有两处：
1. **直接创建订单** `POST /match/create-order` [match.js#L428](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L428)
2. **议价接受时** `POST /orders/sessions/:sessionId/respond` (action=accept) [order.js#L332](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L332)

**关键逻辑**：
- 锁定时 `availableQty` → `lockedQty` 的转移是**原子操作**
- `actualQty = min(requestedQty, availableQty)`，确保不会超卖
- 订单 `totalQty` = `actualQty`（实际锁定量）
- 需求 `status` 设为 `"closed"` [match.js#L434](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L434)

---

### 2.5 分批交货阶段

**代码位置**：
- 交货接口：[order.js#L515-L562](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L515-L562)
- 核心函数：[createDelivery()](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L186-L197)

**交货核心逻辑** [order.js#L543-L559](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L543-L559)：
```javascript
// 从货源锁定量中扣除
if (supply) {
  supply.lockedQty -= batchQty;
}

// 创建交货记录
const delivery = store.createDelivery({
  orderId: order.id,
  batchQty,
  deliveryDate: deliveryDate || store.now().slice(0, 10),
});

// 更新订单剩余量
order.remainingQty -= batchQty;
if (order.remainingQty === 0) {
  order.status = "completed";    // 全部交付完成
} else {
  order.status = "partial_delivery";
}
order.updatedAt = store.now();
```

**交货批次数据结构**：
```javascript
{
  id: uuid(),
  orderId: "...",
  batchQty: 3000,  // 本次交货数量
  deliveryDate: "2026-07-01",
  status: "pending"  // pending / received
}
```

**交货校验** [order.js#L527-L541](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L527-L541)：
```javascript
// 校验1：不能超过订单剩余量
if (batchQty > order.remainingQty) {
  return res.status(400).json({
    error: `交货量超出剩余待交量: 剩余 ${order.remainingQty}，请求 ${batchQty}`
  });
}

// 校验2：不能超过货源锁定量
if (supply && batchQty > supply.lockedQty) {
  return res.status(400).json({
    error: `货源锁定量不足: 锁定 ${supply.lockedQty}，请求 ${batchQty}`
  });
}
```

**关键逻辑**：
- 交货时 `lockedQty` 直接**扣除**（不再转回 `availableQty`）
- `remainingQty` 随着交货逐步减少
- 已交付量 = `totalQty - remainingQty`（派生字段，不存储）
- 签收接口：[order.js#L564-L578](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L564-L578) 仅更新 `delivery.status = "received"`，不影响数量

---

### 2.6 订单取消（数量回滚）

**代码位置**：
- 状态更新接口：[order.js#L127-L174](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L127-L174)

**取消回滚逻辑** [order.js#L153-L169](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L153-L169)：
```javascript
if (status === "cancelled") {
  const supply = store.supplies.find(s => s.id === order.supplyId);
  if (supply) {
    supply.lockedQty -= order.remainingQty;  // 锁定量减少
    supply.availableQty += order.remainingQty;  // 可供量恢复
    if (supply.status === "closed") supply.status = "active";
  }
  // 同时取消关联的议价会话
  if (order.negotiationSessionId) {
    const session = store.negotiationSessions.find(
      ns => ns.id === order.negotiationSessionId
    );
    if (session && session.status !== "completed") {
      session.status = "cancelled";
      session.closedAt = store.now();
    }
  }
}
```

**关键逻辑**：
- 只回滚 `remainingQty`（未交付部分）
- 已交付部分（`totalQty - remainingQty`）不再回滚
- 议价会话取消也会触发同样的回滚逻辑：[order.js#L458-L513](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L458-L513)

---

### 2.7 退货处理

**代码位置**：
- 退货接口：[order.js#L700-L738](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L700-L738)

**退货核心逻辑** [order.js#L712-L730](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L712-L730)：
```javascript
const deliveredQty = order.totalQty - order.remainingQty;
if (qty > deliveredQty) {
  return res.status(400).json({
    error: `退货量超出已交付量: 已交付 ${deliveredQty}，请求 ${qty}`
  });
}

if (supply) {
  supply.availableQty += qty;  // 退回可供量
  if (supply.status === "closed") supply.status = "active";
}

order.remainingQty += qty;     // 增加剩余待交付量
if (order.status === "completed") {
  order.status = "partial_delivery";
}
order.updatedAt = store.now();
```

**关键逻辑**：
- 退货时数量回到 `availableQty`（不是 `lockedQty`）
- `remainingQty` 增加，相当于"未交付量变多了"
- 订单状态从 `completed` 可能变回 `partial_delivery`

---

### 2.8 统计汇总阶段

**代码位置**：
- 总览统计：[stats.js#L5-L187](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/stats.js#L5-L187)
- 金额统计：[stats.js#L189-L245](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/stats.js#L189-L245)

**已交付量计算**（派生字段）[stats.js#L13-L16](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/stats.js#L13-L16)：
```javascript
const deliveredAmount = activeOrders.reduce((sum, o) => {
  const deliveredQty = o.totalQty - o.remainingQty;
  return sum + deliveredQty * o.negotiatedPrice;
}, 0);
```

**合同成交额** [stats.js#L8-L11](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/stats.js#L8-L11)：
```javascript
const contractedAmount = activeOrders.reduce(
  (sum, o) => sum + o.totalQty * o.negotiatedPrice,
  0
);
```

**按产地统计货源数量** [stats.js#L465-L473](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/stats.js#L465-L473)：
```javascript
store.supplies.forEach(s => {
  if (!supplyByOrigin[s.origin])
    supplyByOrigin[s.origin] = { totalQty: 0, activeQty: 0, lockedQty: 0 };
  supplyByOrigin[s.origin].totalQty += s.availableQty + s.lockedQty;
  supplyByOrigin[s.origin].lockedQty += s.lockedQty;
  if (s.status === "active")
    supplyByOrigin[s.origin].activeQty += s.availableQty;
});
```

**统计字段关系**：
- 合同金额 = `totalQty * negotiatedPrice`
- 已交付金额 = `(totalQty - remainingQty) * negotiatedPrice`
- 待交付金额 = `remainingQty * negotiatedPrice`
- 节约金额 = `totalQty * (initialSupplyPrice - negotiatedPrice)`

---

## 三、数量关系恒等式

### 3.1 货源侧恒等式

```
货源总量 = availableQty + lockedQty
（创建时总量 = initial availableQty）
```

### 3.2 订单侧恒等式

```
totalQty = remainingQty + deliveredQty
（deliveredQty 是派生值，不存储）
```

### 3.3 跨实体关系

```
订单剩余待交付量 ≤ 货源锁定量
order.remainingQty ≤ supply.lockedQty
```

### 3.4 各操作数量流向表

| 操作 | availableQty（可供量） | lockedQty（锁定量） | totalQty（成交量） | remainingQty（剩余量） |
|------|---------------------|-------------------|--------------------|----------------------|
| 发布货源 | +发布量 | 0 | - | - |
| 锁定货源 | -锁定量 | +锁定量 | +锁定量 | +锁定量 |
| 交货 | - | -批次量 | - | -批次量 |
| 取消订单（未交付部分） | +剩余量 | -剩余量 | - | - |
| 退货（已交付部分） | +退货量 | - | - | +退货量 |

---

## 四、完整流转示例

以 seed 数据中的 **s1 货源（洛川果业 8000斤红富士）** 为例：

```
1. 货源发布
   s1.availableQty = 8000
   s1.lockedQty = 0
   ↓
2. 订单锁定（lockSupplyForOrder(s1.id, 5000)
   s1.availableQty: 8000 - 5000 = 3000
   s1.lockedQty: 0 + 5000 = 5000
   订单 o1.totalQty = 5000
   订单 o1.remainingQty = 5000
   需求 d1.status = "closed"
   ↓
3. 第一批交货（batchQty = 3000）
   s1.lockedQty: 5000 - 3000 = 2000
   o1.remainingQty: 5000 - 3000 = 2000
   o1.status = "partial_delivery"
   已交付量 = 5000 - 2000 = 3000
   ↓
4. （待剩余2000交货后）
   s1.lockedQty: 2000 - 2000 = 0
   o1.remainingQty: 2000 - 2000 = 0
   o1.status = "completed"
   已交付量 = 5000
```

---

## 五、从货源到交货的数量变化图

```mermaid
flowchart TD
    A[货源发布<br>availableQty=8000<br>lockedQty=0] --> B[采购意向发布<br>demand.quantity=5000]
    B --> C[撮合匹配<br>possibleQty=min(8000,5000)=5000]
    C --> D[议价阶段<br>多轮报价 quantity 可调]
    D -->|议价成交| E[订单生成<br>调用 lockSupplyForOrder]
    
    subgraph 数量锁定
        E --> F1[availableQty -= 5000<br>→ 3000]
        E --> F2[lockedQty += 5000<br>→ 5000]
        E --> F3[order.totalQty = 5000]
        E --> F4[order.remainingQty = 5000]
    end
    
    F3 --> G[分批交货]
    
    subgraph 第一批交货 3000
        G --> H1[lockedQty -= 3000<br>→ 2000]
        G --> H2[remainingQty -= 3000<br>→ 2000]
        G --> H3[已交付量 = 3000]
        G --> H4[status = partial_delivery]
    end
    
    H4 --> I[第二批交货 2000]
    
    subgraph 第二批交货 2000
        I --> J1[lockedQty -= 2000<br>→ 0]
        I --> J2[remainingQty -= 2000<br>→ 0]
        I --> J3[已交付量 = 5000]
        I --> J4[status = completed]
    end
    
    J4 --> K[统计汇总<br>deliveredAmount = 5000 × 成交价]
    
    style A fill:#e1f5fe
    style B fill:#f3e5f5
    style C fill:#fff3e0
    style D fill:#e8f5e9
    style E fill:#ffebee
    style G fill:#fffde7
    style F1 fill:#fce4ec
    style F2 fill:#fce4ec
    style F3 fill:#fce4ec
    style F4 fill:#fce4ec
    style H1 fill:#e1bee7
    style H2 fill:#e1bee7
    style H3 fill:#e1bee7
    style H4 fill:#e1bee7
    style J1 fill:#c8e6c9
    style J2 fill:#c8e6c9
    style J3 fill:#c8e6c9
    style J4 fill:#c8e6c9
    style K fill:#bbdefb
```

---

## 六、关键代码位置索引

| 功能模块 | 核心函数/接口 | 代码位置 |
|---------|--------------|---------|
| 货源发布 | `createSupply()` | [store.js#L23-L47](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L23-L47) |
| 采购意向发布 | `createDemand()` | [store.js#L49-L72](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L49-L72) |
| 数量锁定 | `lockSupplyForOrder()` | [store.js#L413-L428](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L413-L428) |
| 订单创建 | `createOrder()` | [store.js#L74-L117](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/store.js#L74-L117) |
| 直接创建订单接口 | `POST /match/create-order` | [match.js#L403-L508](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/match.js#L403-L508) |
| 议价接受接口 | `POST /orders/sessions/:id/respond` | [order.js#L267-L456](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L267-L456) |
| 分批交货接口 | `POST /orders/:id/deliver` | [order.js#L515-L562](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L515-L562) |
| 订单取消 | `PUT /orders/:id/status` | [order.js#L127-L174](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L127-L174) |
| 退货处理 | `POST /orders/:id/return` | [order.js#L700-L738](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/order.js#L700-L738) |
| 统计总览 | `GET /stats/overview` | [stats.js#L5-L187](file:///Users/huangding/Documents/SOLOCODE%203/0618/mbp/zj-00375-dealpair-5/src/routes/stats.js#L5-L187) |
