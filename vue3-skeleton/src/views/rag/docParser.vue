<!--
  文档上传 + 文本提取（骨架）
  本文件只保留两件事：
    1. 上传文件（点击 / 拖拽），拿到 File 对象
    2. 把文件内容读成字符串，存进 rawText（这就是后面切片要用的「码元」序列）
  切片逻辑、参数面板、预览列表、导出等全部留空，由自己实现。
-->
<template>
  <section class="parser">
    <header class="parser__head">
      <h1 class="parser__title">文档上传 · 文本提取</h1>
      <p class="parser__desc">
        RAG 链路第一步：把文档转成纯文本。解析结果存在 rawText 里，后续切片基于它进行。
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

    <!-- 隐藏的原生文件框，只用来承接「选择文件」的结果 -->
    <input
      ref="fileInputRef"
      class="parser__file"
      type="file"
      accept=".pdf,.md,.markdown,.txt"
      @change="onPick"
    />

    <p v-if="errorMsg" class="parser__error">{{ errorMsg }}</p>

    <!-- 文件信息：rawText.length 就是提取出来的码元数量 -->
    <p v-if="fileName" class="parser__meta">
      {{ fileName }} · {{ formatSize(fileSize) }}
      <template v-if="pageCount">· {{ pageCount }} 页</template>
      · {{ rawText.length }} 字符
    </p>

    <!-- 切片参数：改完立即重算，不用重新解析文件 -->
    <div class="parser__params">
      <label class="parser__field">
        <span class="parser__label">切片大小（字符）</span>
        <input v-model.number="chunkSize" type="number" min="50" max="4000" step="50" />
      </label>

      <label class="parser__field">
        <span class="parser__label">重叠（字符）</span>
        <input
          v-model.number="chunkOverlap"
          type="number"
          min="0"
          :max="chunkSize - 1"
          step="10"
        />
      </label>

      <span class="parser__count">共 {{ chunks.length }} 片</span>
    </div>

    <p v-if="paramError" class="parser__error">{{ paramError }}</p>

    <!-- 原文预览：确认提取质量，切片前先看这里对不对 -->
    <article class="parser__preview">
      <h2 class="parser__preview-title">原文预览</h2>
      <pre class="parser__text">{{ rawText || '（还没有内容）' }}</pre>
    </article>

    <!-- 切片列表 -->
    <article class="parser__preview">
      <h2 class="parser__preview-title">切片列表</h2>
      <div class="parser__chunks">
        <div v-for="item in chunks" :key="item.chunkIndex" class="parser__chunk">
          <p class="parser__chunk-head">
            #{{ item.chunkIndex }} · {{ item.start }} ~ {{ item.end }} ·
            {{ item.text.length }} 字符
          </p>
          <pre class="parser__chunk-text">{{ item.text }}</pre>
        </div>
        <p v-if="!chunks.length" class="parser__chunk-empty">
          {{ rawText ? '当前参数下没有产出切片' : '选择文件后这里会显示切片结果' }}
        </p>
      </div>
    </article>

    <!-- 检索测试：输入问题，去 chunks 里找最相关的几片 -->
    <article class="parser__preview">
      <h2 class="parser__preview-title">检索测试</h2>

      <div class="parser__search">
        <input
          v-model="question"
          class="parser__search-input"
          type="text"
          placeholder="输入一个问题，回车或点检索"
          @keydown.enter="runSearch"
        />
        <button
          class="parser__search-btn"
          type="button"
          :disabled="!question.trim() || !chunks.length"
          @click="runSearch"
        >
          检索
        </button>
      </div>

      <!-- 检索结果：按相关度降序 -->
      <div v-if="searchResults.length" class="parser__results">
        <div
          v-for="(item, i) in searchResults"
          :key="item.chunk.chunkIndex"
          class="parser__result"
        >
          <p class="parser__result-head">
            <span class="parser__result-rank">#{{ i + 1 }}</span>
            <span>相关度 {{ item.score.toFixed(2) }}</span>
            <span>片段 {{ item.chunk.chunkIndex }}</span>
            <span class="parser__result-terms">命中：{{ item.matchedTerms.join('、') }}</span>
          </p>
          <pre class="parser__result-text">{{ item.chunk.text }}</pre>
        </div>
      </div>

      <p v-else-if="searched" class="parser__chunk-empty">没有找到相关内容</p>
      <p v-else class="parser__chunk-empty">输入问题后这里会显示检索结果</p>
    </article>

    <!--
      TODO 由自己实现：
        1. 分词：中文 2-gram，英文按词，过滤停用词
        2. 打分：命中数 / 长度归一化，排序取 top-k
        3. 导出 JSON（为后端向量化准备）
        4. 拼 prompt 调模型，回答里带引用
    -->
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

// pdfjs 的解析跑在它自带的 worker 里，主线程只负责收页文本，大文件也不会冻住界面
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type Status = 'idle' | 'reading' | 'done' | 'error';

