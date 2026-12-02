<script setup lang="ts">
import { RouterView } from 'vue-router';
</script>

<template>
  <div class="app">
    <main class="app__main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped lang="scss">
.app {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px 20px 60px;

  &__header {
    display: flex;
    align-items: center;
    gap: 16px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--c-border);
    margin-bottom: 24px;
  }

  &__logo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: linear-gradient(135deg, #4f46e5, #059669);
    color: #fff;
    font-size: 13px;
    font-weight: 700;
  }

  &__nav {
    display: flex;
    gap: 8px;
  }

  &__link {
    padding: 4px 14px;
    border: 1px solid var(--c-border);
    border-radius: 999px;
    font-size: 13px;
    color: var(--c-text);
    text-decoration: none;

    &:hover {
      border-color: var(--c-primary);
      color: var(--c-primary);
    }

    &--active {
      background: var(--c-primary);
      border-color: var(--c-primary);
      color: #fff;
    }
  }

  &__main {
    min-height: 200px;
  }
}
</style>
