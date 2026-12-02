<template>
  <div class="image-preview">
    <img class="image-preview__img" :src="src" :alt="name" />
    <button
      v-if="closable"
      class="image-preview__remove"
      type="button"
      title="移除"
      @click="emit('remove')"
    >
      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
        <path
          d="M2 2l8 8M10 2l-8 8"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</template>

<script setup>
defineProps({
  // 图片地址：本地预览用 blob: URL，历史消息里是远端 URL
  src: {
    type: String,
    required: true,
  },
  // 仅用于 alt，不显示
  name: {
    type: String,
    default: '',
  },
  // 消息气泡里展示历史图片时不需要删除按钮
  closable: {
    type: Boolean,
    default: true,
  },
});

const emit = defineEmits(['remove']);
</script>

<style scoped lang="scss">
.image-preview {
  position: relative;
  flex: none;
  width: 84px;
  height: 84px;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  background: #f1f5f9;

  &__img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__remove {
    position: absolute;
    top: 4px;
    right: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: rgba(15, 23, 42, 0.55);
    color: #fff;
    cursor: pointer;

    &:hover {
      background: rgba(15, 23, 42, 0.8);
    }
  }
}
</style>
