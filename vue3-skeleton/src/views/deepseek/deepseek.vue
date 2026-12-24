<template>
  <section class="deepseek">
    <!-- 顶部操作栏 -->
    <header class="deepseek__header">
      <h1 class="deepseek__title">DeepSeek 流式对话</h1>

      <div class="deepseek__toolbar">
        <!-- 调试开关：开启后请求走后端的模拟异常分支 -->
        <label
          class="deepseek__debug"
          :class="{ 'deepseek__debug--on': debugError }"
          title="开启后后端不调用真实模型，直接返回一段中途断掉的假流"
        >
          <input v-model="debugError" type="checkbox" />
          <span>模拟异常</span>
        </label>

        <!-- 只在开启调试时出现：两种异常模式的前端表现完全不同，方便逐个验证 -->
        <select v-if="debugError" v-model="simulateMode" class="deepseek__mode" :disabled="loading">
          <option value="mid-error">中途断连</option>
          <option value="mid-truncate">静默截断</option>
        </select>

        <button
          class="deepseek__clear"
          type="button"
          :disabled="loading || !messages.length"
          @click="clearContext"
        >
          清空上下文
        </button>
      </div>
    </header>

    <!-- 消息区 -->
    <div ref="scrollRef" class="deepseek__chat">
      <p v-if="!visibleMessages.length" class="deepseek__empty">
        开始你的第一次提问吧
      </p>

      <article
        v-for="(msg, index) in visibleMessages"
        :key="index"
        class="message"
        :class="`message--${msg.role}`"
      >
        <div class="message__avatar">
          {{ msg.role === ROLE.USER ? '我' : 'AI' }}
        </div>

        <div class="message__body">
          <!-- 思考过程 -->
          <div v-if="msg.reasoning" class="message__reasoning">
            <p class="message__reasoning-title">思考过程</p>
            <pre class="message__reasoning-text">{{ msg.reasoning }}</pre>
          </div>

          <!-- 附件回显：图片走缩略图，其余走文件卡片，只读不显示删除按钮 -->
          <div v-if="msg.files && msg.files.length" class="message__files">
            <component
              :is="item.isImage ? ImagePreview : FilePreview"
              v-for="item in msg.files"
              :key="item.id"
              v-bind="previewProps(item)"
              :closable="false"
            />
          </div>

          <!-- 正文气泡：助手回答用智能界面（IUI 标记）渲染，用户消息保持纯文本 -->
          <div class="message__bubble">
            <template v-if="msg.role === ROLE.ASSISTANT">
              <IntelligentUI
                v-if="msg.text"
                :source="msg.text"
                :streaming="!!msg.pending"
                :on-action="handleUiAction"
              />
              <span v-else-if="msg.pending" class="message__typing">
                <span>正在思考</span>
                <span
                  v-for="n in 3"
                  :key="n"
                  class="message__typing-dot"
                  :style="{ animationDelay: `${(n - 1) * 0.2}s` }"
                  >.</span
                >
              </span>
            </template>
            <template v-else>{{ msg.text }}</template>
          </div>

          <p v-if="msg.stopped" class="message__stopped">已停止生成</p>

          <!-- token 用量：输入 / 输出 / 合计 -->
          <p v-if="msg.usage" class="message__usage">
            输入 {{ msg.usage.prompt_tokens }} · 输出
            {{ msg.usage.completion_tokens }} · 共
            {{ msg.usage.total_tokens }} tokens
          </p>
        </div>
      </article>
    </div>

    <!-- 输入区 -->
    <div class="deepseek__composer">
      <!-- 待发送附件：图片走缩略图，其余走文件卡片，由文件 type 决定 -->
      <div v-if="attachments.length" class="deepseek__attachments">
        <component
          :is="item.isImage ? ImagePreview : FilePreview"
          v-for="item in attachments"
          :key="item.id"
          v-bind="previewProps(item)"
          @remove="removeAttachment(item)"
        />
      </div>

      <div class="deepseek__form">
        <button
          class="deepseek__attach"
          type="button"
          title="选择图片或文件"
          :disabled="loading"
          @click="openFilePicker"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2ZM7 7.5a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0ZM5 18l4.5-4.5 3 3L16 12l4 6H5Z"
            />
          </svg>
        </button>

        <textarea
          v-model="input"
          class="deepseek__input"
          rows="2"
          placeholder="输入你的问题，Enter 发送，Shift + Enter 换行"
          :disabled="loading"
          @keydown.enter.exact.prevent="getDeepSeek"
        ></textarea>

        <div class="deepseek__actions">
          <button
            class="deepseek__btn deepseek__btn--stop"
            type="button"
            :disabled="!loading"
            @click="stopGenerate"
          >
            停止
          </button>
          <button
            class="deepseek__btn deepseek__btn--send"
            type="button"
            :disabled="loading || !input.trim()"
            @click="getDeepSeek"
          >
            {{ loading ? '生成中…' : '发送' }}
          </button>
        </div>
      </div>

      <!-- 原生文件选择框不可见，靠上面的按钮触发；必须留在 DOM 里，不能用 v-if -->
      <input
        ref="fileInputRef"
        class="deepseek__file"
        type="file"
        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.json,.zip,.rar"
        multiple
        hidden
        @change="handlePickImage"
      />
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { IntelligentUI } from '@open-intelligent-ui/vue';
import '@open-intelligent-ui/vue/styles.css';
import { buildSystemPrompt } from '@open-intelligent-ui/core/prompt';
import ImagePreview from '@/components/ImagePreview.vue';
import FilePreview from '@/components/FilePreview.vue';
import {toolHandlers,toolSchema} from './fun.js'

