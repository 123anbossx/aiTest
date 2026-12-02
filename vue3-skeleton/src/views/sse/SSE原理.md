# SSE 原理图解

> 配套代码：`sse.vue`（页面） + `src/utils/sse.js`（连接工具） + 后端 `nestjs-server/src/modules/sse/`

---

## 1. 一句话定义

SSE = **一次普通 HTTP 请求，服务端把响应挂住不关，隔一会儿写一段文本**。
它不是新协议，就是 HTTP；只是响应头声明了 `text/event-stream`，并且**永不主动结束**。

---

## 2. 长连接时序图

```mermaid
sequenceDiagram
    participant C as 浏览器 (EventSource)
    participant S as 服务端

    C->>S: GET /api/sse/connect<br/>Accept: text/event-stream
    S-->>C: 200 OK<br/>Content-Type: text/event-stream
    Note over C,S: 连接建立，响应不关闭（长连接）
    S-->>C: retry: 3000\n\n
    S-->>C: : connected\n\n（注释，客户端忽略）
    S-->>C: id: 1\nevent: delta\ndata: {"delta":"S"}\n\n
    Note over C: 触发 delta 监听器
    S-->>C: id: 2\nevent: delta\ndata: {"delta":"S"}\n\n
    S-->>C: （每隔一会儿继续写……）
    S-->>C: event: done\ndata: [DONE]\n\n
    Note over C,S: 连接仍然保持，可继续等下一次推送
```

对比普通 HTTP：

```mermaid
sequenceDiagram
    participant C as 浏览器
    participant S as 服务端
    Note over C,S: 普通请求（短连接）
    C->>S: GET /api/user
    S-->>C: 200 + 完整 JSON
    Note over S: 响应结束，连接释放
    Note over C,S: SSE（长连接）
    C->>S: GET /api/sse/connect
    S-->>C: 200（头）
    S-->>C: 数据 1
    S-->>C: 数据 2
    S-->>C: 数据 N ……
    Note over S: 一直不 end()，除非主动关闭
```

---

## 3. 报文格式解剖

```
id: 1                       ← 字段行
event: delta                ← 字段行
data: {"delta":"你"}         ← 字段行
                            ← 空行（必须！一个事件到此结束）
```

```
┌─────────────── 一个事件块（以空行 \n\n 结束）───────────────┐
│  id: 1                                                     │
│  event: delta                                              │
│  data: {"delta":"你"}                                       │
│                          ← 这里是空行，少了它浏览器不派发     │
└────────────────────────────────────────────────────────────┘
        ↓ 下一段报文继续追加到同一个响应里
┌────────────────────────────────────────────────────────────┐
│  id: 2                                                     │
│  event: delta                                              │
│  data: {"delta":"好"}                                       │
│                                                            │
└────────────────────────────────────────────────────────────┘
```

### 四个字段

| 字段 | 作用 | 客户端表现 |
| --- | --- | --- |
| `data` | 消息正文，可多行（多行会被拼成一个字符串，用 `\n` 连接） | `event.data` |
| `event` | 自定义事件名 | 触发同名监听器；**没有**这个字段才走 `onmessage` |
| `id` | 事件编号 | `event.lastEventId`，重连时回传给服务端 |
| `retry` | 断线后重连间隔（毫秒） | 只影响重连时机，不触发事件 |

特殊行：

- `:` 开头 = **注释行**（如 `: ping`），客户端完全忽略，常用于**心跳保活**。
- 没有 `data` 的块**不会派发**任何事件。

---

## 4. 单向 vs 双向：SSE 与 WebSocket

```mermaid
graph LR
  subgraph SSE
    A[浏览器] -->|请求一次| B[服务端]
    B -->|持续推送| A
    A -.->|❌ 不能通过这条连接发消息| B
  end
```

```mermaid
graph LR
  subgraph WebSocket
    C[浏览器] <-->|随时双向| D[服务端]
  end
```

