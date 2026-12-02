<script setup lang="ts">
import { ref } from 'vue';

const count = ref(0);
</script>

<template>
  <section class="home">
    <h1 class="home__title">首页</h1>
    <p class="home__desc">路由已接好，这个页面对应 <span class="mono">/</span>。</p>
    <button class="home__btn" type="button" @click="count += 1">点击次数：{{ count }}</button>
  </section>
</template>

<style scoped lang="scss">
.home {
  &__title {
    font-size: 22px;
    font-weight: 700;
  }

  &__desc {
    margin-top: 8px;
    color: var(--c-sub);
  }

  &__btn {
    margin-top: 20px;
    height: 34px;
    padding: 0 16px;
    border: 1px solid var(--c-border);
    border-radius: 8px;
    background: #fff;
    font-size: 13px;
    font-family: inherit;
    cursor: pointer;

    &:hover {
      border-color: var(--c-primary);
      color: var(--c-primary);
    }
  }
}
</style>