/**
 * OpenAI 兼容接口的 role 枚举（DeepSeek / OpenAI 通用）
 * 接口是无状态的，模型全靠这个字段分清每句话是谁说的：
 * 同一条对话，用户说的话是 user，模型自己说过的话是 assistant。
 */
const ROLE = {
  // 系统提示：设定人设、语气、格式约束，一般放 messages 第一条
  // 它只参与请求，不该在聊天区渲染成气泡
  SYSTEM: 'system',
  // 用户：用户输入的问题
  USER: 'user',
  // 助手：模型的历史回答。多轮对话必须回传，否则模型「失忆」
  ASSISTANT: 'assistant',
  // 工具：Function Calling 时工具返回的结果，普通对话用不到
  TOOL: 'tool',
};
// 智能界面（Intelligent UI）的系统提示词：教模型用 IUI 标记语言写可交互界面。
// 长文本只在模块加载时生成一次，每轮请求作为第一条 system 消息带给模型
const UI_SYSTEM_PROMPT = buildSystemPrompt({
  instructions:
    '你是 DeepSeek 助手。始终使用用户所用的语言回答（默认简体中文）。普通回答直接用 Markdown；需要对比、计算、选择或填写时，按上面的 IUI 标记语言输出界面。',
});
// 调试开关：打开后让后端返回「半途断掉」的假流，用于验证异常处理
// 也可以用 URL 指定模式：?simulate=mid-truncate（默认 mid-error）
const SIMULATE_MODES = ['mid-error', 'mid-truncate'];
const urlSimulate = new URLSearchParams(location.search).get('simulate');
// 非法值不能直接塞给下拉框，否则会渲染成空白，所以先校验再回落到默认值
const simulateMode = ref(SIMULATE_MODES.includes(urlSimulate) ? urlSimulate : 'mid-error');
const debugError = ref(SIMULATE_MODES.includes(urlSimulate));
// 当前启用的工具清单，原样传给接口的 tools 字段；模型靠它决定能调用哪些工具
const globalTools = ref(toolSchema);
// requestAnimationFrame 的句柄，null 表示渲染循环还没跑
let rafId = null;
// 输入框内容（v-model）
const input = ref('');
// 是否正在请求中：用来禁用发送按钮、避免同一时间发两次
const loading = ref(false);
// 思考过程文本：流式累加，每帧由 syncToLastMessage 同步到消息的 reasoning 字段
const reasoning = ref('');
// 回答正文：流式累加，每帧由 syncToLastMessage 同步到消息的 content / text
const reply = ref('');
// 最近一次请求的 token 合计（来自流里的 usage）
let total_tokens = ref(0);
// 本轮工具调用的拼装结果：index → { id, name, arguments }
// 流式下 tool_calls 按 index 分组、arguments 分片累加，拼完整后由 runToolCalls 执行
let toolsResult = ref(new Map());
// 对话消息列表：既是界面渲染的数据源，也是重建请求历史的数据源
// 单条结构：{ role, content, text, files, reasoning, pending, stopped, usage, tool_calls?, tool_call_id? }
// role 同时承担两件事：传给接口的说话人标识、决定气泡在左侧还是右侧
const messages = ref([]);

