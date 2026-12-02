# 第 1 周 · 第 3 点：大模型接口基础

> 对应学习路线：《AI前端3个月学习路线.md》→ 第一月 → 第 1 周 → 学习内容 第 3 条
>
> 目标：掌握 OpenAI `chat.completions` 的消息体结构、流式 chunk 结构，并能徒手解析一条流。
>
> 前置：已理解 `ReadableStream` / `getReader()` / `TextDecoder` 的 `{ stream: true }`。

---

## 一、官方文档

| 平台 | 地址 | 说明 |
|---|---|---|
| **DeepSeek（首推）** | https://api-docs.deepseek.com/zh-cn | 中文文档、完全兼容 OpenAI 格式、国内直连（**我的 Key 见下方**） |
| OpenAI · Streaming events | https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events/ | chunk 字段级权威定义 |
| OpenAI · 流式响应指南 | https://developers.openai.com/api/docs/guides/streaming-responses | 各语言的流式示例 |
| 阿里通义百炼 | https://help.aliyun.com/zh/model-studio/ | 兼容 OpenAI，有免费额度 |
| 智谱 GLM | https://docs.bigmodel.cn/ | 兼容 OpenAI |
| 月之暗面 Kimi | https://platform.moonshot.cn/docs | 兼容 OpenAI |

### 我的 DeepSeek API Key

> 本地学习专用，**不要提交到任何 git 仓库**

```
sk-f60ab9618fd9444aa809422001cda608
```

同一份 Key 也保存在 `nestjs-server/.env` 的 `DEEPSEEK_API_KEY` 里。若将来对这个目录执行 `git init`，请先删掉这里的明文，改用 `.env`。

**建议用 DeepSeek 学**：中文、格式和 OpenAI 一致、国内无需代理、有免费额度。学会它等于学会 OpenAI。

---

## 二、请求体结构（必须背下来）

```
POST /chat/completions
```

```json
{
  "model": "deepseek-flash",
  "messages": [
    { "role": "system",    "content": "你是一个简洁的助手" },
    { "role": "user",      "content": "什么是流式输出？" },
    { "role": "assistant", "content": "流式输出是指……" },
    { "role": "user",      "content": "再举个例子" }
  ],
  "stream": true,
  "temperature": 0.7,
  "max_tokens": 1024
}
```

### 关键认知：API 是无状态的

接口不记得上一轮对话。**每次都必须把完整历史重新塞进 `messages` 数组发过去。**

所谓"多轮对话"，就是前端维护消息数组 + 每次全量转发。这是 AI 应用前端最核心的状态管理任务。

### role 的四种取值

| `role` | 含义 | 备注 |
|---|---|---|
| `system` | 系统设定 | 通常放第一条，定义人设、规则、输出格式 |
| `user` | 用户输入 | |
| `assistant` | 模型回复 | 历史轮次必须带上，否则模型"失忆" |
| `tool` | 工具返回结果 | 第二月 Agent 才会用到 |

### 常用参数

| 参数 | 作用 | 常用值 |
|---|---|---|
| `model` | 模型名 | 见下方"2026 年变化" |
| `stream` | 是否流式返回 | `true` |
| `temperature` | 随机性，越高越发散 | 0（稳定）~ 1（发散） |
| `max_tokens` | 单次回复最大长度 | 512 ~ 4096 |
| `top_p` | 核采样，按概率累加截断 | 一般不用改 |
| `stream_options` | `{"include_usage": true}` 时最后一块带 token 用量 | 需要统计时用 |

---

## 三、流式 chunk 结构（本文重点）

`stream: true` 时，响应体**不是 JSON**，而是一条 SSE 文本流：

```
data: {"id":"chatcmpl-1","object":"chat.completion.chunk","created":1699999999,"model":"deepseek-flash","choices":[{"index":0,"delta":{"role":"assistant","content":""},"finish_reason":null}]}

data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"流"},"finish_reason":null}]}

data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"式"},"finish_reason":null}]}

data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}

data: [DONE]
```

### 字段含义

