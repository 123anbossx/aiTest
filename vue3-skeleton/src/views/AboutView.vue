<script setup lang="ts">
interface Stack {
  name: string;
  desc: string;
}

const stacks: Stack[] = [
  { name: 'Vue 3', desc: '<script setup> 组合式 API' },
  { name: 'Vite', desc: '构建工具，端口 5173' },
  { name: 'TypeScript', desc: 'strict 模式，@ 指向 src' },
  { name: 'SCSS', desc: '全局变量在 styles/global.scss' },
  { name: 'Vue Router', desc: 'history 模式，路由懒加载' },
];
</script>

<template>
  <section class="about">
    <h1 class="about__title">关于</h1>
    <p class="about__desc">这个页面对应 <span class="mono">/about</span>，用来验证路由跳转与懒加载。</p>
    <ul class="about__list">
      <li v-for="item in stacks" :key="item.name">
        <strong>{{ item.name }}</strong>
        <span>{{ item.desc }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped lang="scss">
.about {
  &__title {
    font-size: 22px;
    font-weight: 700;
  }

  &__desc {
    margin-top: 8px;
    color: var(--c-sub);
  }

  &__list {
    margin: 16px 0 0;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      gap: 12px;
      padding: 8px 0;
      border-bottom: 1px solid var(--c-border);
      font-size: 13px;

      strong {
        min-width: 100px;
      }

      span {
        color: var(--c-sub);
      }
    }
  }
}
</style>