// 界面上只渲染「用户消息」和「最终回答」：
// 带 tool_calls 的 assistant 消息和 tool 结果消息只用于回传给模型，不显示
const visibleMessages = computed(() =>
  messages.value.filter((msg) => msg.role !== ROLE.TOOL && !msg.tool_calls?.length)
);

// 找最后一条助手消息。循环里工具消息会插到末尾，不能直接取 messages 最后一项
function lastAssistant() {
  for (let i = messages.value.length - 1; i >= 0; i -= 1) {
    if (messages.value[i].role === ROLE.ASSISTANT) return messages.value[i];
  }
  return null;
}
// 待发送的附件，按 type 决定用图片缩略图还是文件卡片展示
const attachments = ref([]);
// 聊天区滚动容器的 ref，用于自动滚到底部
const scrollRef = ref(null);
// 隐藏的原生文件框，只用来承接「选择文件」的结果
const fileInputRef = ref(null);
// 本轮请求的 AbortController：用户点「停止」时 abort，同时把 signal 传给 fetch
let controller = null;

// ---------------------------- 渲染辅助 ----------------------------

// 两种预览组件的 props 不同，统一在这里换算，模板里只写一次
function previewProps(item) {
  return item.isImage
    ? { src: item.url, name: item.name }
    : { name: item.name, size: item.size };
}

// 把流式累加的 reasoning / reply 同步到最后一条助手消息上，
// 这样解析逻辑继续只维护这两个 ref，展示层通过消息列表渲染
function syncToLastMessage() {
  const last = lastAssistant();
  if (!last) return;
  last.reasoning = reasoning.value;
  last.content = reply.value;
  // text 是纯文本，专门给 MarkdownRenderer 用（content 可能是多模态数组）
  last.text = reply.value;
}
// 启动渲染循环：每帧把流式累加的 reasoning / reply 同步到消息并跟随滚动。
// 不直接在每个 chunk 里改 messages，是为了避免几十个 chunk 触发几十次渲染
function startRenderLoop() {
  if (rafId !== null) return;
  const tick = () => {
    syncToLastMessage();   // 主动读最新值，值没变就自然短路
    scrollToBottom();
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}
// 停止渲染循环，并把最后一帧的数据 flush 一次，避免最后一块内容丢在原 ref 里
function stopRenderLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  // 停止前 flush 一次，最后一帧的数据不能丢
  syncToLastMessage();
}
// 跟随滚动：只在用户本来就贴着底部时才拉下来
// force=true 用于发送新消息等必须看到最新内容的场景
async function scrollToBottom(force = false) {
  const el = scrollRef.value;
  if (!el) return;
  // 读 scrollHeight 会触发重排，所以先判断「是否真的需要滚」，避免每帧都强制布局
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
  if (!force && distance > 80) return;
  await nextTick();
  el.scrollTop = el.scrollHeight;
}

// ---------------------------- 附件处理 ----------------------------

// 打开系统文件选择框。文件选择必须由用户手势触发，所以不能直接弹，只能代理到隐藏的 input
function openFilePicker() {
  fileInputRef.value?.click();
}

function handlePickImage(event) {
  // 先转成数组：清空 value 之后 FileList 会失效，不能等异步再读
  const files = Array.from(event.target.files || []);
  event.target.value = '';

  files.forEach((file) => {
    const isImage = file.type.startsWith('image/');
    attachments.value.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      name: file.name,
      size: file.size,
      mime: file.type,
      isImage,
      // 只有图片需要本地预览；blob: URL 必须成对 revoke，否则内存一直涨
      url: isImage ? URL.createObjectURL(file) : '',
    });
  });
}