| 对比项 | SSE | WebSocket |
| --- | --- | --- |
| 通信方向 | 单向（服务端 → 客户端） | 双向 |
| 协议 | HTTP（复用 80/443） | 独立协议 `ws://` |
| 自动重连 | ✅ 内置 | ❌ 要自己写 |
| 断线续传 | ✅ `Last-Event-ID` | ❌ 自己实现 |
| 数据格式 | 文本（UTF-8） | 文本 / 二进制 |
| 客户端 API | `EventSource` | `WebSocket` |
| 带自定义请求头 | ❌（只能拼 URL 参数） | ✅（握手阶段可以） |
| 适合场景 | 大模型吐字、通知、进度、股价 | 聊天、协同编辑、游戏 |

---

## 5. 自动重连与 Last-Event-ID

```mermaid
sequenceDiagram
    participant C as 浏览器
    participant S as 服务端

    C->>S: GET /api/sse/connect
    S-->>C: id: 1 / data: A
    S-->>C: id: 2 / data: B
    Note over C,S: 网络抖动，连接断开
    Note over C: 等待 retry 指定的时间（默认约 3s）
    C->>S: GET /api/sse/connect<br/>Last-Event-ID: 2
    Note over S: 服务端知道客户端只收到第 2 条
    S-->>C: id: 3 / data: C（补发漏掉的）
    S-->>C: id: 4 / data: D
```

要点：

- 重连是 **EventSource 自己做的**，不用写一行代码。
- 服务端要读请求头 `Last-Event-ID` 才可能补发；不读就只是重新连上。
- `fetch + ReadableStream` 自己实现的流式**没有自动重连**，要自己写。

---

## 6. 本项目的两个接口为什么是分开的

```mermaid
sequenceDiagram
    participant P as 页面 sse.vue
    participant S as 服务端

    Note over P: onMounted → 建立连接（页面进来就做）
    P->>S: GET /api/sse/connect
    S-->>P: 挂住连接，只发心跳，不发业务数据
    Note over P: 用户点「开始推送」按钮
    P->>S: POST /api/sse/start
    S-->>P: {"clients":1,"message":"开始推送"}
    Note over S: 遍历所有在线连接，逐条 res.write
    S-->>P: id:1 event:delta data:...（走的是那条已建立的连接）
    S-->>P: id:2 event:delta data:...
    S-->>P: event:done data:[DONE]
```

**因为 SSE 是单向的**：客户端没法在 SSE 连接上喊"开始"，所以必须配一个普通 HTTP 接口来触发。
这也是 Coze / Dify / 各类 AI 平台的真实做法：**先建流 → 再 POST 提问 → 答案从流里回来**。

---

## 7. 最小可运行代码

服务端（Node / Express）：

```js
res.writeHead(200, {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',     // 关掉 nginx 缓冲
});
res.write('retry: 3000\n\n');
setInterval(() => {
  res.write(`id: ${i++}\nevent: delta\ndata: ${JSON.stringify({ delta: '字' })}\n\n`);
}, 60);
```

客户端：

```js
const es = new EventSource('/api/sse/connect');
es.addEventListener('delta', (e) => { text.value += JSON.parse(e.data).delta; });
es.addEventListener('done', () => { /* 一轮结束 */ });
// 页面卸载一定要关，否则会一直重连
onBeforeUnmount(() => es.close());
```

---

## 8. 常见坑

| 现象 | 原因 / 解法 |
| --- | --- |
| 浏览器一直不触发事件 | 报文**没有以空行 `\n\n` 结尾** |
| 内容一次性全出来 | 中间层缓冲了：nginx 加 `X-Accel-Buffering: no` 或关 `proxy_buffering` |
| 推完 `done` 后又重播一遍 | 服务端 `res.end()` 后浏览器认为断线 → 自动重连；客户端收到 done 要 `es.close()`，或服务端不要 `end()` |
| 想带 token | EventSource 不能设请求头，只能拼 URL 参数；或改用 `fetch + ReadableStream` |
| 本地代理不流式 | Vite 代理本身支持流式；生产环境要 Nginx / 部署平台自己转发 |
| 中文/emoji 被切坏 | 用 `Array.from(text)` 切分，别用 `split('')` |
