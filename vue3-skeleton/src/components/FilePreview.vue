<template>
  <div class="file-preview">
    <span class="file-preview__icon" :class="`file-preview__icon--${theme}`">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path
          fill="currentColor"
          d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5Z"
        />
        <path
          d="M8.5 12h7M8.5 15.5h7M8.5 8.5h2.5"
          fill="none"
          stroke="#fff"
          stroke-width="1.5"
          stroke-linecap="round"
        />
      </svg>
    </span>

    <span class="file-preview__body">
      <span class="file-preview__name">{{ name }}</span>
      <span class="file-preview__meta">{{ ext }} {{ sizeText }}</span>
    </span>

    <button
      v-if="closable"
      class="file-preview__remove"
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
import { computed } from 'vue';

const props = defineProps({
  name: {
    type: String,
    default: '',
  },
  // 字节数，0 表示未知
  size: {
    type: Number,
    default: 0,
  },
  closable: {
    type: Boolean,
    default: true,
  },
});

const emit = defineEmits(['remove']);

// 扩展名按类型上色，让文件卡片一眼能区分
const THEME_MAP = {
  doc: 'blue',
  docx: 'blue',
  pdf: 'red',
  xls: 'green',
  xlsx: 'green',
  csv: 'green',
  ppt: 'orange',
  pptx: 'orange',
  txt: 'gray',
  md: 'gray',
  json: 'purple',
  zip: 'yellow',
  rar: 'yellow',
  png: 'cyan',
  jpg: 'cyan',
  jpeg: 'cyan',
  gif: 'cyan',
  webp: 'cyan',
  svg: 'cyan',
};

const ext = computed(() => {
  const index = props.name.lastIndexOf('.');
  return index > -1 ? props.name.slice(index + 1).toUpperCase() : 'FILE';
});

const theme = computed(() => THEME_MAP[ext.value.toLowerCase()] || 'gray');

const sizeText = computed(() => {
  const bytes = props.size;
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)}MB`;
});
</script>

<style scoped lang="scss">
.file-preview {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 240px;
  padding: 10px 12px;
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: #fff;

  &__icon {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    color: #fff;

    &--blue {
      background: #2563eb;
    }

    &--red {
      background: #dc2626;
    }

    &--green {
      background: #16a34a;
    }

    &--orange {
      background: #ea580c;
    }

    &--yellow {
      background: #ca8a04;
    }

    &--purple {
      background: #7c3aed;
    }

    &--cyan {
      background: #0891b2;
    }

    &--gray {
      background: #64748b;
    }
  }

  &__body {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 2px;
  }

  &__name {
    overflow: hidden;
    color: #0f172a;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__meta {
    color: var(--c-sub);
    font-size: 12px;
  }

  &__remove {
    position: absolute;
    top: 6px;
    right: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: rgba(15, 23, 42, 0.08);
    color: #475569;
    cursor: pointer;

    &:hover {
      background: rgba(15, 23, 42, 0.18);
    }
  }
}
</style>
