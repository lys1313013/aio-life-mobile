import { reactive, ref } from 'vue'
import { getCommits, getExercises, getGithubProfile, type Commit, type ExercisePage } from '../../../services/dashboard.ts'

export type FeedKey = 'exercise' | 'commits'
const commitPageSize = 10
const commitPageLimit = 100

function mergeCommits(previous: Commit[], incoming: Commit[]) {
  const byId = new Map(previous.map(row => [row.id, row]))
  for (const row of incoming) byId.set(row.id, row)
  return Array.from(byId.values())
}

function mergeExercises(previous: ExercisePage, page: ExercisePage): ExercisePage {
  // 游标必须指向更早的日期。无效响应不改已读数据或游标。
  if (page.hasMore && page.days.length && (!page.lastDate || (previous.lastDate && page.lastDate >= previous.lastDate))) {
    throw new Error('运动分页日期无效，请重试')
  }
  const days = new Map(previous.days.map(day => [day.date, day]))
  for (const day of page.days) days.set(day.date, day)
  return { days: Array.from(days.values()), lastDate: page.lastDate, hasMore: page.hasMore === true && page.days.length > 0 }
}

// 首页两类续页只在请求成功并且所属卡片仍有效时提交。失败时保留原页码或原游标。
export function useHomeFeeds() {
  const exercise = ref<ExercisePage>({ days: [] })
  const commits = ref<Commit[]>([])
  const githubProfile = ref('')
  const moreExercise = ref(false), moreCommits = ref(false)
  const moreErrors = reactive({ exercise: '', commits: '' })
  let commitPage = 1, hasMoreCommits = false

  function busy(key: FeedKey) { return key === 'exercise' ? moreExercise : moreCommits }
  function canLoadMore(key: FeedKey) {
    return !busy(key).value && (key === 'exercise' ? !!exercise.value.hasMore : hasMoreCommits)
  }
  function reset(key: FeedKey) {
    busy(key).value = false
    moreErrors[key] = ''
    if (key === 'exercise') exercise.value = { days: [] }
    else {
      commits.value = []
      githubProfile.value = ''
      commitPage = 1
      hasMoreCommits = false
    }
  }
  async function read(key: FeedKey, append: boolean) {
    if (key === 'exercise') {
      const before: ExercisePage = append ? exercise.value : { days: [] }
      const result = await getExercises(before.lastDate || '')
      const merged = mergeExercises(before, result)
      return () => { exercise.value = merged; moreErrors.exercise = '' }
    }
    const page = append ? commitPage + 1 : 1
    const result = await Promise.all([getCommits(page), append ? githubProfile.value : getGithubProfile().catch(() => '')])
    return () => {
      githubProfile.value = result[1]
      commits.value = mergeCommits(append ? commits.value : [], result[0])
      commitPage = page
      hasMoreCommits = result[0].length === commitPageSize && page < commitPageLimit
      moreErrors.commits = ''
    }
  }
  return { exercise, commits, githubProfile, moreExercise, moreCommits, moreErrors, canLoadMore, busy, reset, read }
}