function removeAttachment(target) {
  if (target.url) URL.revokeObjectURL(target.url);
  attachments.value = attachments.value.filter((item) => item.id !== target.id);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// 组装本轮提问的 content：纯文字直接给字符串，带图片时给多模态数组
async function buildContent(contentText) {
  const images = attachments.value.filter((item) => item.isImage);
  if (!images.length) return contentText;

  const contentArr = [];
  if (contentText) {
    contentArr.push({ type: 'text', text: contentText });
  }

  const base64List = await Promise.all(
    images.map((item) => fileToBase64(item.file))
  );
  base64List.forEach((url) => {
    contentArr.push({ type: 'image_url', image_url: { url } });
  });

  return contentArr;
}

// ---------------------------- 会话控制 ----------------------------

// 清空上下文：消息列表与流式缓冲一起重置，下一轮请求不再携带任何历史
// 生成过程中禁止清空，避免正在写入的流和空列表互相打架
function clearContext() {
  if (loading.value) return;
  // 消息里还引用着缩略图的 blob URL，清空列表前统一释放，否则内存不回收
  messages.value.forEach((msg) => {
    (msg.files || []).forEach((item) => {
      if (item.url) URL.revokeObjectURL(item.url);
    });
  });
  messages.value = [];
  reasoning.value = '';
  reply.value = '';
  input.value = '';
}

// 停止生成：只负责掐断请求，收尾（loading、pending）统一交给 finally
// abort 后浏览器会关连接，后端 res.on('close') 会跟着 destroy 上游，停止计费
function stopGenerate() {
  controller?.abort();
}

// ---------------------------- 流式请求 ----------------------------

// 读取 SSE 流并逐段累加到 reasoning / reply
async function readStream(res) {
  if (!res.body) throw new Error('当前环境不支持流式响应');

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';

    for (const part of parts) {
      // 判断和切分统一用 trim 后的 line：part 若带前导空白（如 \n\n\n 产生的空段），
      // 直接按固定偏移切片会剥不干净 data: 前缀
      const line = part.trim();
      if (!line.startsWith('data:')) continue;

      const payload = line.slice(5).trim();
      if (!payload) continue;
      if (payload === '[DONE]') return;
      const payloadJson = JSON.parse(payload)
      const choice = payloadJson.choices?.[0];
     const usage = payloadJson.usage;
      const delta = choice?.delta;
      if (delta?.reasoning_content) {
        reasoning.value += delta.reasoning_content;
      }
      if (delta?.content) {
        reply.value += delta.content;
      }
      if(delta.tool_calls){
        console.log('delta.tool_calls',delta.tool_calls)
         // 解析调用工具
         dealToolCalls(delta.tool_calls)
      }
      if (usage) {
        total_tokens.value = usage.total_tokens;
        // 挂在消息上而不是只留全局值，这样历史消息也能各自显示用量
        const lastMsg = lastAssistant();
        if (lastMsg) {
          lastMsg.usage = usage;
        }
      }
    }
  }

  // 收尾 flush：把解码器内部残留的不完整字节吐出来
  // 正常结束时返回空字符串，无副作用；流被中途打断时能避免尾部字符静默丢失
  buf += decoder.decode();
}
// 解析工具连
function dealToolCalls(toolCalls) {
    let toolResultmap = toolsResult.value
    // console.log('toolCalls',toolCalls)
    for (const toolCall of toolCalls) {
           let toolItem = toolResultmap.get(toolCall.index)
           if(toolItem){
                if(!toolItem.name && toolCall.function?.name){
                    toolItem.name = toolCall.function.name
                }
                toolItem.arguments = toolItem.arguments + (toolCall.function?.arguments ?? '')
           }else{
             let toolItem = {
                name:toolCall.function?.name??'',
                arguments:toolCall.function?.arguments??'',
                id:toolCall.id??'', 
             }
             toolResultmap.set(toolCall.index,toolItem)
           }
          //  toolItem.result = toolCall.result
          //  toolItem.status = toolCall.status
    }

}

