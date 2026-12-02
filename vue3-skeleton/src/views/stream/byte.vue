<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';

const text = ref('');
const bytes = ref(0);
const chunks = ref(0);
const hexList = ref([]);
const running = ref(false);

let controller = null;

// 只展示最近 24 个字节，证明"真的是一字节一字节到的"
const hexText = computed(() =>
  hexList.value.map((b) => b.toString(16).padStart(2, '0')).join(' '),
);

async function start() {
  text.value = '';
  bytes.value = 0;
  chunks.value = 0;
  hexList.value = [];
  running.value = true;
  controller = new AbortController();

  try {
    // 后端每次只发 1 个字节；delay 控制间隔，limit 控制总量
    const res = await fetch('/api/stream/bytes?delay=30&limit=300', {
      signal: controller.signal,
    });
    console.log(res.body,'res')
    const reader = res.body.getReader();
    // stream: true 让解码器缓存"不完整的汉字字节"，凑齐 3 个字节才输出一个字
    const decoder = new TextDecoder('utf-8');

    while (true) {
      const { done, value } = await reader.read(); // value: Uint8Array
      if (done) break;

      chunks.value += 1;
      bytes.value += value.length;

      // 记录最近收到的字节（十进制转 hex 展示）
      const list = [...hexList.value, ...Array.from(value)];
      hexList.value = list.slice(-24);
      console.log(value,'value')
      text.value += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    if (error.name !== 'AbortError') {
      text.value += `\n[读取失败] ${error.message}`;
    }
  } finally {
    running.value = false;
    controller = null;
  }
}

function stop() {
  controller?.abort();
}

onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <section class="byte">
    <h1 class="byte__title">逐字节流式读取</h1>
    <p class="byte__desc">
      后端每次只 <span class="mono">res.write()</span> 1 个字节，前端用
      <span class="mono">reader.read()</span> 一块一块收，边收边解码渲染。
    </p>

    <div class="byte__bar">
      <button class="sse__btn" type="button" :disabled="running" @click="start">
        {{ running ? '接收中…' : '开始逐字节读取' }}
      </button>
      <button class="sse__btn" type="button" :disabled="!running" @click="stop">停止</button>
      <span class="byte__stat">已收 {{ bytes }} 字节 / {{ chunks }} 块</span>
    </div>

    <div class="byte__hex">
      <span class="byte__hex-label">最近字节(hex)：</span>
      <span>{{ hexText || '—' }}</span>
    </div>

    <pre class="byte__output">{{ text }}</pre>
    <div></div>
  </section>
  
</template>

<style scoped lang="scss">
.byte {
  &__title {
    font-size: 20px;
    font-weight: 700;
  }

  &__desc {
    margin-top: 8px;
    color: var(--c-sub);
  }

  &__bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 0 12px;
  }

  &__stat {
    font-size: 12px;
    color: var(--c-sub);
  }

  &__hex {
    margin-bottom: 10px;
    padding: 8px 12px;
    border-radius: 8px;
    background: #f1f5f9;
    font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 12px;
    color: #0f172a;
    word-break: break-all;
  }

  &__hex-label {
    color: var(--c-sub);
  }

  &__output {
    margin: 0;
    min-height: 240px;
    max-height: 420px;
    overflow-y: auto;
    padding: 14px;
    border-radius: 10px;
    background: #0f172a;
    color: #a5f3fc;
    font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 13px;
    line-height: 1.8;
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