// 一个切片（chunk）的数据结构
interface ChunkItem {
  // 这片在「文档内」的序号，从 1 开始。
  // 注意它和回答里的引用编号 [1][2] 不是一回事：
  // 引用编号是「本次回答的第几个引用」，每次提问从 1 重新数。
  chunkIndex: number;
  // 在 rawText 中的起始偏移（含）
  start: number;
  // 在 rawText 中的结束偏移（不含），后面溯源高亮原文要用
  end: number;
  // 切片正文
  text: string;
}

// ---------------- 文件元信息 ----------------
const fileInputRef = ref<HTMLInputElement | null>(null);
const fileName = ref('');
const fileSize = ref(0); // 字节数
const pageCount = ref(0);
const status = ref<Status>('idle');
const errorMsg = ref('');
const dragging = ref(false);

// ---------------- 提取结果 ----------------
// 文档的纯文本。rawText.value.length 是 UTF-16 码元数量，
// 中文常用字 1 个码元、emoji 和生僻字 2 个码元，注意别和字节数、汉字数混为一谈。
const rawText = ref('');

// ---------------- 切片参数 ----------------
// 单位是「码元」，不是字节。中文常用字 1 个码元，emoji 和生僻字 2 个
const chunkSize = ref(300);
const chunkOverlap = ref(60);

const reading = computed(() => status.value === 'reading');

// 参数非法时先拦住：重叠不小于大小时步长会变成 0，切片循环永远不前进
const paramError = computed(() => {
  const size = Number(chunkSize.value);
  const overlap = Number(chunkOverlap.value);
  if (!Number.isFinite(size) || size <= 0) return '切片大小必须是大于 0 的数字';
  if (!Number.isFinite(overlap) || overlap < 0) return '重叠必须是不小于 0 的数字';
  if (overlap >= size) return '重叠必须小于切片大小，否则步长为 0 会死循环';
  return '';
});

// 切片结果：rawText 或任一参数变化都会重算，不需要手动调用
const chunks = computed<ChunkItem[]>(() => {
  if (!rawText.value || paramError.value) return [];
  return splitIntoChunks(rawText.value, Number(chunkSize.value), Number(chunkOverlap.value));
});

// ---------------- 检索 ----------------
// 检索结果：chunk 本体 + 得分 + 命中的词（命中的词用来做高亮和调试）
interface SearchResult {
  chunk: ChunkItem;
  score: number;
  matchedTerms: string[];
}

const question = ref('');
const searchResults = ref<SearchResult[]>([]);
// 是否已经检索过：用来区分「还没搜」和「搜了但没命中」
const searched = ref(false);
// 最多返回几片
const TOP_K = 5;

function runSearch() {
  if (!question.value.trim() || !chunks.value.length) return;

  const terms = tokenize(question.value);
  console.log(terms, 'terms');
  searched.value = true;

  if (!terms.length) {
    searchResults.value = [];
    return;
  }

  scoreFun(terms);
}

// 给所有切片打分：先数词频，再按长度归一化，最后排序取前 TOP_K
function scoreFun(terms: string[]) {
  // tokenize 出口已经去过重，这里只统一转小写
  const normalizedTerms = terms.map((term) => term.toLowerCase());
  const results: SearchResult[] = [];

  for (const chunk of chunks.value) {
    const text = chunk.text.toLowerCase();
    let hits = 0;
    const matchedTerms: string[] = [];

    for (const term of normalizedTerms) {
      if (!term) continue;
      // split 之后长度减 1 就是出现次数；term 是空串时会拆成单字符，所以上面先挡掉
      const count = text.split(term).length - 1;
      if (count > 0) {
        hits += count;
        matchedTerms.push(term);
      }
    }

    // 一个词都没命中：直接丢掉，不参与排序
    if (hits === 0) continue;

    // 长度归一化：不除的话长片天然占优，短而精准的片会被埋掉
    results.push({
      chunk,
      score: hits / Math.sqrt(chunk.text.length || 1),
      matchedTerms,
    });
  }

  results.sort((a, b) => b.score - a.score);
  searchResults.value = results.slice(0, TOP_K);
}