// 发送一次请求并读流。
// toolChoice 控制模型是否必须调用工具：'required' 强制调用（调试用），'auto' 由模型自己判断
async function sendChat(history, toolChoice) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    signal: controller.signal,
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: history,
      stream: true,
      ...(debugError.value ? { simulate: simulateMode.value } : {}),
      stream_options: { include_usage: true },
      max_tokens: 8192,
      temperature: 0.7,
      top_p: 0.9,
      presence_penalty: 0.6,
      frequency_penalty: 0.4,
      tools: globalTools.value,
      tool_choice: toolChoice,
    }),
  });

  if (!res.ok) {
    throw new Error(`[请求失败 ${res.status}]\n${await res.text()}`);
  }

  await readStream(res);
}

// 执行本轮收集到的工具调用，返回要追加到消息历史里的内容：
// 一条 assistant(tool_calls) + 每个调用各一条 tool 结果消息
function runToolCalls() {
  const calls = [];
  const toolMessages = [];

  for (const item of toolsResult.value.values()) {
    // 回传给模型的 tool_calls 必须保持协议格式，arguments 用原始字符串，不要传 parse 后的对象
    calls.push({
      id: item.id,
      type: 'function',
      function: { name: item.name, arguments: item.arguments },
    });

    let result;
    try {
      const args = JSON.parse(item.arguments || '{}');
      const handler = toolHandlers[item.name];
      if (!handler) throw new Error(`没有名为 ${item.name} 的工具`);

      // 按 schema 里声明的参数顺序取值再展开，不依赖 JSON 的 key 顺序
      const schema = toolSchema.find((t) => t.function.name === item.name);
      const keys = schema
        ? Object.keys(schema.function.parameters.properties)
        : Object.keys(args);
      result = String(handler(...keys.map((k) => args[k])));
    } catch (e) {
      // 工具失败不中断流程，把错误作为结果回传给模型，让它自己决定怎么回答
      result = `工具执行失败：${e instanceof Error ? e.message : String(e)}`;
    }

    toolMessages.push({
      role: 'tool',
      tool_call_id: item.id,
      content: result,
    });
  }

  return [
    { role: 'assistant', content: '', tool_calls: calls },
    ...toolMessages,
  ];
}

// 界面里的 send()（点按钮、拖滑块后提交）回调：
// 把读者决定和当时的界面状态拼成上下文，作为新一轮用户提问发给模型
function handleUiAction(action) {
  if (action?.type !== 'send') return undefined;

  const text = action.text || '';
  const content = `${text}\n\n<context>${JSON.stringify({
    data: action.data,
    state: action.state || {},
  })}</context>`;
  getDeepSeek(null, { text, content });
  return undefined;
}