| 字段 | 含义 |
|---|---|
| `id` | 整次请求的所有块**共用同一个 id** |
| `object` | 固定为 `"chat.completion.chunk"` |
| `choices[0].index` | 第几个候选（通常 0） |
| `choices[0].delta.role` | **只有第一块**有，值为 `"assistant"` |
| `choices[0].delta.content` | 增量文本，**真正需要累加的就是它** |
| `choices[0].delta.reasoning_content` | 推理模型的思考过程（R1 类模型才有） |
| `choices[0].finish_reason` | 最后一块才有：`"stop"` 正常结束 / `"length"` 超长截断 |
| `data: [DONE]` | 结束标记，**不是 JSON**，收到就退出循环 |

### 三个结构特征

1. **每条记录以 `data: ` 开头，以空行（`\n\n`）结尾**
2. **第一块只带 `role`，最后一块只带 `finish_reason`**，中间块只有 `content`
3. **`[DONE]` 是纯文本哨兵**，硬 `JSON.parse` 一定报错

---

## 四、前端完整解析链路

这一段把 `TextDecoder`、行缓冲、JSON 解析串起来。

```js
const CHUNK_SEP = '\n\n';

const res = await fetch('/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
});

// 字节流 -> 字符串流 -> reader
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();

let buf = '';

while (true) {
  const { value, done } = await reader.read();
  if (done) break;

  buf += value;                                  // 跨块的半条事件先攒着
  const parts = buf.split(CHUNK_SEP);
  buf = parts.pop();                             // 最后一段可能是半条

  for (const part of parts) {
    const line = part.trim();
    if (!line.startsWith('data:')) continue;     // 跳过注释行、空行

    const payload = line.slice(5).trim();        // 去掉 "data:" 前缀
    if (payload === '[DONE]') return;            // 结束
    if (!payload) continue;

    const json = JSON.parse(payload);
    const delta = json.choices?.[0]?.delta?.content;
    if (delta) text.value += delta;              // 只关心这个
  }
}
```

### 四个必踩的坑

**坑 1：块边界和事件边界不一致**

网络分块是任意切的，一条 `data: {...}` 可能被劈成两块到达。必须用 `buf.split('\n\n')` + `parts.pop()` 保留残段，否则一定解析失败。

**坑 2：`data: [DONE]` 不是 JSON**

直接 `JSON.parse('[DONE]')` 会抛 `SyntaxError`。必须先判断再解析。

**坑 3：空 delta**

首块只有 `role`，末块只有 `finish_reason`，`delta.content` 是 `undefined`。必须用 `if (delta)` 过滤，否则会往页面追加 `"undefined"`。

**坑 4：`\r\n\r\n` 也可能出现**

部分网关（Nginx 中转、某些云厂商）会输出 CRLF。`trim()` 能兼容，但 `split('\n\n')` 对 `\r\n\r\n` 切不干净，稳妥写法是先 `buf = buf.replace(/\r\n/g, '\n')`。

---

## 五、2026 年需要注意的变化

### 1. 模型名已变更，老教程会失效

DeepSeek 的 `deepseek-chat` 与 `deepseek-reasoner` **已于 2026/07/24 弃用**，当前使用：

| 模型名 | 定位 |
|---|---|
| `deepseek-flash` | 快、便宜，日常对话够用 |
| `deepseek-v4-pro` | 能力更强，复杂任务 |

按老博客写 `model: "deepseek-chat"` 会直接报错。

> 这些模型名请以 https://platform.deepseek.com/ 或官方文档当前版本为准——2026 年模型迭代很快，写死了容易过期。

### 2. OpenAI 在推 Responses API，但先学 Chat Completions

OpenAI 现在主推新的 `Responses API`（使用语义化事件流），但它**不兼容国内平台**。

而 **Chat Completions 是事实标准**——DeepSeek、通义、智谱、Kimi、豆包全部照它实现。

**结论**：第 3 点学 Chat Completions，一份代码能跑所有平台。

---

## 六、申请并配置 API Key

### 申请步骤

1. 打开 https://platform.deepseek.com/
2. 手机号注册 / 登录（国内平台通常需要实名认证）
3. 左侧菜单进入「API Keys」
4. 点击「创建 API Key」，命名如 `study-week1`
5. **立刻复制**，格式为 `sk-` 加上一串十六进制字符

