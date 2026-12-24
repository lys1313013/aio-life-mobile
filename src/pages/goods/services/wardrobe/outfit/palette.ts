import { computed } from 'vue'
import { isDark } from '../../../../../services/theme.ts'

export const ink = computed(() => (isDark.value ? '#eeeeef' : '#232427'))
export const paper = computed(() => (isDark.value ? '#1c1e22' : '#ffffff'))
export const soft = computed(() => (isDark.value ? '#2c2d31' : '#edeef1'))
export const muted = computed(() => (isDark.value ? '#b1b4bd' : '#63666d'))
export function choiceStyle(on: boolean) {
  return { backgroundColor: on ? ink.value : soft.value }
}
export function labelStyle(on: boolean) {
  return { color: on ? paper.value : ink.value }
}