async function getDeepSeek(event, uiAction) {
  // 输入法组合中按 Enter 是选词，不是发送
  if (event?.isComposing) return;

  // 界面回调触发时直接使用传入的文本与 content；普通提问读输入框
  const contentText = uiAction ? uiAction.text : input.value.trim();
  if (!contentText || loading.value) return;

  controller = new AbortController();
  // 每轮新请求前清空上一轮的工具调用收集结果：
  // 否则旧数据会残留，index 相同时还会把新碎片拼到旧参数后面
  toolsResult.value = new Map();
  const content = uiAction ? uiAction.content : await buildContent(contentText);

  // 先把本轮提问与占位的助手消息入列，再清空输入框
  // content 给接口（带附件时是数组），text 给界面渲染，files 用于气泡里回显附件
  messages.value.push({
    role: ROLE.USER,
    content,
    text: contentText,
    files: attachments.value.slice(),
    reasoning: '',
    pending: false,
    stopped: false,
  });
  messages.value.push({
    role: ROLE.ASSISTANT,
    content: '',
    text: '',
    files: [],
    reasoning: '',
    pending: true,
    stopped: false,
  });

  // 界面回调触发的新一轮没有经过输入框，保留用户正在写的草稿和待发附件
  if (!uiAction) {
    input.value = '';
    // 只清空待发送列表；blob URL 不能 revoke，气泡里还要用它显示缩略图
    attachments.value = [];
  }

  loading.value = true;
  reasoning.value = '';
  reply.value = '';
  // 刚发出消息，强制滚到底，让用户看到自己的提问
  scrollToBottom(true);
  startRenderLoop()
  // 组装上下文：system 教会模型输出 IUI 标记，pending 的占位消息不参与；
  // tool_calls / tool_call_id 要原样带上，否则模型看不到上一轮的工具调用记录
  const history = [
    { role: ROLE.SYSTEM, content: UI_SYSTEM_PROMPT },
    ...messages.value
      .filter((msg) => !msg.pending)
      .map((msg) => {
        const item = { role: msg.role, content: msg.content || '' };
        if (msg.tool_calls?.length) item.tool_calls = msg.tool_calls;
        if (msg.tool_call_id) item.tool_call_id = msg.tool_call_id;
        return item;
      }),
  ];

  try {
    // Agent 循环：发请求 → 模型可能返回工具调用 → 执行并回传 → 再请求，
    // 直到模型不再调用工具（或达到最大轮数）为止
    const MAX_ROUNDS = 5;
    let round = 0;
    // 每轮都会往里追加 assistant(tool_calls) 和 tool 消息，不能在原 history 上直接改
    let currentHistory = history;

    while (round < MAX_ROUNDS) {
      round += 1;

      // 每轮开始前清空：否则上一轮的工具调用会残留，
      // 下一轮模型不再调工具时 size 仍大于 0，循环停不下来
      toolsResult.value = new Map();

      // 第一轮用 auto 让模型自己判断是否调工具；
      // 调试想强制触发工具调用，可临时把 'auto' 改成 'required'
      await sendChat(currentHistory, 'auto');

      // 流完整读完后再判断：此时 toolsResult 里才是拼完整的工具调用
      if (toolsResult.value.size === 0) break;

      const toolMessages = runToolCalls();

      // 本轮的占位助手消息没有产出最终文本：先移除它，
      // 换成「assistant(tool_calls) + tool 结果」的记录，再补一条新的占位消息给下一轮用
      const placeholder = messages.value[messages.value.length - 1];
      if (placeholder?.pending) messages.value.pop();
      messages.value.push(...toolMessages);
      messages.value.push({
        role: ROLE.ASSISTANT,
        content: '',
        text: '',
        files: [],
        reasoning: '',
        pending: true,
        stopped: false,
      });

      currentHistory = [...currentHistory, ...toolMessages];
    }
  } catch (e) {
    // 用户主动停止不算错误：保留已经流出来的内容，只在气泡末尾打个标记
    if (e.name === 'AbortError') {
      const last = lastAssistant();
      if (last) last.stopped = true;
    } else {
      console.error('请求异常', e);
      reply.value = `[请求异常] ${e.message}`;
    }
  } finally {
    // 第一件事就是停循环：它会 cancel 掉已排队的帧并 flush 最后一次同步，
    // 放在后面的话，收尾过程中循环仍在每帧渲染
    stopRenderLoop();
    // 无论正常结束、报错还是被中断，都要把本轮打断器释放掉
    controller = null;
    const last = lastAssistant();
    if (last) last.pending = false;
    loading.value = false;
  }
}

// 组件卸载：先停渲染循环，否则每帧回调还会去操作已经销毁的组件
onBeforeUnmount(() => {
  stopRenderLoop();
  // 把还活着的预览地址全部释放
  attachments.value.forEach((item) => {
    if (item.url) URL.revokeObjectURL(item.url);
  });
});
</script>

