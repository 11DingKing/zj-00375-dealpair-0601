const app = require("./app");

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`鲜果产销订单撮合服务 DealPair 已启动`);
  console.log(`http://localhost:${PORT}`);
  console.log(`接口文档: http://localhost:${PORT}/`);
});
