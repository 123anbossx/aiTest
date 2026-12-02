<template>
  <!-- v-html 插入的 DOM 不参与 Vue 编译，所以事件只能绑在根节点上靠冒泡接住 -->
  <div class="markdown" v-html="htmlStr" @click="handleCopy"></div>
</template>

<script setup>
import { computed } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

const props = defineProps({
  // 模型返回的 Markdown 原文，流式过程中会不断变长
  content: {
    type: String,
    default: '',
  },
});
// 只覆盖 code 一个方法，其余 17 个方法继续用 marked 默认实现
// 不能用 setOptions 传 renderer：那是整体替换，缺失的方法会抛
// "this.renderer.heading is not a function"，再在 Vue 里引发一串莫名的 patch 报错
marked.use({
  // gfm：表格/删除线；breaks：单个换行也换行（聊天场景基本都要）
  gfm: true,
  breaks: true,
  renderer: {
    // 代码块加语言标识和复制按钮
    code({ text, lang }) {
      // renderer 的输出不经 marked 转义，这里必须自己处理，顺序不能反
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      // 代码不往属性里塞（引号/换行会打断 HTML），复制时从相邻的 pre 里读
      return `<div class="code-block" data-lang="${lang || 'text'}">
        <button class="copy" type="button">复制</button>
        <pre><code>${escaped}</code></pre>
      </div>`;
    },
  },
});
const htmlStr = computed(() => {
  const raw = props.content;
  if (!raw) return '';
  // 兜底：万一上层传了数组/对象，转成字符串再解析，别让 marked 抛类型错误
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  // 先转 HTML 再消毒：v-html 不会转义，模型输出里一句 <img onerror=...> 就是现成的 XSS
  return DOMPurify.sanitize(marked.parse(text));
});
// 事件委托：所有复制按钮共用这一个监听器
async function handleCopy(event) {
  const btn = event.target.closest('.copy');
  if (!btn) return;

  // 不信任属性里存的代码，直接从 DOM 里取纯文本（已由浏览器还原转义）
  const codeEl = btn.parentElement?.querySelector('pre code');
  if (!codeEl) return;

  try {
    await navigator.clipboard.writeText(codeEl.textContent);
    const origin = btn.textContent;
    btn.textContent = '已复制';
    setTimeout(() => {
      btn.textContent = origin;
    }, 1200);
  } catch (e) {
    // 非 https / 老浏览器没有 clipboard API 时降级
    console.warn('复制失败', e);
    btn.textContent = '复制失败';
  }
}
</script>

<style scoped lang="scss">
.markdown {
  font-size: 14px;
  line-height: 1.75;
  word-break: break-word;
  // 气泡为了保留用户输入的换行设了 pre-wrap，这里要收回，否则 HTML 里的空白会多出来
  white-space: normal;

  :deep(> :first-child) {
    margin-top: 0;
  }

  :deep(> :last-child) {
    margin-bottom: 0;
  }

  :deep(p) {
    margin: 0 0 10px;
  }

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4),
  :deep(h5),
  :deep(h6) {
    margin: 16px 0 8px;
    font-weight: 600;
    line-height: 1.4;
  }

  :deep(h1) {
    font-size: 20px;
  }

  :deep(h2) {
    font-size: 18px;
  }

  :deep(h3) {
    font-size: 16px;
  }

  :deep(h4),
  :deep(h5),
  :deep(h6) {
    font-size: 15px;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 10px;
    padding-left: 22px;
  }

  :deep(li) {
    margin: 3px 0;
  }

  :deep(li > p) {
    margin: 0;
  }

  :deep(a) {
    color: #2563eb;
    text-decoration: underline;
  }

  :deep(blockquote) {
    margin: 0 0 10px;
    padding: 4px 12px;
    border-left: 3px solid #cbd5e1;
    color: #64748b;
  }

  :deep(hr) {
    margin: 16px 0;
    border: none;
    border-top: 1px solid #e2e8f0;
  }

  :deep(img) {
    max-width: 100%;
    border-radius: 6px;
  }

  :deep(code) {
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(15, 23, 42, 0.08);
    font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 12.5px;
  }

  :deep(.code-block) {
    position: relative;
    margin: 0 0 10px;
  }

  // 语言标识直接读 data-lang，不用额外插入节点
  :deep(.code-block)::before {
    content: attr(data-lang);
    position: absolute;
    top: 7px;
    left: 14px;
    color: #64748b;
    font-size: 11px;
  }

  :deep(.code-block .copy) {
    position: absolute;
    top: 6px;
    right: 8px;
    padding: 2px 8px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    border-radius: 6px;
    background: rgba(148, 163, 184, 0.12);
    color: #cbd5e1;
    font-size: 12px;
    line-height: 1.6;
    cursor: pointer;

    &:hover {
      background: rgba(148, 163, 184, 0.22);
    }
  }

  :deep(pre) {
    margin: 0 0 10px;
    // 顶部留出语言标识和复制按钮的位置
    padding: 30px 14px 12px;
    overflow-x: auto;
    border-radius: 8px;
    background: #0f172a;
    color: #e2e8f0;
    white-space: pre;
  }

  :deep(.code-block pre) {
    margin: 0;
  }

  :deep(pre) code {
    padding: 0;
    background: none;
    color: inherit;
    font-size: 12.5px;
    line-height: 1.7;
  }

  :deep(table) {
    display: block;
    overflow-x: auto;
    margin: 0 0 10px;
    border-collapse: collapse;
  }

  :deep(th),
  :deep(td) {
    padding: 6px 10px;
    border: 1px solid #e2e8f0;
    font-size: 13px;
    text-align: left;
  }

  :deep(th) {
    background: #f1f5f9;
    font-weight: 600;
  }
}
</style>
