import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { periodRange, shiftDate } from '../../../services/time-format.ts'
import spacing from '../../../styles/spacing.json'

// 月时间轴从相邻月份的边缘滑入。点击箭头或滑动卡片仍尽量保留同一日。
export function swipeDate(date: string, step: number, mode: string, view: string) {
  if (mode !== 'month' || view !== 'timeline') return shiftDate(date, step, mode)
  const range = periodRange(date, mode)
  return shiftDate(step < 0 ? range.start : range.end, step)
}

type DateMotion = { position: number; transition: string; previous: string; next: string }
const tapDuration = 240

export function useTimeDateMotion(date: Ref<string>) {
  const motion = shallowRef<DateMotion | null>(null)
  const center = ref(0), outgoing = ref('')
  watch(date, (value, old, cleanup) => {
    // 三个文字层轮换，已滑入的日期直接留在中间。连续点击也从当前画面接着走。
    const step = value > old ? 1 : -1
    center.value = (center.value + step + 3) % 3
    const landed = motion.value?.position === step && (step < 0 ? motion.value.previous : motion.value.next) === value
    motion.value = null
    outgoing.value = landed ? '' : old
    if (landed) return
    const timer = setTimeout(() => { outgoing.value = '' }, tapDuration)
    cleanup(() => clearTimeout(timer))
  }, { flush: 'sync' })

  const dateLayers = computed(() => {
    const swipe = motion.value
    const transition = swipe?.transition ?? (outgoing.value ? 'transform ' + tapDuration + 'ms ease-out' : 'none')
    const previous = swipe?.previous ?? (outgoing.value < date.value ? outgoing.value : '')
    const next = swipe?.next ?? (outgoing.value > date.value ? outgoing.value : '')
    const position = swipe?.position ?? 0
    const front = Math.abs(position) <= 0.5 ? 0 : Math.sign(position)
    return [0, 1, 2].map(index => {
      const side = (index - center.value + 4) % 3 - 1
      const distance = side - position
      const label = side === 0 ? date.value : side < 0 ? previous : next
      // 慢拖停在半程时仍能看到一个完整日期，避免两个半截日期拼在一起。
      const opacity = side === front ? 1 - 3 * distance * distance : 0
      // 在横移过半时快速交接文字，压缩两组数字同时可见的时间。
      const fade = opacity ? 'opacity 120ms cubic-bezier(0,.7,.35,1) 73ms' : 'opacity 75ms cubic-bezier(.65,0,1,.3)'
      return {
        label, active: side === 0,
        style: {
          transform: 'translateX(' + distance * spacing.card + 'px)',
          opacity,
          transition: !label || transition === 'none' ? 'none' : transition + ', ' + fade,
        },
      }
    })
  })
  return { motion, dateLayers }
}
