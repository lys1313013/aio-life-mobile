import { onUnmounted, ref } from 'vue'
import journey from './static/journey.mp3'

/** 只在用户主动点按后创建播放器，页面隐藏时销毁，不在下次打开时自动续播。 */
export function useSoundtrack() {
  const playing = ref(false)
  let audio: ReturnType<typeof uni.createInnerAudioContext> | null = null

  function stop() {
    const player = audio
    audio = null
    playing.value = false
    player?.destroy()
  }

  function failed() {
    stop()
    uni.showToast({ title: '配乐暂时无法播放，请重试', icon: 'none' })
  }

  function toggle() {
    if (audio) {
      stop()
      return
    }
    try {
      const player = uni.createInnerAudioContext()
      audio = player
      player.loop = true
      player.onPlay(() => { if (audio === player) playing.value = true })
      player.onError(() => { if (audio === player) failed() })
      player.onPause(() => { if (audio === player) stop() })
      player.src = journey
      player.play()
    } catch {
      failed()
    }
  }

  // #ifdef WEB
  function visibility() { if (document.hidden) stop() }
  document.addEventListener('visibilitychange', visibility)
  onUnmounted(() => document.removeEventListener('visibilitychange', visibility))
  // #endif
  onUnmounted(stop)
  return { playing, toggle, stop }
}
