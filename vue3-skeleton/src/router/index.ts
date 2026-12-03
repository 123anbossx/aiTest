import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/sse/sse.vue'),
    meta: { title: 'sse 联系' },
  },
  {
    path: '/about',
    name: 'about',
    component: () => import('@/views/AboutView.vue'),
    meta: { title: '关于' },
  },
  {
    path: '/sse',
    name: 'sse',
    component: () => import('@/views/sse/sse.vue'),
    meta: { title: 'SSE' },
  },
    {
    path: '/sse',
    name: 'about',
    component: () => import('@/views/sse/sse.vue'),
    meta: { title: 'sse 联系' },
  },
  {
    path: '/stream',
    name: 'stream',
    component: () => import('@/views/stream/stream.vue'),
    meta: { title: 'Stream 测试' },
  },
  {
    path: '/stream-byte',
    name: 'stream-byte',
    component: () => import('@/views/stream/byte.vue'),
    meta: { title: '逐字节读取' },
  },
  {
    path: '/deepseek',
    name: 'deepseek',
    component: () => import('@/views/deepseek/deepseek.vue'),
    meta: { title: 'DeepSeek 对话' },
  },
  {
    path: '/rag/parse',
    name: 'rag-parse',
    component: () => import('@/views/rag/docParser.vue'),
    meta: { title: 'RAG 文档解析' },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.afterEach((to) => {
  const title = (to.meta.title as string | undefined) ?? '';
  document.title = title 
});

export default router;