// 分词函数
function tokenize(text: string) {
  // 第一步：按中英文标点 + 空白切成连续片段。
  // 用 + 让连续标点（如「！！？」）当成一个分隔符，避免切出一堆空串。
  // filter(Boolean) 去掉首尾产生的空串（等价于 filter(w => w.trim())，更短）
  let resultTexts = []
  let segments = text
    .split(/[，。！？；：、,.!?;:'"“”‘’（）()【】\[\]《》<>—…\s]+/)
    .filter(Boolean);
    // segments =Array.from(new Set(segments))
   for(let textItem of segments){
       for(let i=1;i<textItem.length;i++){
           if(textItem.length<=2){
               resultTexts.push(textItem)
           }else{
            let textComp = textItem[i-1]+textItem[i]
            resultTexts.push(textComp)
           }

       }
   }
  return  Array.from(new Set(resultTexts))
}
// 打开系统文件选择框。文件选择必须由用户手势触发，所以不能直接弹，只能代理到隐藏的 input
function openPicker() {
  if (reading.value) return;
  fileInputRef.value?.click();
}

// 点击选择的回调：FileList 只取第一个文件
async function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // 清空 value，否则连续选同一个文件不会触发 change
  input.value = '';
  if (file) await handleFile(file);
}

// 拖拽释放的回调：和点击选择走同一个入口
async function onDrop(event: DragEvent) {
  dragging.value = false;
  if (reading.value) return;
  const file = event.dataTransfer?.files?.[0];
  if (file) await handleFile(file);
}
// 切片：把纯文本按固定长度 + 重叠切成 chunk 列表
function splitIntoChunks(rawText: string, size: number, overlap: number): ChunkItem[] {
  const chunks: ChunkItem[] = [];
  // 独立计数器：每产出一片才 +1，保证序号连续、不重复
  let chunkIndex = 0;

  for (let i = 0; i < rawText.length; i += size - overlap) {
    const start = i;
    const end = Math.min(i + size, rawText.length);
    chunkIndex += 1;
    chunks.push({
      chunkIndex,
      start,
      end,
      text: rawText.slice(start, end),
    });
  }
  return chunks;
}
// 统一入口：按文件类型分发到不同的解析方式，结果写进 rawText
async function handleFile(file: File) {
  status.value = 'reading';
  errorMsg.value = '';
  rawText.value = '';
  pageCount.value = 0;
  fileName.value = file.name;
  fileSize.value = file.size;
  console.log(file, 'file');

  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const result = await parsePdf(file);
      console.log(result, 'result');
      rawText.value = result.text;
      pageCount.value = result.pageCount;
    } else if (/\.(md|markdown|txt)$/i.test(file.name)) {
      // 纯文本类直接读成字符串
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

// PDF 解析：逐页取文本片段，按坐标拼回可读文本
async function parsePdf(file: File): Promise<{ text: string; pageCount: number }> {
  // getDocument 要的是二进制，所以 File → ArrayBuffer → Uint8Array
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pageTexts: string[] = [];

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

    pageTexts.push(line);
  }

  // 页与页之间补空行，保证跨页的段落不会被粘成一行
  return { text: pageTexts.join('\n\n'), pageCount: pdf.numPages };
}

// 字节数转成人看得懂的单位
function formatSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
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

  &__preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid var(--c-border);
    border-radius: 10px;
    background: #fff;
  }

  &__preview-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }

  &__text {
    margin: 0;
    max-height: 460px;
    overflow: auto;
    color: #334155;
    font-size: 12.5px;
    line-height: 1.75;
    white-space: pre-wrap;
    word-break: break-word;
  }

  // ---------------------------- 切片参数 ----------------------------
  &__params {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 16px;
    padding: 12px 14px;
    border: 1px solid var(--c-border);
    border-radius: 10px;
    background: #fff;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 6px;

    input {
      width: 120px;
      height: 30px;
      padding: 0 8px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-family: inherit;
      font-size: 13px;

      &:focus {
        border-color: var(--c-primary);
        outline: none;
      }
    }
  }

  &__label {
    color: var(--c-sub);
    font-size: 12.5px;
  }

  &__count {
    margin-left: auto;
    padding: 3px 10px;
    border-radius: 999px;
    background: #eef2ff;
    color: #4f46e5;
    font-size: 12px;
  }

  // ---------------------------- 切片列表 ----------------------------
  &__chunks {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 460px;
    overflow: auto;
  }

  &__chunk {
    padding: 8px 10px;
    border: 1px solid #eef2f7;
    border-radius: 8px;
    background: #fbfdff;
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

  &__chunk-empty {
    margin: 0;
    padding: 18px 0;
    border: 1px dashed var(--c-border);
    border-radius: 8px;
    color: var(--c-sub);
    font-size: 12.5px;
    text-align: center;
  }

  // ---------------------------- 检索 ----------------------------
  &__search {
    display: flex;
    gap: 8px;
  }

  &__search-input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    font-family: inherit;
    font-size: 13px;

    &:focus {
      border-color: var(--c-primary);
      outline: none;
    }
  }

  &__search-btn {
    flex: none;
    height: 32px;
    padding: 0 16px;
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

  &__results {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 460px;
    overflow: auto;
  }

  &__result {
    padding: 8px 10px;
    border: 1px solid #e0e7ff;
    border-radius: 8px;
    background: #f8faff;
  }

  &__result-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 0 0 6px;
    color: #64748b;
    font-size: 11.5px;
  }

  &__result-rank {
    padding: 1px 7px;
    border-radius: 999px;
    background: #4f46e5;
    color: #fff;
    font-size: 11px;
  }

  &__result-terms {
    color: #b45309;
  }

  &__result-text {
    margin: 0;
    color: #334155;
    font-size: 12.5px;
    line-height: 1.7;
    white-space: pre-wrap;
    word-break: break-word;
  }
}
</style>