<style scoped lang="scss">
.deepseek {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: calc(100vh - 150px);
  min-height: 460px;

  // ---------------------------- 顶部 ----------------------------
  &__header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  &__title {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
  }

  &__toolbar {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
  }

  &__debug {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border: 1px solid #cbd5e1;
    border-radius: 999px;
    background: #fff;
    color: #64748b;
    font-size: 13px;
    cursor: pointer;
    user-select: none;

    input {
      width: 14px;
      height: 14px;
      margin: 0;
      cursor: pointer;
    }

    &--on {
      border-color: #f59e0b;
      background: #fffbeb;
      color: #b45309;
    }
  }

  &__mode {
    flex: none;
    padding: 4px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #fff;
    color: #475569;
    font-family: inherit;
    font-size: 13px;
    cursor: pointer;

    &:disabled {
      color: #cbd5e1;
      cursor: not-allowed;
    }
  }

  &__clear {
    flex: none;
    padding: 5px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #fff;
    color: #475569;
    font-size: 13px;
    cursor: pointer;

    &:hover:not(:disabled) {
      border-color: #94a3b8;
      color: #0f172a;
    }

    &:disabled {
      color: #cbd5e1;
      cursor: not-allowed;
    }
  }

  // ---------------------------- 消息区 ----------------------------
  &__chat {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 4px;
    scroll-behavior: smooth;
  }

  &__empty {
    margin: 0;
    padding: 48px 0;
    text-align: center;
    font-size: 13px;
    color: var(--c-sub);
  }

  // ---------------------------- 输入区 ----------------------------
  &__composer {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--c-border);
  }

  &__attachments {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__form {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }

  &__input {
    flex: 1;
    min-width: 0;
    resize: none;
    padding: 10px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    font-family: inherit;
    font-size: 14px;
    line-height: 1.6;
    outline: none;

    &:focus {
      border-color: #38bdf8;
    }

    &:disabled {
      background: #f8fafc;
      cursor: not-allowed;
    }
  }

  // 图标按钮：正方形，去掉文字按钮的左右 padding
  &__attach {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    padding: 10px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    background: #fff;
    color: #475569;
    line-height: 0;
    cursor: pointer;

    &:hover:not(:disabled) {
      background: #f1f5f9;
    }

    &:disabled {
      color: #94a3b8;
      cursor: not-allowed;
    }
  }

  &__actions {
    display: flex;
    flex: none;
    gap: 8px;
  }

  &__btn {
    padding: 10px 18px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    background: #fff;
    font-size: 14px;
    cursor: pointer;

    &:hover:not(:disabled) {
      background: #f1f5f9;
    }

    &:disabled {
      color: #94a3b8;
      cursor: not-allowed;
    }

    &--stop {
      border-color: #fca5a5;
      color: #dc2626;

      &:hover:not(:disabled) {
        background: #fef2f2;
      }

      &:disabled {
        border-color: #cbd5e1;
        color: #cbd5e1;
      }
    }

    &--send {
      border-color: #0f172a;
      background: #0f172a;
      color: #f8fafc;

      &:hover:not(:disabled) {
        background: #1e293b;
      }

      &:disabled {
        border-color: #cbd5e1;
        background: #fff;
        color: #94a3b8;
      }
    }
  }
}

// ---------------------------- 单条消息 ----------------------------
.message {
  display: flex;
  gap: 10px;

  & + & {
    margin-top: 20px;
  }

  &--user {
    flex-direction: row-reverse;

    .message__avatar {
      background: #0f172a;
      color: #e2e8f0;
    }

    .message__bubble {
      border-top-right-radius: 4px;
      background: #0f172a;
      color: #e2e8f0;
      // 用户气泡是纯文本，要保留手动换行；助手侧交给 IUI 渲染器，不能 pre-wrap
      white-space: pre-wrap;
    }

    .message__files {
      justify-content: flex-end;
    }
  }

  &--assistant .message__bubble {
    border-top-left-radius: 4px;
    background: #f1f5f9;
    color: #1e293b;
  }

  &__avatar {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #e2e8f0;
    color: #475569;
    font-size: 12px;
    font-weight: 600;
  }

  &__body {
    min-width: 0;
    max-width: 76%;
  }

  &__bubble {
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 14px;
    line-height: 1.75;
    word-break: break-word;
  }

  &__files {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;
  }

  &__stopped {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--c-sub);
  }

  &__usage {
    margin: 6px 0 0;
    font-size: 12px;
    color: #94a3b8;
  }

  &__reasoning {
    margin-bottom: 8px;
    padding: 8px 12px;
    border: 1px dashed #cbd5e1;
    border-radius: 10px;
    background: #fff;
  }

  &__reasoning-title {
    margin: 0 0 4px;
    font-size: 12px;
    color: var(--c-sub);
  }

  &__reasoning-text {
    margin: 0;
    max-height: 160px;
    overflow-y: auto;
    color: #64748b;
    font-size: 12px;
    line-height: 1.7;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__typing {
    color: #94a3b8;
  }

  &__typing-dot {
    animation: blink 1.2s infinite;
  }
}

@keyframes blink {
  0%,
  100% {
    opacity: 0.2;
  }

  50% {
    opacity: 1;
  }
}
</style>
