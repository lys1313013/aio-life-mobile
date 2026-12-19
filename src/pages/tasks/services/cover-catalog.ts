// 由 scripts/sync-task-covers.py 生成。
import art00 from '../static/beach.svg';
import art01 from '../static/camping.svg';
import art02 from '../static/cinema.svg';
import art03 from '../static/code.svg';
import art04 from '../static/coffee.svg';
import art05 from '../static/cuisine.svg';
import art06 from '../static/cycling.svg';
import art07 from '../static/design.svg';
import art08 from '../static/finance.svg';
import art09 from '../static/fitness.svg';
import art10 from '../static/forest.svg';
import art11 from '../static/goal.svg';
import art12 from '../static/gradient-dawn.svg';
import art13 from '../static/gradient-dusk.svg';
import art14 from '../static/gradient-honey.svg';
import art15 from '../static/gradient-iris.svg';
import art16 from '../static/gradient-lagoon.svg';
import art17 from '../static/gradient-mint.svg';
import art18 from '../static/gradient-polar.svg';
import art19 from '../static/gradient-sunset.svg';
import art20 from '../static/living.svg';
import art21 from '../static/music.svg';
import art22 from '../static/office.svg';
import art23 from '../static/painting.svg';
import art24 from '../static/photography.svg';
import art25 from '../static/planning.svg';
import art26 from '../static/reading.svg';
import art27 from '../static/running.svg';
import art28 from '../static/shopping.svg';
import art29 from '../static/solid-amber.svg';
import art30 from '../static/solid-blue.svg';
import art31 from '../static/solid-lilac.svg';
import art32 from '../static/solid-ochre.svg';
import art33 from '../static/solid-pine.svg';
import art34 from '../static/solid-rose.svg';
import art35 from '../static/solid-slate.svg';
import art36 from '../static/solid-teal.svg';
import art37 from '../static/summit.svg';
import art38 from '../static/swimming.svg';
import art39 from '../static/zen.svg';

export const covers = [
  { key: 'office', name: '办公', group: '工作学习', src: art22 },
  { key: 'code', name: '编程', group: '工作学习', src: art03 },
  { key: 'reading', name: '阅读', group: '工作学习', src: art26 },
  { key: 'design', name: '设计', group: '工作学习', src: art07 },
  { key: 'cycling', name: '骑行', group: '运动健康', src: art06 },
  { key: 'running', name: '跑步', group: '运动健康', src: art27 },
  { key: 'fitness', name: '健身', group: '运动健康', src: art09 },
  { key: 'swimming', name: '游泳', group: '运动健康', src: art38 },
  { key: 'camping', name: '露营', group: '旅行户外', src: art01 },
  { key: 'summit', name: '雪山', group: '旅行户外', src: art37 },
  { key: 'beach', name: '海滩', group: '旅行户外', src: art00 },
  { key: 'forest', name: '森林', group: '旅行户外', src: art10 },
  { key: 'coffee', name: '咖啡', group: '日常生活', src: art04 },
  { key: 'cuisine', name: '美食', group: '日常生活', src: art05 },
  { key: 'living', name: '居家', group: '日常生活', src: art20 },
  { key: 'shopping', name: '购物', group: '日常生活', src: art28 },
  { key: 'photography', name: '摄影', group: '兴趣爱好', src: art24 },
  { key: 'music', name: '音乐', group: '兴趣爱好', src: art21 },
  { key: 'cinema', name: '电影', group: '兴趣爱好', src: art02 },
  { key: 'painting', name: '绘画', group: '兴趣爱好', src: art23 },
  { key: 'finance', name: '理财', group: '个人成长', src: art08 },
  { key: 'planning', name: '计划', group: '个人成长', src: art25 },
  { key: 'goal', name: '目标', group: '个人成长', src: art11 },
  { key: 'zen', name: '冥想', group: '个人成长', src: art39 },
  { key: 'gradient-dawn', name: '晨曦', group: '渐变', src: art12 },
  { key: 'gradient-lagoon', name: '浅湾', group: '渐变', src: art16 },
  { key: 'gradient-iris', name: '鸢尾', group: '渐变', src: art15 },
  { key: 'gradient-sunset', name: '晚霞', group: '渐变', src: art19 },
  { key: 'gradient-mint', name: '薄荷', group: '渐变', src: art17 },
  { key: 'gradient-dusk', name: '暮光', group: '渐变', src: art13 },
  { key: 'gradient-honey', name: '蜜桃', group: '渐变', src: art14 },
  { key: 'gradient-polar', name: '极光', group: '渐变', src: art18 },
  { key: 'solid-lilac', name: '藤紫', group: '纯色', src: art31 },
  { key: 'solid-pine', name: '松石', group: '纯色', src: art33 },
  { key: 'solid-amber', name: '杏橙', group: '纯色', src: art29 },
  { key: 'solid-blue', name: '湖水', group: '纯色', src: art30 },
  { key: 'solid-rose', name: '蔷薇', group: '纯色', src: art34 },
  { key: 'solid-teal', name: '青瓷', group: '纯色', src: art36 },
  { key: 'solid-ochre', name: '秋麦', group: '纯色', src: art32 },
  { key: 'solid-slate', name: '岩灰', group: '纯色', src: art35 },
];

export const coverGroups = [...new Set(covers.map((item) => item.group))];
