<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { initSse } from '@/utils/sse.js';
let  controller = null
const text = ref('');
const status = ref('连接中…');
const pushing = ref(false);

let sse = null;

// 页面初始化时就建立 SSE 长连接，一直挂着等后端推
onMounted(() => {
   fetchLaterTest()
  sse = initSse({
    onOpen: () => {
      status.value = '已连接';
    },
    onDelta: (data) => {
      text.value += data.delta;
    },
    onDone: () => {
      pushing.value = false;
    },
    onError: () => {
      status.value = '连接异常，浏览器正在自动重连…';
    },
  });
});

// 页面卸载必须关闭，否则浏览器会一直重连
onBeforeUnmount(() => {
  sse?.close();
});

// 点按钮：通知后端开始推送（这个请求属于业务，不放在公共方法里）
async function handleStart() {
  pushing.value = true;
  try {
       controller = new AbortController()
    const response = await fetch('/api/sse/start', { method: 'POST',signal: controller.signal});
    const result = await response.json();
    if (!result.clients) {
      pushing.value = false;
      status.value = result.message;
    }
  } catch (error) {
    pushing.value = false;
    status.value = `请求失败：${error.message}`;
  }
}
function fetchTest(){
      controller = new AbortController()
     fetch('/api/sse/featchTest',{method:'GET',signal: controller.signal}).then(async res=>{
          let data = await res.text()
          console.log(data,'data')
   
     },err=>{
       console.log(err,'err')
     })
}
function stopFetchTest(){
       fetch('/api/sse/stopPushStream',{method:'GET'})
}
function handleClear() {
  text.value = '';
}

// featchLater 测试
async function fetchLaterTest(){
   const result = await fetchLater('/api/sse/fetchLaterTest',{
      method:'POST',
      headers:{
        'Content-Type':'application/json',
      },
      body:JSON.stringify({
         name:'mima',
         age:18
      }),
      activateAfter:2000,
     })
}

</script>

<template>
  <section class="sse">
    <h1 class="sse__title">SSE 流式推送</h1>
    <p class="sse__desc">页面进来自动建立连接，点按钮让后端开始推流。</p>

    <div class="sse__bar">
      <button class="sse__btn sse__btn--primary" type="button" :disabled="pushing" @click="handleStart">
        {{ pushing ? '推送中…' : '开始推送' }}
      </button>
      <button class="sse__btn" type="button" @click="handleClear">清空</button>
      <button class="sse__btn" type="button" @click="stopFetchTest">停止推流</button>

      <span class="sse__status">{{ status }}</span>
    </div>

    <div class="sse__output">{{ text }}</div>
  </section>
</template>

<style scoped lang="scss">
.sse {
  &__title {
    font-size: 22px;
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
    margin: 18px 0 12px;
  }

  &__btn {
    height: 34px;
    padding: 0 16px;
    border: 1px solid var(--c-border);
    border-radius: 8px;
    background: #fff;
    font-size: 13px;
    font-family: inherit;
    cursor: pointer;

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    &--primary {
      background: var(--c-primary);
      border-color: var(--c-primary);
      color: #fff;
    }
  }

  &__status {
    font-size: 12px;
    color: var(--c-sub);
  }

  &__output {
    min-height: 240px;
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
