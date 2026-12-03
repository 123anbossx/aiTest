<template>
  <section class="parser">
    <header class="parser__head">
      <h1 class="parser__title">文档解析 · 切片预览</h1>
      <p class="parser__desc">
        RAG 链路第一步：把文档转成纯文本，再按固定长度切成 chunk。参数变化时切片结果实时重算。
      </p>
    </header>

    <!-- 上传区：点击和拖拽走同一套处理逻辑 -->
    <div
      class="parser__drop"
      :class="{ 'parser__drop--active': dragging, 'parser__drop--busy': reading }"
      @click="openPicker"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <p class="parser__drop-title">
        {{ reading ? '解析中…' : '点击选择文件，或把文件拖到这里' }}
      </p>
      <p class="parser__drop-hint">支持 PDF / Markdown / TXT</p>
    </div>
    <input
      ref="fileInputRef"
      class="parser__file"
      type="file"
      accept=".pdf,.md,.markdown,.txt"
      @change="onPick"
    />

    <p v-if="errorMsg" class="parser__error">{{ errorMsg }}</p>

    <!-- 文件信息 -->
    <p v-if="fileName" class="parser__meta">
      {{ fileName }} · {{ formatSize(fileSize) }}
      <template v-if="pageCount">· {{ pageCount }} 页</template>
      · {{ rawText.length }} 字符
    </p>

    <!-- 切片参数 -->
    <div class="parser__params">
      <label class="parser__field">
        <span class="parser__label">切片大小：{{ chunkSize }} 字符</span>
        <input v-model.number="chunkSize" type="range" min="100" max="1000" step="50" />
      </label>

      <label class="parser__field">
        <span class="parser__label">重叠：{{ overlap }} 字符</span>
        <input v-model.number="overlap" type="range" min="0" max="300" step="10" />
      </label>

      <button
        class="parser__export"
        type="button"
        :disabled="!chunks.length"
        @click="exportChunks"
      >
        导出 JSON
      </button>
    </div>

    <!-- 双栏：原文 / 切片 -->
    <div class="parser__cols">
      <article class="parser__col">
        <h2 class="parser__col-title">原文预览</h2>
        <pre class="parser__text">{{ rawText || '（还没有内容）' }}</pre>
      </article>

      <article class="parser__col">
        <h2 class="parser__col-title">
          切片预览
          <span class="parser__count">{{ chunks.length }} 片</span>
        </h2>
        <ol class="parser__chunks">
          <li v-for="item in chunks" :key="item.index" class="parser__chunk">
            <p class="parser__chunk-head">
              #{{ item.index }} · 起始 {{ item.start }} · {{ item.text.length }} 字符
            </p>
            <pre class="parser__chunk-text">{{ item.text }}</pre>
          </li>
          <li v-if="!chunks.length" class="parser__chunk parser__chunk--empty">
            选择文件后这里会显示切片结果
          </li>
        </ol>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

// pdfjs 的解析跑在它自带的 worker 里，主线程只负责收页文本，大文件也不会冻住界面
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type Status = 'idle' | 'reading' | 'done' | 'error';

interface ChunkItem {
  index: number;
  start: number;
  text: string;
}

const fileInputRef = ref<HTMLInputElement | null>(null);
const fileName = ref('');
const fileSize = ref(0);
const pageCount = ref(0);
const rawText = ref('');
const status = ref<Status>('idle');
const errorMsg = ref('');
const dragging = ref(false);

// 中文没有空格，只能按字符数切；重叠用来避免一句话被劈成两半、两边都读不通
const chunkSize = ref(300);
const overlap = ref(60);

const reading = computed(() => status.value === 'reading');

// 参数实时生效：改滑块就能看到切片结果跟着变，不用重新解析文件
const chunks = computed<ChunkItem[]>(() => {
  const text = rawText.value;
  const size = chunkSize.value;
  const step = Math.max(1, size - overlap.value);
  if (!text) return [];

  const list: ChunkItem[] = [];
  for (let start = 0; start < text.length; start += step) {
    const piece = text.slice(start, start + size);
    if (!piece.trim()) continue;
    list.push({ index: list.length + 1, start, text: piece });
    // 已经切到末尾就不必再滑了，否则最后会多出一串重复的短尾巴
    if (start + size >= text.length) break;
  }
  return list;
});

function openPicker() {
  if (reading.value) return;
  fileInputRef.value?.click();
}

async function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // 清空 value，否则连续选同一个文件不会触发 change
  input.value = '';
  if (file) await handleFile(file);
}

async function onDrop(event: DragEvent) {
  dragging.value = false;
  if (reading.value) return;
  const file = event.dataTransfer?.files?.[0];
  if (file) await handleFile(file);
}

async function handleFile(file: File) {
  status.value = 'reading';
  errorMsg.value = '';
  rawText.value = '';
  pageCount.value = 0;
  fileName.value = file.name;
  fileSize.value = file.size;

  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const result = await parsePdf(file);
      rawText.value = result.text;
      pageCount.value = result.pages;
    } else if (/\.(md|markdown|txt)$/i.test(file.name)) {
      rawText.value = await file.text();
    } else {
      throw new Error('只支持 PDF / Markdown / TXT 文件');
    }
    status.value = 'done';
  } catch (e) {
    status.value = 'error';
    errorMsg.value = e instanceof Error ? e.message : String(e);
  }
}

