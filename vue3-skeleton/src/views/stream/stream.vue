<script setup>
   import { ref } from 'vue';
   let imgUrl = ref('')
   let video = ref(null)
   let stream = null
   let reader = null
   let timer = null
   let controllerGlobal = null
   const byteChunks = ref(0)
   const byteTotal = ref(0)
   const bytePreview = ref('')
   const byteRunning = ref(false)
 async function getImg() {
  fetch('/api/stream/start').then(async res=>{
      let data = await res.arrayBuffer()
      let blob = new Blob([data])
      let url = URL.createObjectURL(blob)
      video.value = url
  })
}
async function getText() {
  fetch('/api/stream/text').then(async res=>{
      let data = await res.text()
      console.log(data,'data')
  })
}

// 一大片文本接口：/api/stream/long-text
// 普通 JSON：{ text: '…约 2200 字…', length: 2200 }
async function getLongText() {
    stream = new ReadableStream({
     start:async (controller)=>{
        controllerGlobal = controller
        const res = await fetch('/api/stream/long-text');
        if (!res.ok) {
          console.error('请求失败', res.status);
          return;
        }

        const data = await res.json();
        // console.log('data        :', data);
        // console.log('text.length :', data.text.length);
        // console.log('text        :', data.text);
        const totalSise = data.text.length
        let index = 0
         timer = setInterval(()=>{
        if(index < totalSise){
          controller.enqueue(data.text[index])
          index++
        }else{
          controller.close()
          clearInterval(timer)
        }
       },500)
     }
  })
   reader = stream.getReader()
  console.log(stream,'reader')
  while(true){
    const {done,value} = await reader.read()
    if(done){
      break
    }
    console.log(value,'value')
  }
}
function stop(){
    reader.cancel()
    clearInterval(timer)
}

// 流式接收原始字节：/api/stream/bytes-stream?size=16&interval=30&limit=1500
// read() 出来的 value 就是 Uint8Array
async function getBytes() {
  byteChunks.value = 0;
  byteTotal.value = 0;
  bytePreview.value = '';
  byteRunning.value = true;

  try {
    const handle = await showSaveFilePicker({suggestedName: 'long-text.txt' });        
    const writable = await handle.createWritable();
    const res = await fetch('/api/stream/bytes-stream?size=16&interval=300&limit=1500');
    if (!res.ok) throw new Error(`请求失败 ${res.status}`);
    if (!res.body) throw new Error('响应体为空');

    console.log('content-type      :', res.headers.get('content-type'));
    console.log('transfer-encoding :', res.headers.get('transfer-encoding'));
    console.log('content-length    :', res.headers.get('content-length'));
      // for await (const str of res.body.pipeThrough(new TextDecoderStream())) {
      //   bytePreview.value += str;
      // }
     let result = await res.body.pipeTo(writable)
     console.log(result,'result')
    // const reader = res.body.getReader();
    // const decoder = new TextDecoder();

    // while (true) {
    //   const { value, done } = await reader.read();
    //   if (done) break;

    //   // value 是 Uint8Array，可以直接取 byteLength / 下标
    //   byteChunks.value += 1;
    //   byteTotal.value += value.byteLength;

    //   if (byteChunks.value <= 3) {
    //     console.log(
    //       `第 ${byteChunks.value} 块 | 是 Uint8Array？${value instanceof Uint8Array}` +
    //         ` | 长度 ${value.byteLength} | 内容`,
    //       value,
    //     );
    //   }

    //   bytePreview.value += decoder.decode(value, { stream: true });
    // }

    // bytePreview.value += decoder.decode();
    // console.log(`收完了：${byteChunks.value} 块，共 ${byteTotal.value} 字节`);
  } catch (e) {
    console.error('读取失败:', e);
  } finally {
    byteRunning.value = false;
  }
}
</script>

<template>
    <button class="sse__btn" type="button" @click="getImg">获取视频</button>
    <button class="sse__btn" type="button" @click="getText">text问价</button>
    <button class="sse__btn" type="button" @click="getLongText">获取长文本</button>
    <button class="sse__btn" type="button" :disabled="byteRunning" @click="getBytes">
      {{ byteRunning ? '接收中…' : '获取字节流' }}
    </button>
    <button class="sse__btn" type="button" @click="stop">停止</button>
  <!-- <button class="sse__btn" type="button" @click="huoquVideo">获取图片</button> -->
   <img :src="imgUrl" alt="" style="height: 100px;width: 100px;">
   <video :src="'/api/stream/start'" controls style="height: 200px; width: 400px;background-color: seashell;"></video>

   <div class="stream__bytes">
     <div class="stream__bytes-stat">
       已收 {{ byteChunks }} 块 / {{ byteTotal }} 字节
     </div>
     <pre class="stream__bytes-preview">{{ bytePreview }}</pre>
   </div>

</template>

<style scoped lang="scss">
.stream {
  &__title {
    font-size: 22px;
    font-weight: 700;
  }

  &__desc {
    margin-top: 8px;
    color: var(--c-sub);
  }

  &__bytes {
    margin-top: 16px;
  }

  &__bytes-stat {
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--c-sub);
  }

  &__bytes-preview {
    margin: 0;
    min-height: 160px;
    max-height: 320px;
    overflow-y: auto;
    padding: 12px 14px;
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
