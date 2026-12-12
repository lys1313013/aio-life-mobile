export const platforms = [
  { value: 'github', label: 'GitHub', mark: 'G', hint: '填写 GitHub 用户名。' },
  {
    value: 'leetcode',
    label: 'LeetCode',
    mark: 'L',
    hint: '填写 leetcode.cn/u/ 后的用户名。'
  },
  {
    value: 'csdn',
    label: 'CSDN',
    mark: 'C',
    hint: '填写 blog.csdn.net/ 后的用户名。'
  },
  {
    value: 'shanbay',
    label: '扇贝单词',
    mark: '扇',
    hint: '登录 web.shanbay.com/web/main/skill，在「一键配置你的 AI 助手」中获取 API Key。'
  },
  {
    value: 'duolingo',
    label: '多邻国',
    mark: '多',
    hint: '填写多邻国国际站公开主页 /profile/ 后的用户名。'
  },
  {
    value: 'douban',
    label: '豆瓣',
    mark: '豆',
    hint: '填写个人主页 /people/ 后的账号 ID，不是昵称或完整网址。'
  },
  {
    value: 'weread',
    label: '微信读书',
    mark: '读',
    hint: '在微信读书官方授权页获取 API Key：weread.qq.com/r/weread-skills'
  }
]
export function platformInfo(value) {
  return (
    platforms.find((item) => item.value === value) || {
      value,
      label: value,
      mark: '链',
      hint: ''
    }
  )
}
