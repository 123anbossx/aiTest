/**
 * SSE 连接工具
 * 配合后端两个接口：
 *   GET  /api/sse/connect  建立长连接（页面进来就调）
 *   POST /api/sse/start    触发后端推送（点按钮时调）
 *
 * 用法（在组件里）：
 *   const sse = initSse({ onDelta: (d) => (text.value += d.delta) });
 *   onBeforeUnmount(() => sse.close());
 */

const CONNECT_URL = '/api/sse/connect';

/** 尝试把 data 转成对象，失败就原样返回字符串 */
function parseData(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * 初始化一条 SSE 连接
 * @param {object} [options]
 * @param {string} [options.url] 连接地址，默认 /api/sse/connect
 * @param {(data: any, event: MessageEvent) => void} [options.onDelta] 收到 delta 事件（逐条数据）
 * @param {(data: any, event: MessageEvent) => void} [options.onDone] 收到 done 事件（一轮推完）
 * @param {(data: any, event: MessageEvent) => void} [options.onMessage] 默认事件（后端没写 event 字段时）
 * @param {() => void} [options.onOpen] 连接建立
 * @param {(event: Event) => void} [options.onError] 出错/断开（浏览器会自动重连）
 * @param {Record<string, (data: any, event: MessageEvent) => void>} [options.events] 额外自定义事件，如 { notice: fn }
 * @returns {{ close: () => void, getState: () => number, source: EventSource }}
 */
export function initSse(options = {}) {
  const {
    url = CONNECT_URL,
    onDelta,
    onDone,
    onMessage,
    onOpen,
    onError,
    events = {},
  } = options;

  const source = new EventSource(url);

  const bind = (name, handler) => {
    if (typeof handler !== 'function') return;
    source.addEventListener(name, (event) => handler(parseData(event.data), event));
  };

  if (typeof onOpen === 'function') source.onopen = onOpen;
  if (typeof onError === 'function') source.onerror = onError;

  bind('message', onMessage);
  bind('delta', onDelta);
  bind('done', onDone);
  Object.keys(events).forEach((name) => bind(name, events[name]));

  return {
    source,
    /** 0=连接中 1=已连接 2=已关闭 */
    getState: () => source.readyState,
    /** 关闭连接；不关的话页面卸载后浏览器还会自动重连 */
    close: () => source.close(),
  };
}