async function parsePdf(file: File): Promise<{ text: string; pages: number }> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages: string[] = [];

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();

    // items 里混着文本片段和排版标记，只有带 str 的才是真正要的文字。
    // 不能简单用空格 join：PDF 里每个词（中文甚至每个字）都是独立片段，
    // 无脑拼空格会把「你好」拆成「你 好」，所以只在水平间距明显时才补一个空格。
    let line = '';
    let prevX = 0;
    let prevWidth = 0;
    let hasPrev = false;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const piece = item.str;
      if (!piece) continue;

      // 片段自身可能已经带空格，再补一个就会变成双空格
      const gap = item.transform[4] - (prevX + prevWidth);
      if (hasPrev && gap > 1 && !line.endsWith(' ') && !piece.startsWith(' ')) line += ' ';

      line += piece;
      prevX = item.transform[4];
      prevWidth = item.width;
      hasPrev = true;

      // hasEOL 是 pdfjs 给出的换行标记，比按坐标猜纵坐标更可靠
      if (item.hasEOL) {
        line += '\n';
        hasPrev = false;
      }
    }

    pages.push(line);
  }

  return { text: pages.join('\n\n'), pages: pdf.numPages };
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

// 第 5 周的验收点：能把这批 chunk 导出去，交给后端做向量化
function exportChunks() {
  const payload = {
    fileName: fileName.value,
    chunkSize: chunkSize.value,
    overlap: overlap.value,
    total: chunks.value.length,
    chunks: chunks.value,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName.value.replace(/\.[^.]+$/, '') || 'document'}-chunks.json`;
  link.click();
  URL.revokeObjectURL(url);
}
</script>

<style scoped lang="scss">
.parser {
  display: flex;
  flex-direction: column;
  gap: 14px;

  &__head {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__title {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
  }

  &__desc {
    margin: 0;
    color: var(--c-sub);
    font-size: 13px;
    line-height: 1.7;
  }

  &__drop {
    padding: 26px 16px;
    border: 1px dashed var(--c-border);
    border-radius: 12px;
    background: #fafbfc;
    text-align: center;
    cursor: pointer;
    transition: border-color 0.15s, background 0.15s;

    &:hover {
      border-color: var(--c-primary);
      background: #f5f8ff;
    }

    &--active {
      border-color: var(--c-primary);
      background: #eef4ff;
    }

    &--busy {
      cursor: progress;
      opacity: 0.75;
    }
  }

  &__drop-title {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  &__drop-hint {
    margin: 6px 0 0;
    color: var(--c-sub);
    font-size: 12px;
  }

  &__file {
    display: none;
  }

  &__error {
    margin: 0;
    padding: 8px 12px;
    border-radius: 8px;
    background: #fef2f2;
    color: #b91c1c;
    font-size: 13px;
  }

  &__meta {
    margin: 0;
    color: var(--c-sub);
    font-size: 12.5px;
    word-break: break-all;
  }

  &__params {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 18px;
    padding: 12px 14px;
    border: 1px solid var(--c-border);
    border-radius: 10px;
    background: #fff;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 180px;
  }

  &__label {
    color: var(--c-sub);
    font-size: 12.5px;
  }

  &__export {
    margin-left: auto;
    height: 30px;
    padding: 0 14px;
    border: 1px solid var(--c-primary);
    border-radius: 8px;
    background: var(--c-primary);
    color: #fff;
    font-family: inherit;
    font-size: 13px;
    cursor: pointer;

    &:disabled {
      border-color: var(--c-border);
      background: #e5e7eb;
      color: #9ca3af;
      cursor: not-allowed;
    }
  }

  &__cols {
    display: flex;
    gap: 12px;

    @media (max-width: 760px) {
      flex-direction: column;
    }
  }

  &__col {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 12px 14px;
    border: 1px solid var(--c-border);
    border-radius: 10px;
    background: #fff;
  }

  &__col-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }

  &__count {
    padding: 1px 8px;
    border-radius: 999px;
    background: #eef2ff;
    color: #4f46e5;
    font-size: 11.5px;
    font-weight: 500;
  }

  &__text {
    margin: 0;
    max-height: 420px;
    overflow: auto;
    color: #334155;
    font-size: 12.5px;
    line-height: 1.75;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__chunks {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    max-height: 420px;
    overflow: auto;
    list-style: none;
  }

  &__chunk {
    padding: 8px 10px;
    border: 1px solid #eef2f7;
    border-radius: 8px;
    background: #fbfdff;

    &--empty {
      border-style: dashed;
      color: var(--c-sub);
      font-size: 12.5px;
      text-align: center;
    }
  }

  &__chunk-head {
    margin: 0 0 5px;
    color: #64748b;
    font-size: 11.5px;
  }

  &__chunk-text {
    margin: 0;
    color: #334155;
    font-size: 12.5px;
    line-height: 1.7;
    white-space: pre-wrap;
    word-break: break-word;
  }
}
</style>