Key 只完整显示一次，关闭弹窗后只能看到尾部几位。丢失只能删除重建。

### 存放位置：`.env`，不是 md，不是源码

在 `nestjs-server/` 目录下创建 `.env`：

```
DEEPSEEK_API_KEY=sk-在这里填你的key
```

该目录的 `.gitignore` 已包含 `.env`，不会被提交。

安装依赖并在入口加载：

```bash
cd nestjs-server
npm i dotenv
```

`src/main.ts` 第一行加：

```ts
import 'dotenv/config';
```

代码中读取：

```ts
const apiKey = process.env.DEEPSEEK_API_KEY;
if (!apiKey) throw new Error('缺少 DEEPSEEK_API_KEY，请检查 nestjs-server/.env');
```

### 三条铁律

1. **不写进前端代码** —— 打包后会进入 bundle，任何人 F12 或看 Network 都能拿到
2. **不写进笔记 / md / README** —— 目录一旦 `git init` 并提交，密钥会永久留在提交历史里，删文件也清不掉
3. **不贴到聊天群、issue、论坛** —— 贴出即视为泄露

前端只能请求自己的后端，由后端携带 Key 转发：

```
浏览器 ──→ /api/chat（NestJS）──→ api.deepseek.com
                ↑ Key 只存在这一层
```

### 如果 Key 已经外泄

立即到控制台**删除该 Key 并新建一个**。旧 Key 删除后立刻失效，已产生的调用无法追回，但能止损。

---

## 七、先用 curl 跑通

```bash
curl https://api.deepseek.com/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY" \
  -d '{
    "model": "deepseek-flash",
    "messages": [{"role":"user","content":"用一句话解释什么是流式输出"}],
    "stream": true
  }'
```

会看到 `data: {...}` 一行行往外冒——**这就是浏览器里 `res.body` 要解析的东西**。

先用 curl 看清原始格式，再写前端解析，比直接上代码快很多。

---

## 八、学习深度建议

正确深度（路线里写的"不要陷进去"）：

| 应该掌握 | 不需要 |
|---|---|
| `messages` 数组怎么拼、多轮为什么全量重发 | 背下所有生成参数（`presence_penalty`、`logit_bias` 等） |
| `stream: true` 的含义 | 官方 SDK 的封装细节 |
| `data:` 前缀、`[DONE]` 哨兵、`delta.content` 三个关键点 | 模型训练、微调原理 |
| 能徒手用 `fetch` 解析一条 SSE 流 | 向量库内核、embedding 算法 |

**建议不用官方 SDK，直接用 `fetch`。** 你本来就在练流式读取，SDK 会把这层封装掉，反而看不清本质。

---

## 九、自检清单

学完这一节，应该能不看文档回答：

- [ ] 为什么多轮对话每次都要发完整的 `messages`？
- [ ] `system` / `user` / `assistant` 三种 role 分别放什么？
- [ ] 流式返回的第一块和最后一块，`delta` 里分别有什么？
- [ ] `finish_reason` 是 `"length"` 说明什么？
- [ ] 收到 `data: [DONE]` 之后应该做什么？
- [ ] 为什么不能直接 `JSON.parse` 每一行？
- [ ] 一条 `data: {...}` 被拆成两个网络分块时，怎么处理？
- [ ] 为什么前端不能直接带 API Key 请求模型厂商？

能答出 6 条以上，第 3 点就算过关，可以进入第 4 点（Markdown 渲染）。

---

## 附：下一步衔接

第 3 点学完，第 1 周剩下的都是**展示层**：

| 剩余内容 | 要点 |
|---|---|
| 第 4 点 Markdown 渲染 | `marked` + `DOMPurify`（防 XSS），代码块要能高亮 |
| 第 5 点 对话 UI | 消息气泡、输入框、**停止生成**（`AbortController`） |
| 第 6 点 基础状态 | 会话列表、`loading`、错误提示 |

配套项目「极简流式对话 Demo」的验收标准是：**流式无卡顿（不会整段一次性出来）、断网/报错有友好提示**。
