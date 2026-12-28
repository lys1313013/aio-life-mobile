// 离线预览快照。使用项目 catalog.generated.json 的图标及运动预设，保留许可。
// 模拟分组、名称和别名取自 V20261226_01 的公开预设，启停和计量设置仅供演示。
const concepts = [
  [
    "轻量折叠",
    "一屏看完一组，点名称编辑，点管理集中启停。"
  ],
  [
    "分层列表",
    "先看分组摘要，点进下一页管理组内运动。"
  ],
  [
    "图标宫格",
    "十二组一眼扫完，点图标从底部展开。"
  ],
  [
    "左右分栏",
    "左手选分组，右侧直接开关，不用反复返回。"
  ],
  [
    "滑动页签",
    "左右滑动换组，按分钟计量的项目有单独标识。"
  ],
  [
    "标签速览",
    "按组排布所有名称，点标签直接编辑。"
  ],
  [
    "双列图卡",
    "按运动插画找分组，点卡片进入详情。"
  ],
  [
    "常用直达",
    "常用运动放在最前，点一下就能改。"
  ],
  [
    "勾选启停",
    "点圆圈切换状态，按启用或禁用查看结果。"
  ],
  [
    "底部切组",
    "拇指在底部切换分组，上方只看当前运动。"
  ]
];
const groups = [
  {"id":"261226010000000100","name":"走跑与户外","icon":"mdi:hiking","color":"#1890ff","on":true,"preset":true,"items":[{"id":"261226010000000101","name":"散步","icon":"mdi:walk","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":true,"aliases":["遛弯"]},{"id":"261226010000000102","name":"健走","icon":"mdi:shoe-sneaker","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":true,"aliases":["快走","快步走"]},{"id":"261226010000000103","name":"跑步","icon":"mdi:run","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":true,"aliases":["Running"]},{"id":"261226010000000104","name":"徒步","icon":"mdi:hiking","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":true,"aliases":["徒步旅行"]},{"id":"261226010000000105","name":"爬楼梯","icon":"svg:uphill-walk","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":true,"aliases":["爬楼","上楼梯"]},{"id":"261226010000000106","name":"爬坡","icon":"svg:uphill-walk","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":false,"aliases":["上坡走"]},{"id":"261226010000000107","name":"登山","icon":"mdi:hiking","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000100","minutes":false,"aliases":["爬山"]},{"id":"261226010000000108","name":"攀岩","icon":"mdi:hiking","color":"#1890ff","on":false,"preset":true,"parent":"261226010000000100","minutes":true,"aliases":[]}]},
  {"id":"261226010000000200","name":"骑行与有氧","icon":"mdi:bike","color":"#13c2c2","on":true,"preset":true,"items":[{"id":"261226010000000201","name":"骑行","icon":"mdi:bike","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000000200","minutes":true,"aliases":["骑车","自行车"]},{"id":"261226010000000202","name":"动感单车","icon":"mdi:bike","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000000200","minutes":true,"aliases":["Spinning"]},{"id":"261226010000000203","name":"游泳","icon":"mdi:swim","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000000200","minutes":true,"aliases":["游水"]},{"id":"261226010000000204","name":"跳绳","icon":"mdi:jump-rope","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000000200","minutes":false,"aliases":["绳跳"]},{"id":"261226010000000205","name":"椭圆机","icon":"svg:elliptical-trainer","color":"#13c2c2","on":false,"preset":true,"parent":"261226010000000200","minutes":false,"aliases":["椭圆训练机"]},{"id":"261226010000000206","name":"划船机","icon":"svg:seated-row","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000000200","minutes":true,"aliases":["划船器","室内划船"]}]},
  {"id":"261226010000000300","name":"球类与飞盘","icon":"mdi:basketball","color":"#fa8c16","on":true,"preset":true,"items":[{"id":"261226010000000301","name":"羽毛球","icon":"mdi:badminton","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":false,"aliases":["打羽毛球"]},{"id":"261226010000000302","name":"乒乓球","icon":"mdi:table-tennis","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":false,"aliases":["乒乓"]},{"id":"261226010000000303","name":"网球","icon":"mdi:tennis","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":false,"aliases":[]},{"id":"261226010000000304","name":"篮球","icon":"mdi:basketball","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":false,"aliases":["打篮球"]},{"id":"261226010000000305","name":"足球","icon":"mdi:soccer","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":false,"aliases":["踢足球"]},{"id":"261226010000000306","name":"排球","icon":"mdi:volleyball","color":"#fa8c16","on":false,"preset":true,"parent":"261226010000000300","minutes":false,"aliases":[]},{"id":"261226010000000307","name":"匹克球","icon":"mdi:tennis","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":true,"aliases":["Pickleball"]},{"id":"261226010000000308","name":"台球","icon":"mdi:target","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":true,"aliases":["桌球","撞球"]},{"id":"261226010000000309","name":"飞盘","icon":"mdi:target","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000300","minutes":true,"aliases":["掷飞盘"]}]},
  {"id":"261226010000000400","name":"操课与舞蹈","icon":"mdi:human-handsup","color":"#eb2f96","on":true,"preset":true,"items":[{"id":"261226010000000401","name":"健身操","icon":"mdi:human-handsup","color":"#eb2f96","on":true,"preset":true,"parent":"261226010000000400","minutes":true,"aliases":["有氧操","跳操"]},{"id":"261226010000000402","name":"高强度间歇训练","icon":"mdi:lightning-bolt","color":"#eb2f96","on":false,"preset":true,"parent":"261226010000000400","minutes":true,"aliases":["HIIT","高强度间歇运动"]},{"id":"261226010000000403","name":"舞蹈","icon":"mdi:human-handsup","color":"#eb2f96","on":true,"preset":true,"parent":"261226010000000400","minutes":true,"aliases":["跳舞"]},{"id":"261226010000000404","name":"广场舞","icon":"mdi:human-handsup","color":"#eb2f96","on":true,"preset":true,"parent":"261226010000000400","minutes":true,"aliases":[]}]},
  {"id":"261226010000000500","name":"传统健身与舒展","icon":"mdi:yoga","color":"#722ed1","on":true,"preset":true,"items":[{"id":"261226010000000501","name":"瑜伽","icon":"mdi:yoga","color":"#722ed1","on":true,"preset":true,"parent":"261226010000000500","minutes":true,"aliases":["Yoga"]},{"id":"261226010000000502","name":"普拉提","icon":"mdi:yoga","color":"#722ed1","on":true,"preset":true,"parent":"261226010000000500","minutes":true,"aliases":["Pilates"]},{"id":"261226010000000503","name":"八段锦","icon":"mdi:yoga","color":"#722ed1","on":true,"preset":true,"parent":"261226010000000500","minutes":true,"aliases":["健身气功八段锦"]},{"id":"261226010000000504","name":"太极拳","icon":"mdi:yoga","color":"#722ed1","on":true,"preset":true,"parent":"261226010000000500","minutes":true,"aliases":["太极"]},{"id":"261226010000000505","name":"热身","icon":"mdi:yoga","color":"#722ed1","on":false,"preset":true,"parent":"261226010000000500","minutes":false,"aliases":["热身运动"]},{"id":"261226010000000506","name":"拉伸","icon":"mdi:human-handsup","color":"#722ed1","on":true,"preset":true,"parent":"261226010000000500","minutes":false,"aliases":["伸展","伸展运动"]},{"id":"261226010000000507","name":"整理放松","icon":"mdi:human-handsup","color":"#722ed1","on":true,"preset":true,"parent":"261226010000000500","minutes":true,"aliases":["冷身","放松运动"]}]},
  {"id":"261226010000000600","name":"全身训练","icon":"mdi:weight-lifter","color":"#f5222d","on":true,"preset":true,"items":[{"id":"261226010000000601","name":"力量训练","icon":"mdi:weight-lifter","color":"#f5222d","on":true,"preset":true,"parent":"261226010000000600","minutes":true,"aliases":["抗阻训练","重训"]},{"id":"261226010000000602","name":"开合跳","icon":"mdi:human-handsup","color":"#f5222d","on":true,"preset":true,"parent":"261226010000000600","minutes":false,"aliases":["跳跃开合","Jumping Jack"]},{"id":"261226010000000603","name":"波比跳","icon":"mdi:fire","color":"#f5222d","on":false,"preset":true,"parent":"261226010000000600","minutes":false,"aliases":["波比","立卧撑跳","Burpee"]},{"id":"261226010000000604","name":"高抬腿","icon":"mdi:run","color":"#f5222d","on":true,"preset":true,"parent":"261226010000000600","minutes":false,"aliases":["原地高抬腿"]},{"id":"261226010000000605","name":"登山跑","icon":"mdi:run","color":"#f5222d","on":true,"preset":true,"parent":"261226010000000600","minutes":false,"aliases":["登山者","俯撑登山","Mountain Climbers"]}]},
  {"id":"261226010000000700","name":"胸部训练","icon":"svg:push-up","color":"#2f54eb","on":true,"preset":true,"items":[{"id":"261226010000000701","name":"俯卧撑","icon":"svg:push-up","color":"#2f54eb","on":true,"preset":true,"parent":"261226010000000700","minutes":false,"aliases":["伏地挺身"]},{"id":"261226010000000702","name":"杠铃卧推","icon":"svg:bench-press","color":"#2f54eb","on":true,"preset":true,"parent":"261226010000000700","minutes":false,"aliases":["卧推","杠铃平板卧推","平板杠铃卧推"]},{"id":"261226010000000703","name":"哑铃卧推","icon":"mdi:dumbbell","color":"#2f54eb","on":true,"preset":true,"parent":"261226010000000700","minutes":false,"aliases":["哑铃平板卧推","平板哑铃卧推"]},{"id":"261226010000000704","name":"蝴蝶机夹胸","icon":"svg:pec-deck","color":"#2f54eb","on":false,"preset":true,"parent":"261226010000000700","minutes":false,"aliases":["蝴蝶夹胸"]},{"id":"261226010000000705","name":"双杠臂屈伸","icon":"mdi:arm-flex","color":"#2f54eb","on":true,"preset":true,"parent":"261226010000000700","minutes":false,"aliases":["双杠撑体"]}]},
  {"id":"261226010000000800","name":"背部训练","icon":"svg:pull-up","color":"#1890ff","on":false,"preset":true,"items":[{"id":"261226010000000801","name":"正握引体向上","icon":"svg:pull-up","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["引体向上","正手引体向上","Pull-up"]},{"id":"261226010000000802","name":"反握引体向上","icon":"svg:chin-up","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["反手引体向上","Chin-up"]},{"id":"261226010000000803","name":"直臂下压","icon":"svg:pull-up","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["直臂下拉","绳索直臂下拉"]},{"id":"261226010000000804","name":"高位下拉","icon":"svg:lat-pulldown","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["高拉背"]},{"id":"261226010000000805","name":"坐姿划船","icon":"svg:seated-row","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["坐姿绳索划船"]},{"id":"261226010000000806","name":"杠铃划船","icon":"svg:seated-row","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["杠铃俯身划船","俯身杠铃划船"]},{"id":"261226010000000807","name":"哑铃划船","icon":"mdi:dumbbell","color":"#1890ff","on":true,"preset":true,"parent":"261226010000000800","minutes":false,"aliases":["俯身哑铃划船"]}]},
  {"id":"261226010000000900","name":"肩臂训练","icon":"mdi:arm-flex","color":"#fa8c16","on":true,"preset":true,"items":[{"id":"261226010000000901","name":"哑铃推举","icon":"svg:dumbbell-shoulder-press","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000900","minutes":false,"aliases":["哑铃肩推","哑铃推肩"]},{"id":"261226010000000902","name":"哑铃侧平举","icon":"svg:dumbbell-lateral-raise","color":"#fa8c16","on":false,"preset":true,"parent":"261226010000000900","minutes":false,"aliases":["哑铃侧举"]},{"id":"261226010000000903","name":"绳索面拉","icon":"svg:cable-face-pull","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000900","minutes":false,"aliases":["面拉"]},{"id":"261226010000000904","name":"杠铃弯举","icon":"svg:barbell-curl","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000900","minutes":false,"aliases":["杠铃二头弯举"]},{"id":"261226010000000905","name":"哑铃弯举","icon":"mdi:dumbbell","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000900","minutes":false,"aliases":["哑铃二头弯举"]},{"id":"261226010000000906","name":"绳索下压","icon":"svg:cable-triceps-pushdown","color":"#fa8c16","on":true,"preset":true,"parent":"261226010000000900","minutes":false,"aliases":["绳索三头下压","肱三头肌下压"]}]},
  {"id":"261226010000001000","name":"腿臀训练","icon":"svg:leg-press","color":"#52c41a","on":true,"preset":true,"items":[{"id":"261226010000001001","name":"深蹲","icon":"svg:leg-press","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["蹲起"]},{"id":"261226010000001002","name":"弓步蹲","icon":"svg:leg-press","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["箭步蹲","弓箭步","Lunge"]},{"id":"261226010000001003","name":"马步","icon":"svg:leg-press","color":"#52c41a","on":false,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["扎马步"]},{"id":"261226010000001004","name":"靠墙静蹲","icon":"svg:leg-press","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["靠墙蹲","靠墙坐"]},{"id":"261226010000001005","name":"腿举","icon":"svg:leg-press","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["倒蹬","腿推"]},{"id":"261226010000001006","name":"腿屈伸","icon":"svg:leg-extension","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["坐姿腿屈伸"]},{"id":"261226010000001007","name":"腿弯举","icon":"svg:leg-curl","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["腿后弯举"]},{"id":"261226010000001008","name":"传统硬拉","icon":"mdi:weight-lifter","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["硬拉","常规硬拉","杠铃硬拉"]},{"id":"261226010000001009","name":"罗马尼亚硬拉","icon":"svg:romanian-deadlift","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["罗马尼亚式硬拉","RDL"]},{"id":"261226010000001010","name":"臀推","icon":"svg:hip-thrust","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["髋推","臀冲"]},{"id":"261226010000001011","name":"臀桥","icon":"svg:hip-thrust","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["臀部桥式"]},{"id":"261226010000001012","name":"提踵","icon":"mdi:shoe-sneaker","color":"#52c41a","on":true,"preset":true,"parent":"261226010000001000","minutes":false,"aliases":["提踵训练"]}]},
  {"id":"261226010000001100","name":"腹部与核心","icon":"svg:plank","color":"#13c2c2","on":true,"preset":true,"items":[{"id":"261226010000001101","name":"核心训练","icon":"svg:plank","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":true,"aliases":["核心力量训练"]},{"id":"261226010000001102","name":"平板支撑","icon":"svg:plank","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["平板撑","Plank"]},{"id":"261226010000001103","name":"健腹轮","icon":"svg:ab-wheel","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["腹肌轮","腹肌滚轮"]},{"id":"261226010000001104","name":"仰卧起坐","icon":"svg:sit-up","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["仰卧坐起"]},{"id":"261226010000001105","name":"卷腹","icon":"svg:sit-up","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["仰卧卷腹"]},{"id":"261226010000001106","name":"反向屈腿卷腹","icon":"svg:reverse-crunch","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["反向卷腹","反卷腹"]},{"id":"261226010000001107","name":"俄罗斯转体","icon":"svg:sit-up","color":"#13c2c2","on":true,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["俄式转体"]},{"id":"261226010000001108","name":"仰卧举腿","icon":"svg:reverse-crunch","color":"#13c2c2","on":false,"preset":true,"parent":"261226010000001100","minutes":false,"aliases":["仰卧抬腿"]}]},
  {"id":"261226010000001200","name":"其他运动","icon":"mdi:star","color":"#722ed1","on":false,"preset":true,"items":[{"id":"261226010000001201","name":"拳击","icon":"mdi:boxing-glove","color":"#722ed1","on":true,"preset":true,"parent":"261226010000001200","minutes":true,"aliases":["Boxing"]},{"id":"261226010000001202","name":"轮滑","icon":"mdi:roller-skate","color":"#722ed1","on":true,"preset":true,"parent":"261226010000001200","minutes":true,"aliases":["溜旱冰","旱冰"]},{"id":"261226010000001203","name":"滑板","icon":"mdi:skateboarding","color":"#722ed1","on":true,"preset":true,"parent":"261226010000001200","minutes":true,"aliases":[]},{"id":"261226010000001204","name":"其他","icon":"mdi:star","color":"#722ed1","on":true,"preset":true,"parent":"261226010000001200","minutes":false,"aliases":["其他运动"]}]}
];
const swatches = ["#000000","#4ecdc4","#1890ff","#6366f1","#a855f7","#ec4899","#ef4444","#f97316","#eab308","#22c55e","#64748b","#ffffff"];
const pictures = {
  "mdi:run": "跑步",
  "svg:uphill-walk": "爬坡",
  "mdi:bike": "骑行",
  "mdi:swim": "游泳",
  "mdi:dumbbell": "哑铃",
  "svg:ab-wheel": "健腹轮",
  "svg:plank": "平板支撑",
  "svg:push-up": "俯卧撑",
  "svg:sit-up": "仰卧起坐",
  "svg:pull-up": "引体向上",
  "svg:chin-up": "反手引体向上",
  "svg:bench-press": "卧推",
  "svg:pec-deck": "蝴蝶机夹胸",
  "svg:barbell-curl": "杠铃弯举",
  "svg:reverse-crunch": "反向卷腹",
  "svg:lat-pulldown": "高位下拉",
  "svg:seated-row": "坐姿划船",
  "svg:dumbbell-shoulder-press": "哑铃推举",
  "svg:dumbbell-lateral-raise": "哑铃侧平举",
  "svg:cable-face-pull": "绳索面拉",
  "svg:leg-press": "腿举",
  "svg:leg-extension": "腿屈伸",
  "svg:leg-curl": "腿弯举",
  "svg:romanian-deadlift": "罗马尼亚硬拉",
  "svg:hip-thrust": "臀推",
  "svg:cable-triceps-pushdown": "绳索下压",
  "svg:elliptical-trainer": "椭圆机",
  "mdi:weight-lifter": "举重",
  "mdi:yoga": "瑜伽",
  "mdi:basketball": "篮球",
  "mdi:soccer": "足球",
  "mdi:tennis": "网球",
  "mdi:badminton": "羽毛球",
  "mdi:table-tennis": "乒乓球",
  "mdi:volleyball": "排球",
  "mdi:baseball": "棒球",
  "mdi:golf": "高尔夫",
  "mdi:bowling": "保龄球",
  "mdi:hiking": "徒步",
  "mdi:jump-rope": "跳绳",
  "mdi:skateboarding": "滑板",
  "mdi:roller-skate": "轮滑",
  "mdi:snowboard": "单板滑雪",
  "mdi:ski": "双板滑雪",
  "mdi:boxing-glove": "拳击",
  "mdi:karate": "空手道",
  "mdi:sword-cross": "击剑",
  "mdi:arm-flex": "手臂训练",
  "mdi:human-handsup": "拉伸",
  "mdi:shoe-sneaker": "运动鞋",
  "mdi:tshirt-crew": "运动服",
  "mdi:water": "饮水",
  "mdi:fire": "热量",
  "mdi:heart-pulse": "心率",
  "mdi:stopwatch": "秒表",
  "mdi:timer": "计时器",
  "mdi:whistle": "哨子",
  "mdi:medal": "奖牌",
  "mdi:trophy": "奖杯",
  "mdi:flag-checkered": "终点",
  "mdi:target": "目标",
  "mdi:star": "星标",
  "mdi:lightning-bolt": "能量",
  "mdi:walk": "散步"
};
const symbols = `
<symbol id="lucide-chevron-left" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m15 18l-6-6l6-6"/></symbol>
<symbol id="lucide-chevron-right" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"/></symbol>
<symbol id="lucide-chevron-down" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 9l6 6l6-6"/></symbol>
<symbol id="lucide-plus" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14m-7-7v14"/></symbol>
<symbol id="lucide-x" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 6L6 18M6 6l12 12"/></symbol>
<symbol id="lucide-funnel" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/></symbol>
<symbol id="lucide-search" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="m21 21l-4.34-4.34"/><circle cx="11" cy="11" r="8"/></g></symbol>
<symbol id="lucide-settings-2" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M14 17H5M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></g></symbol>
<symbol id="lucide-pencil" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4"/></symbol>
<symbol id="lucide-ellipsis" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></g></symbol>
<symbol id="lucide-check" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 6L9 17l-5-5"/></symbol>
<symbol id="lucide-circle-question-mark" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m.08 4h.01"/></g></symbol>
<symbol id="lucide-layout-grid" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></g></symbol>
<symbol id="lucide-clock" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M12 6v6l4 2"/><circle cx="12" cy="12" r="10"/></g></symbol>
<symbol id="lucide-moon" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></symbol>
<symbol id="lucide-sun" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></g></symbol>
<symbol id="lucide-arrow-left-right" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 3L4 7l4 4M4 7h16m-4 14l4-4l-4-4m4 4H4"/></symbol>
<symbol id="lucide-rotate-cw" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></g></symbol>
<symbol id="lucide-activity" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></symbol>
<symbol id="lucide-list-checks" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 5h8m-8 7h8m-8 7h8M3 17l2 2l4-4M3 7l2 2l4-4"/></symbol>
<symbol id="lucide-circle-check" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12l2 2l4-4"/></g></symbol>
<symbol id="lucide-trash-2" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 11v6m4-6v6m5-11v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></symbol>
<symbol id="lucide-square-pen" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/></g></symbol>
<symbol id="lucide-heart" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676a.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/></symbol>
<symbol id="lucide-settings" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0a2.34 2.34 0 0 0 3.319 1.915a2.34 2.34 0 0 1 2.33 4.033a2.34 2.34 0 0 0 0 3.831a2.34 2.34 0 0 1-2.33 4.033a2.34 2.34 0 0 0-3.319 1.915a2.34 2.34 0 0 1-4.659 0a2.34 2.34 0 0 0-3.32-1.915a2.34 2.34 0 0 1-2.33-4.033a2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></g></symbol>
<symbol id="lucide-undo-2" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/></g></symbol>
<symbol id="mdi-run" viewBox="0 0 24 24"><path fill="currentColor" d="M13.5 5.5c1.09 0 2-.92 2-2a2 2 0 0 0-2-2c-1.11 0-2 .88-2 2c0 1.08.89 2 2 2M9.89 19.38l1-4.38L13 17v6h2v-7.5l-2.11-2l.61-3A7.3 7.3 0 0 0 19 13v-2c-1.91 0-3.5-1-4.31-2.42l-1-1.58c-.4-.62-1-1-1.69-1c-.31 0-.5.08-.81.08L6 8.28V13h2V9.58l1.79-.7L8.19 17l-4.9-1l-.4 2z"/></symbol>
<symbol id="svg-uphill-walk" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path d="M28 14.5 29 11.5A5.6 5.6 0 1 1 33.5 13.5L33 16 40 20.5 47 13.5A3 3 0 0 1 51.2 17.7L42 26.5Q40.5 28 38.5 26.5L32 22 29 29H34.5Q38 29 38 32.5V41L39.5 41.8Q42 42.5 42 45H32V35L25 36 20 46 12.5 54 15 55Q17 55.5 17 58H7Q4 57 6 54L14 43 18.5 32 23 21.5 18 23 13.5 32A2.5 2.5 0 0 1 9 30L13.5 19.5Q14 18 15.5 17.7L25 15Q26 14.5 28 14.5Z"/> <path d="M4 60H24V47H46V34H60" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g></symbol>
<symbol id="mdi-bike" viewBox="0 0 24 24"><path fill="currentColor" d="M5 20.5A3.5 3.5 0 0 1 1.5 17A3.5 3.5 0 0 1 5 13.5A3.5 3.5 0 0 1 8.5 17A3.5 3.5 0 0 1 5 20.5M5 12a5 5 0 0 0-5 5a5 5 0 0 0 5 5a5 5 0 0 0 5-5a5 5 0 0 0-5-5m9.8-2H19V8.2h-3.2l-1.94-3.27c-.29-.5-.86-.83-1.46-.83c-.47 0-.9.19-1.2.5L7.5 8.29C7.19 8.6 7 9 7 9.5c0 .63.33 1.16.85 1.47L11.2 13v5H13v-6.5l-2.25-1.65l2.32-2.35m5.93 13a3.5 3.5 0 0 1-3.5-3.5a3.5 3.5 0 0 1 3.5-3.5a3.5 3.5 0 0 1 3.5 3.5a3.5 3.5 0 0 1-3.5 3.5m0-8.5a5 5 0 0 0-5 5a5 5 0 0 0 5 5a5 5 0 0 0 5-5a5 5 0 0 0-5-5m-3-7.2c1 0 1.8-.8 1.8-1.8S17 1.2 16 1.2S14.2 2 14.2 3S15 4.8 16 4.8"/></symbol>
<symbol id="mdi-swim" viewBox="0 0 24 24"><path fill="currentColor" d="M2 18c2.22-1 4.44-2 6.67-2c2.22 0 4.44 2 6.66 2c2.23 0 4.45-2 6.67-2v3c-2.22 0-4.44 2-6.67 2c-2.22 0-4.44-2-6.66-2c-2.23 0-4.45 1-6.67 2zm6.67-5c-.78 0-1.55.12-2.32.32l4.92-3.44l-1.04-1.24c-.14-.17-.23-.4-.23-.64c0-.34.17-.65.44-.83l5.72-4l1.15 1.63l-4.84 3.39l5.23 6.23c-.79.33-1.58.58-2.37.58c-2.22 0-4.44-2-6.66-2M18 7a2 2 0 0 1 2 2a2 2 0 0 1-2 2a2 2 0 0 1-2-2a2 2 0 0 1 2-2"/></symbol>
<symbol id="mdi-dumbbell" viewBox="0 0 24 24"><path fill="currentColor" d="M20.57 14.86L22 13.43L20.57 12L17 15.57L8.43 7L12 3.43L10.57 2L9.14 3.43L7.71 2L5.57 4.14L4.14 2.71L2.71 4.14l1.43 1.43L2 7.71l1.43 1.43L2 10.57L3.43 12L7 8.43L15.57 17L12 20.57L13.43 22l1.43-1.43L16.29 22l2.14-2.14l1.43 1.43l1.43-1.43l-1.43-1.43L22 16.29z"/></symbol>
<symbol id="svg-ab-wheel" viewBox="0 0 300 200"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path opacity=".3" d="M46 173h199a4 4 0 0 1 0 8H46a4 4 0 0 1 0-8Z" /> <circle cx="208" cy="47" r="21" /> <path d="M72 139c-5-6-11-5-15 1l-15 23c-4 7 3 13 9 8l15-12 12-9Zm36 2 2 13-23-11c-8-4-17 0-20 8s1 13 9 15l40 8c14 3 23-4 22-18l-1-14Z" /> <path opacity=".55" d="m114 94 22 22 4 31-34 2-6-29c-2-10 3-19 14-26Z" /> <path fill-rule="evenodd" d="m114 91 24 24 4 34-38 3-6-31c-2-13 4-23 16-30Zm0 7c-9 6-13 13-11 22l5 27 29-2-3-28Z" /> <path d="m114 94 43-32c11-8 23-8 30 1 6 7 5 15-2 23l-17 11-5-15a2.5 2.5 0 0 0-5 2l6 15-29 20c-5 3-9 1-12-3Z" /> <path d="m174 80 14-7 15 34 27 38c3 5 2 10-2 13s-9 1-12-3l-32-38Zm21-8 9 13 10 24 22 29-7 6-24-37Z" /> <path fill-rule="evenodd" d="M230 133a25 25 0 1 1-25 34l8-3a17 17 0 1 0 19-23Zm1 13a12 12 0 1 1-11 17c7 0 12-5 11-12Z" /> <path d="M208 150h3a7 7 0 0 1 0 14h-3a7 7 0 0 1 0-14Zm52 1h3a7 7 0 0 1 0 14h-3a33 33 0 0 0 0-14Z" /></g></symbol>
<symbol id="svg-plank" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="53" cy="31" r="5.5" /> <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"> <path stroke-width="8" d="m43 39-17 3" /> <path stroke-width="6" d="m26 42-17 3-3 5" /> <path stroke-width="5.5" d="M43 40v10h14" /> <path stroke-width="2" opacity=".25" d="M4 55h56" /> </g></g></symbol>
<symbol id="svg-push-up" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="53" cy="16" r="5.5" /> <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"> <path stroke-width="8" d="m43 24-17 9" /> <path stroke-width="6" d="m26 33-17 9-3 8" /> <path stroke-width="5.5" d="M43 25v25" /> <path stroke-width="3.5" d="M42 50h4" /> <path stroke-width="2" opacity=".25" d="M4 55h56" /> </g></g></symbol>
<symbol id="svg-sit-up" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="12" cy="18" r="6"/> <path d="M10 26c-5 7 2 21 15 25 4 1 7-1 10-5l10-14 8 17h7v5H50c-2 0-3-1-4-3l-7-13-8 14c-2 3-6 4-10 2C9 49 4 39 6 30Z"/> <path d="M12 29 37 24l7-3" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></g></symbol>
<symbol id="svg-pull-up" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path d="M9 7h46" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/> <circle cx="32" cy="13.5" r="4.7"/> <path d="M32 20h-4q-1.8 0-3.5-.7l-4.9-2q-.8-.3-.8-1.4V7a1.8 1.8 0 0 0-3.6 0v10.6q0 2.4 2.2 3.3l5.7 2.3q1.9.8 2.1 2.8L26.7 33.5V58a2.3 2.3 0 0 0 4.6 0V35h1.4v23a2.3 2.3 0 0 0 4.6 0V33.5L38.8 26q.2-2 2.1-2.8l5.7-2.3q2.2-.9 2.2-3.3V7a1.8 1.8 0 0 0-3.6 0v8.9q0 1.1-.8 1.4l-4.9 2q-1.7.7-3.5.7Z"/></g></symbol>
<symbol id="svg-chin-up" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path d="M9 7h46" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/> <circle cx="32" cy="13.5" r="4.7"/> <path d="M32 20h-4q-1.5 0-3 .6l-1.6.7q-.4.2-.4-.4L23.8 7a1.8 1.8 0 0 0-3.6 0l-1 16q-.2 3.6 3 2.7l1.5-.5q1.4-.4 1.6 1.2L26.7 33.5V58a2.3 2.3 0 0 0 4.6 0V35h1.4v23a2.3 2.3 0 0 0 4.6 0V33.5L38.7 26.4q.2-1.6 1.6-1.2l1.5.5q3.2.9 3-2.7l-1-16a1.8 1.8 0 0 0-3.6 0l.8 13.9q0 .6-.4.4l-1.6-.7q-1.5-.6-3-.6Z"/></g></symbol>
<symbol id="svg-bench-press" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="10" cy="40" r="5"/> <path d="M17 40q10-4 24 0v7H18Z"/> <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"> <path stroke-width="6" d="m40 43 12 1v13h7M23 39l3-19"/> <path stroke-width="4" d="M4 49h38M8 50v10m30-10v10M8 57h30"/> <path stroke-width="3" d="M26 13h9"/> </g> <rect x="29" y="5" width="7" height="17" rx="3"/> <path fill-rule="evenodd" d="M26 2a11 11 0 1 0 0 22 11 11 0 0 0 0-22Zm0 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z"/> <circle cx="26" cy="13" r="4"/></g></symbol>
<symbol id="svg-pec-deck" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path fill-rule="evenodd" d="M19.33 2.99c-.48.12-.69.5-.69 1.27 0 .97.3 1.29 1.22 1.29h.54v.41c0 .4-.01.42-.17.46-.09.02-.27.14-.39.27-.13.13-.29.22-.38.22-.88 0-3.76 1.06-4.8 1.77-1.44.97-1.5 1.51-.46 4.48 2.7 7.77 2.55 7.16 2.55 9.94v2.24h.38c.2 0 .43.01.5.03.1.03.16-.02.26-.21q.14-.24.38-.37l.24-.12v-2.02c0-2.8-.04-3.05-1.02-6.62a92 92 0 0 0-1.17-4.08c-.52-1.69-.53-1.6.36-2.05 1.05-.53 3.18-1.16 3.43-1.01.08.05.53.07 1.27.08 1.88 0 1.97-.06 1.94-1.31-.03-.87-.15-1.14-.56-1.25-.13-.03-.15-.07-.15-.45v-.41h17.45v.41c0 .4 0 .42-.2.45-.1.02-.28.13-.4.23l-.21.2-.02.77c-.02.88.05 1.08.47 1.28a9 9 0 0 0 2.9-.03c.43-.28 4.8.85 5.38 1.39.25.22.24.38-.1 1.43a76 76 0 0 0-1.43 5.3c-.69 2.74-.67 2.58-.7 5.3l-.04 2.37.25.13c.14.07.32.24.4.36l.15.23.47-.02.48-.02.04-2.42c.06-3-.09-2.39 2.17-9.26 1-3.07 1.02-3.2.68-3.9-.62-1.32-3.31-2.46-6.68-2.84-.62-.07-.74-.1-.92-.26-.11-.1-.27-.2-.34-.22-.12-.04-.14-.1-.14-.47v-.41h1.26c1.8 0 1.96-.12 1.92-1.35-.02-.75-.1-.94-.51-1.14-.22-.11-25.18-.18-25.61-.07m4.13 3.37c.31.31.38.55.39 1.35 0 1.11-.23 1.48-1.12 1.77-.1.03-.12.24-.12 3.13v3.1l.15-.04c.08-.03.81-.07 1.63-.08l1.48-.03V6.13h-2.62zm6.8 6.09c-3.11.62-4.2 4.56-1.9 6.93l.5.52-.01.83-.02.84-.37.15c-.2.08-.6.17-.88.2a4.2 4.2 0 0 0-3.19 1.94c-.16.26-.33.44-.6.6a8 8 0 0 0-1.65 1.61l-.32.44.29.28c.16.15.34.37.4.49l.11.22-.22-.17c-.5-.39-.93-.52-1.8-.56l-.82-.03-.03-.6c-.03-.58-.05-.62-.25-.82-.28-.28-.92-.32-1.12-.06-.18.22-.16.26.13.38.47.18.61.43.57.97-.02.32 0 .5.05.62.12.2.12.66 0 .93q-.08.22-.02.33c.06.1.05.55-.02.91-.06.3 1.89.9 2.9.9 1.35.01 3.31-1.15 4.76-2.79.88-1 1-1.34.72-1.92-.13-.26-.13-.26.15-.17 1.02.34.45 1.73-1.34 3.31l-.34.3.1.35c.05.2.3.97.55 1.72.56 1.72.67 2.3.62 3.25a6 6 0 0 1-.51 2.53c-1.3 1.94-1.38 4.59-.17 5.33.55.35 2.81.8 5.07 1.03l.77.1s-.12.25-.28.53a8 8 0 0 0-1.03 5.88c.26 1.63.35 2.6.35 3.94 0 1.46 0 1.46-.5 2.94-.7 2.07-.72 2.99-.08 3.27 2.45 1.08 7.3 1.56 7.95.78.57-.67.16-1.46-1.18-2.26a10 10 0 0 1-3.05-2.52l-.37-.49.08-.67c.15-1.23 1.02-5.6 2.06-10.31.6-2.69.6-3.21.09-3.96-.59-.86-2.37-1.93-4.68-2.81l-.75-.29.39.05c2.22.23 4.85 1.57 5.6 2.85.36.61.46 1.62.26 2.59q-.1.48-.04.53c.1.1 3.08.14 4.52.05a15 15 0 0 1 1.26-.05c.02.02-.1.27-.24.57-.97 1.91-1.07 3.03-.55 5.72.55 2.86.58 4.39.1 5.57-.73 1.84-.98 3.4-.6 3.69.5.37 7.4.73 8.01.41.38-.2.5-.8.27-1.31-.15-.33-.4-.53-1.4-1.08a15 15 0 0 1-2.43-1.64c-.83-.7-.77-.54-.6-1.62.37-2.47.88-5.63 1.1-6.98.97-5.68.86-6.08-2.14-7.43a32 32 0 0 0-9.18-2.34q-1.12-.14-.21-.42l.24-.07-.02-1.42a9 9 0 0 1 .47-3.62c.8-2.8.89-4.61.32-6.64-.07-.26.1 0 .4.6.38.77.56 1.46.6 2.29l.04.67.9.45c2.29 1.15 3.46 1.3 6.4.87.72-.11.76-.13.71-.25a4 4 0 0 1-.02-.98c0-.1-.03-.34-.07-.52-.07-.3-.07-.36.06-.64.1-.24.12-.35.07-.48-.2-.5.2-1.2.67-1.2.2 0 .2-.15 0-.33-.64-.56-1.38-.05-1.38.96v.5l-.41-.04a16 16 0 0 0-2.48-.15l-.52.04-.33-.3a15 15 0 0 0-2.6-1.7 2 2 0 0 1-.46-.33 5.6 5.6 0 0 0-3.25-2.13c-1.66-.4-1.67-.4-1.67-1.56v-.6l.25-.13a4.6 4.6 0 0 0 1.8-2.7 3.94 3.94 0 0 0-4.56-4.67m-7.35 3.74c-.37.13-.57.3-.75.62l-.17.3v8.23c.02 0 .24-.22.5-.48.27-.27.67-.6.9-.75.31-.2.47-.36.61-.61a4.7 4.7 0 0 1 3.53-2.14c.19 0 .43-.03.54-.07l.2-.07v-1.09l-.4-.41a4.4 4.4 0 0 1-1.27-2.96l-.03-.67h-1.7c-1.3 0-1.77.03-1.96.1m-6.64 9.58c-.37.1-.59.54-.49 1q.06.25 0 .39c-.09.16-.09.6 0 .82.04.1.08.38.09.61.03.77.29.98 1.22.98 1.26 0 1.65-.16 1.65-.66 0-.4-.12-.45-.9-.45q-1.03 0-.92-.14c.02-.03.34-.05.7-.05.84 0 1.06-.07 1.15-.37.15-.45-.07-.74-.55-.74a6 6 0 0 1-1.34-.13c0-.03.36-.06.79-.08.89-.04 1.04-.1 1.04-.48q-.02-.5-.62-.6a10 10 0 0 0-1.82-.1m30.28.03q-1.24.15-.96.84c.1.25.37.32 1.16.32.72 0 .83.13.13.15-1.14.02-1.13.02-1.29.18-.17.17-.17.58 0 .79.1.13.18.15.8.17 1.22.04 1.14.2-.12.2-.6.01-.74.1-.74.45 0 .51.2.6 1.37.65 1.21.05 1.4-.08 1.5-.98.02-.26.08-.58.11-.73a1 1 0 0 0 0-.51 2 2 0 0 1-.02-.62c.1-.88-.36-1.09-1.94-.9m-21.56 3.92a6 6 0 0 1-2.79 1.14c-.23 0-.24.1-.24 12.98 0 6.44-.01 11.73-.03 11.74-.02.03-3.52.72-4.55.9-1 .18-1.21.4-1.21 1.36 0 1.4.48 1.55 3.08 1 1.96-.4 8-1.6 9.32-1.84 1.5-.27 1.65-.4 1.67-1.35q.02-1.29-1.01-1.29c-.3 0-2.17.3-2.84.45-.58.13-.52.61-.52-4.2v-4.26h-.7c-1.57 0-1.97-.44-1.97-2.2 0-1.74.4-2.28 1.68-2.29.3 0 .53-.02.53-.05 0-.02-.06-.24-.14-.47-.4-1.21-.02-3.23.85-4.58.37-.57.5-1.24.5-2.68V33l-.35-1.08-.54-1.77c-.24-.8-.22-.79-.74-.4m-7.44.24-.8.06v3.11l.16.16c.3.3 1.37.2 1.53-.14.1-.24.1-3.28-.01-3.27zm28.17 1.5v1.6l.17.2c.24.27 1.17.3 1.43.03l.16-.16v-3.11l-.73-.04a8 8 0 0 1-.88-.08l-.15-.04zM24.27 42.5c-.38.24-.43.36-.5 1.06-.17 1.81.12 2.27 1.45 2.27.37 0 1.54.05 2.6.1s2.12.1 2.36.1h.43l.14-.44c.08-.24.29-.74.46-1.1.36-.79.46-.68-.78-.84-1.84-.23-3.96-.77-4.36-1.1-.25-.22-1.47-.25-1.8-.05m12.58 2.27c-.14.43-.26.9-.29 1.03l-.04.25.75-.05c1.91-.11 2.14-.26 2.14-1.39v-.54h-.77c-.43 0-.95-.01-1.16-.04l-.39-.04z"/></g></symbol>
<symbol id="svg-barbell-curl" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="32" cy="9" r="6"/> <path d="M25 18q7-3 14 0l-2 22H27Z"/> <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"> <path stroke-width="6" d="m24 21-3 13 4-5m15-8 3 13-4-5"/> <path stroke-width="7" d="m29 42-3 17h-3m12-17 3 17h3"/> <path stroke-width="2.5" d="M5 28h54"/> <path stroke-width="6" d="M11 21v14m42-14v14"/> <path stroke-width="3" d="M6 24v8m52-8v8"/> </g></g></symbol>
<symbol id="svg-reverse-crunch" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="9" cy="46" r="5.5"/> <path d="M16 45q6-6 16-3l7-3 6 5q-7 10-22 7l-7-1Z"/> <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"> <path stroke-width="7" d="M41 44q5-3 1-8L32 23l18 1 5-7"/> <path stroke-width="4" d="m19 49 18 4h18"/> </g></g></symbol>
<symbol id="svg-lat-pulldown" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M9 58h48M55 57V5H32v7M18 12h28M22 46h20M32 47v10" stroke-width="3"/> <circle cx="32" cy="23" r="5" fill="currentColor" stroke="none"/> <path d="M32 33v9m0-8-14-9V13m14 21 14-9V13M32 42l-10 4v11m10-15 10 4v11" stroke-width="5"/> </g></g></symbol>
<symbol id="svg-seated-row" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M6 57h52M56 56V23M56 34H27M12 43h17m-12 1v12M47 47l6-10" stroke-width="3"/> <circle cx="20" cy="14" r="5" fill="currentColor" stroke="none"/> <path d="M21 24v14l15 3 12 6M21 26l-9 7 15 1" stroke-width="5"/> <path d="M27 31v6" stroke-width="3"/> </g></g></symbol>
<symbol id="svg-dumbbell-shoulder-press" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <circle cx="32" cy="23" r="5" fill="currentColor" stroke="none"/> <path d="M32 32v14m0-12-12-6V14m12 20 12-6V14M32 46l-8 12m8-12 8 12" stroke-width="5"/> <path d="M13 12h14m10 0h14M14 8v8m12-8v8m12-8v8m12-8v8" stroke-width="4"/> </g></g></symbol>
<symbol id="svg-dumbbell-lateral-raise" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <circle cx="32" cy="12" r="5" fill="currentColor" stroke="none"/> <path d="M32 22v20m0-17L9 29m23-4 23 4M32 42l-9 16m9-16 9 16" stroke-width="5"/> <path d="M7 23v12m50-12v12M4 24h6m-6 10h6m44-10h6m-6 10h6" stroke-width="3"/> </g></g></symbol>
<symbol id="svg-cable-face-pull" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M6 57V9m0 8h7l22 1m0 0 6-3m-6 3 6 4M3 57h10" stroke-width="3"/> <circle cx="45" cy="12" r="5" fill="currentColor" stroke="none"/> <path d="M44 23v17m0-16 12 2-14-7M44 40l-9 17m9-17 9 17" stroke-width="5"/> </g></g></symbol>
<symbol id="svg-leg-press" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="m5 31 13 17h13M11 57h46M18 49l-4 8m15-8 5 8M42 10l17 12M55 20l-15 34" stroke-width="3"/> <circle cx="10" cy="22" r="5" fill="currentColor" stroke="none"/> <path d="m15 30 11 13 12-9 7-14" stroke-width="5"/> <path d="m44 17 6 4" stroke-width="4"/> </g></g></symbol>
<symbol id="svg-leg-extension" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M11 23v19h24M16 43v14m16-14v14M11 57h27" stroke-width="3"/> <circle cx="20" cy="12" r="5" fill="currentColor" stroke="none"/> <path d="M20 22v14h31l7 3M23 27l5 10" stroke-width="5"/> <path d="M49 33v9" stroke-width="6"/> </g></g></symbol>
<symbol id="svg-leg-curl" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M8 41h40M14 42v14m29-14v14M10 56h38" stroke-width="3"/> <circle cx="10" cy="29" r="5" fill="currentColor" stroke="none"/> <path d="M19 33h24l4-17 8-2M21 35l-7 10" stroke-width="5"/> <path d="m44 18 8 2" stroke-width="6"/> </g></g></symbol>
<symbol id="svg-romanian-deadlift" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <circle cx="46" cy="22" r="5" fill="currentColor" stroke="none"/> <path d="M18 30 37 20M18 30l7 14-2 13h9M36 25l-1 23" stroke-width="5"/> <path d="M27 48h24m-20-6v12m16-12v12" stroke-width="4"/> </g></g></symbol>
<symbol id="svg-hip-thrust" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M5 34h18M9 35v20m10-20v20M5 55h18" stroke-width="3"/> <circle cx="9" cy="23" r="5" fill="currentColor" stroke="none"/> <path d="M18 28h32v25h8M21 27l9-5 6 4" stroke-width="5"/> <circle cx="36" cy="27" r="7" stroke-width="3"/> <path d="M28 27h16" stroke-width="3"/> </g></g></symbol>
<symbol id="svg-cable-triceps-pushdown" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <path d="M55 57V6H39L32 39m0 0-4 6m4-6 8 5M49 57h11" stroke-width="3"/> <circle cx="21" cy="11" r="5" fill="currentColor" stroke="none"/> <path d="M21 21l-2 18m3-16 3 11 3 11M19 39l-6 18m6-18 10 18" stroke-width="5"/> </g></g></symbol>
<symbol id="svg-elliptical-trainer" viewBox="0 0 64 64"><g xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><g stroke-linecap="round" stroke-linejoin="round"> <circle cx="26" cy="10" r="5" fill="currentColor" stroke="none"/> <path d="M25 20v13m1-12 8 7 10-7M25 33l-9 11-3 8m12-19 12 6-2 10" stroke-width="4.5"/> <path d="M45 13 39 49M51 19l-5 33M8 54h10m12-3h10M13 54l33-2M5 59h54M10 58l4-4m32-2 9 6" stroke-width="3"/> <ellipse cx="49" cy="51" rx="8" ry="6" stroke-width="3"/> </g></g></symbol>
<symbol id="mdi-weight-lifter" viewBox="0 0 24 24"><path fill="currentColor" d="M12 5c-1.11 0-2 .89-2 2s.89 2 2 2s2-.89 2-2s-.89-2-2-2m10-4v5h-2V4H4v2H2V1h2v2h16V1zm-7 10.26V23h-2v-5h-2v5H9V11.26C6.93 10.17 5.5 8 5.5 5.5V5h2v.5C7.5 8 9.5 10 12 10s4.5-2 4.5-4.5V5h2v.5c0 2.5-1.43 4.67-3.5 5.76"/></symbol>
<symbol id="mdi-yoga" viewBox="0 0 24 24"><path fill="currentColor" d="M13 2a2 2 0 1 0 0 4c1.11 0 2-.89 2-2a2 2 0 0 0-2-2M4 7v2h6v6l-5.07 5.07l1.41 1.43l6.72-6.73L17 17.13V21h2v-4.43c0-.36-.18-.68-.5-.86L15 13.6V9h6V7z"/></symbol>
<symbol id="mdi-basketball" viewBox="0 0 24 24"><path fill="currentColor" d="M2.34 14.63c.6-.22 1.22-.33 1.88-.33q2.01 0 3.51 1.26L4.59 18.7a10.6 10.6 0 0 1-2.25-4.07M15.56 9.8c1.97 1.47 4.1 1.83 6.38 1.08c.03.21.06.59.06 1.12c0 1.03-.25 2.18-.72 3.45c-.47 1.26-1.05 2.28-1.73 3.05l-6.33-6.31zm-6.79 6.84c1.06 1.53 1.28 3.2.65 5.02c-1.42-.41-2.69-1.05-3.75-1.93zm3.42-3.42l6.31 6.33c-2.17 1.9-4.72 2.7-7.62 2.39c.21-.66.32-1.38.32-2.16c0-.62-.14-1.35-.42-2.18s-.61-1.51-.98-2.04zM8.81 14.5a6.7 6.7 0 0 0-3.23-1.59c-1.22-.23-2.39-.16-3.52.22c-.03-.22-.06-.6-.06-1.13c0-1.03.25-2.18.72-3.45c.47-1.26 1.05-2.28 1.73-3.05l6.66 6.69zm6.75-6.77c-1.34-1.65-1.65-3.45-.93-5.39c.62.16 1.33.46 2.13.92c.79.45 1.44.9 1.94 1.33zm6.1 1.65c-.6.21-1.22.32-1.88.32c-1.09 0-2.14-.32-3.14-.98l3.09-3.05c.88 1.1 1.52 2.33 1.93 3.71m-9.47 1.73L5.5 4.45c2.17-1.9 4.72-2.7 7.63-2.39q-.33.99-.33 2.16c0 .72.16 1.53.49 2.44c.33.9.71 1.62 1.21 2.15z"/></symbol>
<symbol id="mdi-soccer" viewBox="0 0 24 24"><path fill="currentColor" d="m16.93 17.12l-.8-1.36l1.46-4.37l1.41-.47l1 .75v.14c0 .07.03.13.03.19c0 1.97-.66 3.71-1.97 5.21zM9.75 15l-1.37-4.03L12 8.43l3.62 2.54L14.25 15zM12 20.03c-.88 0-1.71-.14-2.5-.42l-.69-1.51l.66-1.1h5.11l.61 1.1l-.69 1.51c-.79.28-1.62.42-2.5.42m-6.06-2.82c-.53-.62-.99-1.45-1.38-2.46c-.39-1.02-.59-1.94-.59-2.75c0-.06.03-.12.03-.19v-.14l1-.75l1.41.47l1.46 4.37l-.8 1.36zM11 5.29v1.4L7 9.46l-1.34-.42l-.42-1.36C5.68 7 6.33 6.32 7.19 5.66s1.68-1.09 2.46-1.31zm3.35-.94c.78.22 1.6.65 2.46 1.31S18.32 7 18.76 7.68l-.42 1.36l-1.34.43l-4-2.77V5.29zm-9.42.58C3 6.89 2 9.25 2 12s1 5.11 2.93 7.07S9.25 22 12 22s5.11-1 7.07-2.93S22 14.75 22 12s-1-5.11-2.93-7.07S14.75 2 12 2S6.89 3 4.93 4.93"/></symbol>
<symbol id="mdi-tennis" viewBox="0 0 24 24"><path fill="currentColor" d="M18 15a4 4 0 0 1 4 4a4 4 0 0 1-4 4a4 4 0 0 1-4-4a4 4 0 0 1 4-4m0 2a2 2 0 0 0-2 2a2 2 0 0 0 2 2a2 2 0 0 0 2-2a2 2 0 0 0-2-2M6.05 14.54s1.41-1.42 1.42-4.24c-.36-2.19.5-4.76 2.47-6.72C12.87.65 17.14.17 19.5 2.5c2.33 2.36 1.85 6.63-1.08 9.56c-1.96 1.97-4.53 2.83-6.72 2.47c-2.82.01-4.24 1.42-4.24 1.42l-4.24 4.24l-1.41-1.41zM18.07 3.93C16.5 2.37 13.5 2.84 11.35 5c-2.14 2.14-2.62 5.15-1.06 6.71c1.57 1.56 4.57 1.08 6.71-1.06c2.16-2.15 2.63-5.15 1.07-6.72"/></symbol>
<symbol id="mdi-badminton" viewBox="0 0 24 24"><path fill="currentColor" d="M12.3 2c-.97.03-1.72.84-1.69 1.8c.01.24.06.47.16.7l.29.64c.04.13-.03.27-.17.31c-.09.05-.19 0-.26-.08l-.42-.55c-.33-.42-.83-.68-1.36-.69c-.97-.02-1.77.75-1.79 1.71c-.01.42.13.82.39 1.16l.42.5h.01c.08.13.05.29-.06.37c-.09.07-.21.07-.29 0L7 7.45c-.34-.26-.75-.4-1.16-.39c-.96.02-1.73.82-1.71 1.79c.01.53.27 1.03.69 1.36l.57.44c.11.1.11.26-.01.35a.23.23 0 0 1-.26.05h-.01l-.61-.28c-.23-.09-.46-.15-.7-.16c-.96-.03-1.77.73-1.8 1.7c0 .72.4 1.38 1.06 1.66l11.39 5.07l4.59-4.59l-5.07-11.39C13.69 2.39 13 1.97 12.3 2m.83 4.1c.42-.01.8.23.96.61l3.05 6.84l-3.95-3.94l-.93-2.11c-.3-.63.16-1.38.87-1.4M9.85 8.85c.27 0 .52.1.71.3l4.81 4.81c.4.38.41 1.01.03 1.41c-.4.4-1.02.41-1.44 0l-4.81-4.81a.987.987 0 0 1-.02-1.41c.19-.2.45-.3.72-.3m-2.72 3.32c.13 0 .27.04.37.09l2.13.94l3.94 3.94l-6.86-3.05c-1.02-.44-.68-1.95.42-1.92m13.15 3.87l-4.24 4.24l.85.85c.76.75 1.86 1.04 2.89.77a3.02 3.02 0 0 0 2.12-2.12c.27-1.03-.02-2.13-.77-2.89z"/></symbol>
<symbol id="mdi-table-tennis" viewBox="0 0 24 24"><path fill="currentColor" d="M18.5 14c1.4 0 2.5 1.1 2.5 2.5S19.9 19 18.5 19S16 17.9 16 16.5s1.1-2.5 2.5-2.5M7 15s1 1 1 2v3.5c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5V17c0-1 1-2 1-2zm1-1h3s5 0 5-5s-4-7-6.5-7S3 4 3 9s5 5 5 5"/></symbol>
<symbol id="mdi-volleyball" viewBox="0 0 24 24"><path fill="currentColor" d="M19.04 4.85C17.34 3.2 15.33 2.25 13 2v3.62l9 5.18c-.28-2.3-1.27-4.3-2.96-5.95M12 22c3.44 0 6.16-1.38 8.17-4.14L17.06 16l-8.99 5.2c1.25.53 2.57.8 3.93.8m1-10.59l8.15 4.66c.44-.94.73-1.93.85-2.96l-9-5.18zm-9.12 6.4c.66.91 1.38 1.65 2.17 2.19l8.99-5.1L12 13.15zM11.04 2C10 2.09 9 2.36 8 2.8v10.35l3.04-1.74zM2 12c0 1.39.3 2.77.89 4.12L6 14.28V4c-2.67 2-4 4.65-4 8"/></symbol>
<symbol id="mdi-baseball" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2c-2.5 0-4.75.9-6.5 2.4c.5.41.91.87 1.3 1.36l1.09-.63l1 1.74l-1 .57c.56 1.09.93 2.29 1.06 3.56H10v2H8.95c-.13 1.27-.5 2.47-1.06 3.56l1 .57l-1 1.74l-1.09-.63c-.39.49-.8.95-1.3 1.36c1.75 1.5 4 2.4 6.5 2.4s4.75-.9 6.5-2.4c-.5-.41-.91-.87-1.31-1.36l-1.08.63l-1-1.74l1-.58A9.9 9.9 0 0 1 15.05 13H14v-2h1.05c.13-1.27.5-2.47 1.06-3.55l-1-.58l1-1.74l1.08.63c.4-.49.81-.95 1.31-1.36C16.75 2.9 14.5 2 12 2M4.12 5.85A9.94 9.94 0 0 0 2 12c0 2.32.79 4.45 2.12 6.15c.34-.28.64-.6.93-.93l-.62-.35l1-1.74l.73.43c.39-.79.66-1.65.77-2.56H6v-2h.93c-.11-.91-.38-1.77-.77-2.56l-.73.43l-1-1.74l.62-.35c-.29-.33-.59-.65-.93-.93m15.76 0c-.34.28-.64.6-.93.93l.62.35l-1 1.74l-.73-.43c-.39.79-.66 1.65-.77 2.56H18v2h-.93c.11.91.38 1.77.77 2.56l.73-.43l1 1.74l-.62.35c.29.33.59.65.93.93A9.94 9.94 0 0 0 22 12c0-2.32-.79-4.45-2.12-6.15"/></symbol>
<symbol id="mdi-golf" viewBox="0 0 24 24"><path fill="currentColor" d="M19.5 18a1.5 1.5 0 0 1 1.5 1.5a1.5 1.5 0 0 1-1.5 1.5a1.5 1.5 0 0 1-1.5-1.5a1.5 1.5 0 0 1 1.5-1.5M17 5.92L11 9v9.03c2.84.16 5 .97 5 1.97c0 1.1-2.69 2-6 2s-6-.9-6-2c0-.74 1.21-1.38 3-1.73V20h2V2z"/></symbol>
<symbol id="mdi-bowling" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 0 1 10 10a10 10 0 0 1-10 10A10 10 0 0 1 2 12A10 10 0 0 1 12 2m.5 9a1.5 1.5 0 0 0-1.5 1.5a1.5 1.5 0 0 0 1.5 1.5a1.5 1.5 0 0 0 1.5-1.5a1.5 1.5 0 0 0-1.5-1.5M12 5a2 2 0 0 0-2 2a2 2 0 0 0 2 2a2 2 0 0 0 2-2a2 2 0 0 0-2-2M5.93 8.5c-.55.95-.22 2.17.73 2.72c.96.56 2.18.23 2.74-.72c.55-.97.22-2.19-.74-2.74c-.95-.55-2.16-.23-2.73.74"/></symbol>
<symbol id="mdi-hiking" viewBox="0 0 24 24"><path fill="currentColor" d="M17.47 8.67H19V23h-1.53V12.6c-.8-.16-1.55-.46-2.26-.89s-1.31-.93-1.82-1.51l-.62 3.07l2.23 2.2V23h-2v-6l-2.24-2.2L8.89 23H6.73S9.86 7.22 9.89 7.09c.11-.48.33-.85.7-1.09c.37-.27.74-.4 1.12-.4q.585 0 1.08.27c.34.17.6.42.79.74l1.06 1.63c.29.54.68 1.01 1.17 1.39s1.05.67 1.66.87zM8.55 5.89L7.4 5.65c-.57-.15-1.09-.03-1.56.29c-.46.32-.74.76-.84 1.34l-.81 3.98c-.03.29.03.55.19.79s.37.37.62.41l2.21.43zM13 1c-1.1 0-2 .9-2 2s.9 2 2 2s2-.89 2-2s-.89-2-2-2"/></symbol>
<symbol id="mdi-jump-rope" viewBox="0 0 24 24"><path fill="currentColor" d="M21 4.5v6c0 .7-.5 1.4-1.2 1.5v5.3c0 1.3-.8 3.8-3.8 3.8h-1.5c.4-.4.8-.9 1-1.5h.5c2.1 0 2.2-1.9 2.2-2.2V12c-.7-.1-1.2-.7-1.2-1.5v-6c0-.8.7-1.5 1.5-1.5h1c.8 0 1.5.7 1.5 1.5m-6.2 13.7c0 1.5-1.2 2.8-2.8 2.8H8c-3 0-3.8-2.5-3.8-3.8V12c-.7-.1-1.2-.8-1.2-1.5v-6C3 3.7 3.7 3 4.5 3h1C6.3 3 7 3.7 7 4.5v6c0 .7-.5 1.4-1.2 1.5v5.3c0 .4.1 2.2 2.2 2.2h1.6q-.3-.6-.3-1.2v-10c0-1.5 1.2-2.8 2.8-2.8s2.7 1.2 2.7 2.8m-1.6-.1c0-.6-.5-1.2-1.2-1.2s-1.2.6-1.2 1.2v10c0 .7.6 1.2 1.2 1.2s1.2-.6 1.2-1.2z"/></symbol>
<symbol id="mdi-skateboarding" viewBox="0 0 24 24"><path fill="currentColor" d="M19.78 18.39c.15.15.22.31.22.49c0 .12-.06.29-.18.44c-.38.53-.86.94-1.45 1.24c-.59.29-1.22.44-1.9.44H7.53c-.71 0-1.36-.15-1.94-.44c-.59-.3-1.09-.71-1.46-1.24a.83.83 0 0 1-.13-.44c0-.18.07-.34.2-.49s.3-.22.51-.22c.23 0 .42.1.57.33c.41.5.94.86 1.59 1.04l2.95-3.58l-1.28-3.89c-.18-.57-.1-1.07.22-1.57L11 6.86H8.8L7 9.77L5.41 8.76L7.75 5h5.37c.42 0 .75.12 1.02.35c.26.24.44.45.53.62l.48 1.15C15.5 7.89 16 8.5 16.7 9c.7.45 1.48.69 2.33.69v1.9c-1.09 0-2.08-.27-3-.8a6.1 6.1 0 0 1-2.16-2.08l-1.71 2.7l4.05 2.52v5.66h.26c.45 0 .86-.09 1.26-.31s.73-.47.99-.78c.15-.23.33-.33.53-.33s.38.08.53.22m-5.42-3.14l-3.31-2.07l.95 3.14l-2.76 3.27h5.12zM15 1c-1.1 0-2 .9-2 2s.9 2 2 2s2-.89 2-2s-.89-2-2-2M8 21.5c-.41 0-.75.34-.75.75s.34.75.75.75s.75-.34.75-.75s-.34-.75-.75-.75m8 0c-.41 0-.75.34-.75.75s.34.75.75.75s.75-.34.75-.75s-.34-.75-.75-.75"/></symbol>
<symbol id="mdi-roller-skate" viewBox="0 0 24 24"><path fill="currentColor" d="M6.5 18C5.1 18 4 19.12 4 20.5S5.1 23 6.5 23S9 21.88 9 20.5S7.86 18 6.5 18m10 0c-1.4 0-2.5 1.12-2.5 2.5s1.1 2.5 2.5 2.5s2.5-1.12 2.5-2.5s-1.14-2.5-2.5-2.5m3.5-1c0-1.37.09-3.19-.5-4.05c-.95-2.05-3.68-2.39-5.59-2.9C13 10 12 9 11.82 8H9a.49.49 0 0 1-.5-.5c0-.28.21-.5.5-.5h2.5V6H9a.49.49 0 0 1-.5-.5c0-.28.21-.5.5-.5h2.5V2H3v15z"/></symbol>
<symbol id="mdi-snowboard" viewBox="0 0 24 24"><path fill="currentColor" d="M21.87 20.37c-.11-.17-.25-.28-.44-.31a.71.71 0 0 0-.65.14c-.35.3-.74.53-1.2.66c-.45.14-.92.14-1.42.04l-1.12-.28L16 14.46l-3.26-2.67l1.76-2.85c.58.91 1.35 1.64 2.33 2.2s2.05.86 3.2.86V9.97c-.94 0-1.77-.25-2.5-.75s-1.27-1.15-1.61-1.96l-.56-1.21q-.15-.285-.54-.66c-.27-.25-.63-.39-1.1-.39H8.07L5.54 9l1.73 1.06L9.14 7h2.36L9 10.95c-.31.47-.4.98-.28 1.55l.84 3.45l-3.5 2.34l-.47-.1a2.85 2.85 0 0 1-1.26-.58c-.37-.3-.65-.65-.83-1.05c-.1-.25-.27-.39-.5-.42c-.24-.06-.44-.03-.61.09s-.27.27-.3.47c-.03.15-.02.3.04.47c.29.62.7 1.16 1.24 1.61c.55.45 1.18.72 1.9.86l12.61 2.71c.72.15 1.41.15 2.08-.05c.67-.18 1.27-.51 1.8-.98c.12-.09.2-.21.24-.37c0-.22 0-.41-.13-.58m-13.1-1.48l3.04-2l-.47-3.32l2.85 2.01l.75 4.62zM18 3c0 1.11-.89 2-2 2s-2-.89-2-2s.9-2 2-2s2 .9 2 2"/></symbol>
<symbol id="mdi-ski" viewBox="0 0 24 24"><path fill="currentColor" d="M17.92 13.32c-.25-.04-1.21-.32-1.46-.43l-2.07 6.48l-3.09-1.13l2.2-5.77L10.45 9L13 7.54c.45 1.13 1.17 2.08 2.12 2.86s2.04 1.27 3.26 1.46l1.12-3.43l-1.44-.47l-.52 1.6c-.66-.28-1.24-.7-1.74-1.24c-.5-.55-.86-1.19-1.08-1.91l-.33-1.08c-.12-.4-.35-.72-.68-.96c-.33-.23-.71-.37-1.08-.4c-.39-.03-.77.03-1.13.24L8 6.23c-.37.21-.64.51-.81.89c-.19.38-.23.76-.19 1.17s.26.77.54 1.08l3.57 3.71l-1.69 4.46l-6.95-2.49L2 16.46l14.04 5.12q1.17.42 2.49.42c.62 0 1.23-.08 1.83-.23c.59-.16 1.14-.38 1.64-.66L20.87 20c-.75.33-1.53.5-2.34.5q-.99 0-1.98-.33l-.75-.28zM19 3c0 1.11-.89 2-2 2s-2-.89-2-2s.9-2 2-2s2 .9 2 2"/></symbol>
<symbol id="mdi-boxing-glove" viewBox="0 0 24 24"><path fill="currentColor" d="M19 16V6h3v10zM12 4H7S2 4 2 8v6c0 1.77 1 2.76 2.07 3.31A3.996 3.996 0 0 1 8 14h3v2H8a2 2 0 0 0-2 2a2 2 0 0 0 2 2h5c4 0 4-4 4-4V6s-1-2-5-2"/></symbol>
<symbol id="mdi-karate" viewBox="0 0 24 24"><path fill="currentColor" d="m19.8 2l-8.2 6.7l-1.21-1.04L14 5.58L9.41 1L8 2.41l2.74 2.74L5 8.46l-1.19 4.29L6.27 17L8 16l-2.03-3.5l.35-1.32L9.5 13l.5 9h2l.5-10L21 3.4zM5 3a2 2 0 1 1 0 4c-1.11 0-2-.89-2-2s.9-2 2-2"/></symbol>
<symbol id="mdi-sword-cross" viewBox="0 0 24 24"><path fill="currentColor" d="m6.2 2.44l11.9 11.9l2.12-2.12l1.41 1.41l-2.47 2.47l3.18 3.18c.39.39.39 1.02 0 1.41l-.71.71a.996.996 0 0 1-1.41 0L17 18.23l-2.44 2.47l-1.41-1.41l2.12-2.12l-11.9-11.9V2.44zM15.89 10l4.74-4.74V2.44H17.8l-4.74 4.74zm-4.95 5l-2.83-2.87l-2.21 2.21l-2.12-2.12l-1.41 1.41l2.47 2.47l-3.18 3.19a.996.996 0 0 0 0 1.41l.71.71c.39.39 1.02.39 1.41 0L7 18.23l2.44 2.47l1.41-1.41l-2.12-2.12z"/></symbol>
<symbol id="mdi-arm-flex" viewBox="0 0 24 24"><path fill="currentColor" d="M3 18.34S4 7.09 7 3l5 1l-1 3.09H9v7.16h1c2-3.07 6.14-4.19 8.64-3.07c3.3 1.53 3 6.14 0 8.18C16.24 21 9 22.43 3 18.34"/></symbol>
<symbol id="mdi-human-handsup" viewBox="0 0 24 24"><path fill="currentColor" d="M5 1c0 2.7 1.56 5.16 4 6.32V22h2v-7h2v7h2V7.31C17.44 6.16 19 3.7 19 1h-2a5 5 0 0 1-5 5a5 5 0 0 1-5-5m5 0c-1.11 0-2 .89-2 2s.89 2 2 2s2-.89 2-2s-.89-2-2-2"/></symbol>
<symbol id="mdi-shoe-sneaker" viewBox="0 0 24 24"><path fill="currentColor" d="M2 15s0-3 2-3c.68 0 1.46-.05 2.28-.18C7.2 12.54 8.5 13 10 13h.25l-1.69-1.71c.35-.11.69-.24 1.03-.38l1.91 1.91c.39-.08.75-.19 1.08-.32l-2.03-2.05c.3-.17.59-.34.88-.54L13.5 12c.3-.21.54-.44.75-.68l-2.03-2.03c.24-.22.48-.46.7-.71l1.87 1.87c.12-.31.21-.62.21-.95c0-.85-.45-1.61-1.16-2.22c.05-.09.11-.18.16-.28l1.53-.77c.85.94 2.61 1.61 4.72 1.74l.05.03h.7s1 1 1 4.5c0 .57 0 1.07-.04 1.5H19c-1.1 0-2.42.26-3.7.5c-1.18.26-2.4.5-3.3.5zm19 2s.58 0 .86-2H19c-2 0-5 1-7 1H2.28c.34.6.98 1 1.72 1z"/></symbol>
<symbol id="mdi-tshirt-crew" viewBox="0 0 24 24"><path fill="currentColor" d="M16 21H8a1 1 0 0 1-1-1v-7.93l-1.3 1a.996.996 0 0 1-1.41 0l-2.83-2.78a.996.996 0 0 1 0-1.41L7.34 3H9c0 1.1 1.34 2 3 2s3-.9 3-2h1.66l5.88 5.88c.39.39.39 1.02 0 1.41l-2.83 2.83c-.39.38-1.02.38-1.41 0l-1.3-1V20a1 1 0 0 1-1 1"/></symbol>
<symbol id="mdi-water" viewBox="0 0 24 24"><path fill="currentColor" d="M12 20a6 6 0 0 1-6-6c0-4 6-10.75 6-10.75S18 10 18 14a6 6 0 0 1-6 6"/></symbol>
<symbol id="mdi-fire" viewBox="0 0 24 24"><path fill="currentColor" d="M17.66 11.2c-.23-.3-.51-.56-.77-.82c-.67-.6-1.43-1.03-2.07-1.66C13.33 7.26 13 4.85 13.95 3c-.95.23-1.78.75-2.49 1.32c-2.59 2.08-3.61 5.75-2.39 8.9c.04.1.08.2.08.33c0 .22-.15.42-.35.5c-.23.1-.47.04-.66-.12a.6.6 0 0 1-.14-.17c-1.13-1.43-1.31-3.48-.55-5.12C5.78 10 4.87 12.3 5 14.47c.06.5.12 1 .29 1.5c.14.6.41 1.2.71 1.73c1.08 1.73 2.95 2.97 4.96 3.22c2.14.27 4.43-.12 6.07-1.6c1.83-1.66 2.47-4.32 1.53-6.6l-.13-.26c-.21-.46-.77-1.26-.77-1.26m-3.16 6.3c-.28.24-.74.5-1.1.6c-1.12.4-2.24-.16-2.9-.82c1.19-.28 1.9-1.16 2.11-2.05c.17-.8-.15-1.46-.28-2.23c-.12-.74-.1-1.37.17-2.06c.19.38.39.76.63 1.06c.77 1 1.98 1.44 2.24 2.8c.04.14.06.28.06.43c.03.82-.33 1.72-.93 2.27"/></symbol>
<symbol id="mdi-heart-pulse" viewBox="0 0 24 24"><path fill="currentColor" d="M7.5 4A5.5 5.5 0 0 0 2 9.5c0 .5.09 1 .22 1.5H6.3l1.27-3.37c.3-.8 1.48-.88 1.86 0L11.5 13l.59-1.42c.13-.33.48-.58.91-.58h8.78c.13-.5.22-1 .22-1.5A5.5 5.5 0 0 0 16.5 4c-1.86 0-3.5.93-4.5 2.34C11 4.93 9.36 4 7.5 4M3 12.5a1 1 0 0 0-1 1a1 1 0 0 0 1 1h2.44L11 20c1 .9 1 .9 2 0l5.56-5.5H21a1 1 0 0 0 1-1a1 1 0 0 0-1-1h-7.6l-.93 2.3c-.4 1.01-1.55.87-1.92.03L8.5 9.5l-.96 2.33c-.15.38-.49.67-.94.67z"/></symbol>
<symbol id="mdi-stopwatch" viewBox="0 0 24 24"><path fill="currentColor" d="m19.03 7.39l1.42-1.42c-.45-.51-.9-.97-1.41-1.41L17.62 6c-1.55-1.26-3.5-2-5.62-2a9 9 0 0 0 0 18c5 0 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61M13 14h-2V7h2zm2-13H9v2h6z"/></symbol>
<symbol id="mdi-timer" viewBox="0 0 24 24"><path fill="currentColor" d="m19.03 7.39l1.42-1.42c-.45-.51-.9-.97-1.41-1.41L17.62 6c-1.55-1.26-3.5-2-5.62-2a9 9 0 0 0 0 18c5 0 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61M13 14h-2V7h2zm2-13H9v2h6z"/></symbol>
<symbol id="mdi-whistle" viewBox="0 0 24 24"><path fill="currentColor" d="M8.5 9A6.5 6.5 0 0 0 2 15.5A6.5 6.5 0 0 0 8.5 22a6.5 6.5 0 0 0 6.5-6.5v-1.59L22 12V9H11v2H9V9zM11 2v5H9V2zM6.35 7.28q-1.005.24-1.92.72L2.14 4.88L3.76 3.7zm11.51-2.4L16.32 7h-2.47l2.39-3.3z"/></symbol>
<symbol id="mdi-medal" viewBox="0 0 24 24"><path fill="currentColor" d="M20 2H4v2l5.81 4.36a7.004 7.004 0 0 0-4.46 8.84a6.996 6.996 0 0 0 8.84 4.46a7 7 0 0 0 0-13.3L20 4zm-5.06 17.5L12 17.78L9.06 19.5l.78-3.33l-2.59-2.24l3.41-.29L12 10.5l1.34 3.14l3.41.29l-2.59 2.24z"/></symbol>
<symbol id="mdi-trophy" viewBox="0 0 24 24"><path fill="currentColor" d="M18 2c-.9 0-2 1-2 2H8c0-1-1.1-2-2-2H2v9c0 1 1 2 2 2h2.2c.4 2 1.7 3.7 4.8 4v2.08C8 19.54 8 22 8 22h8s0-2.46-3-2.92V17c3.1-.3 4.4-2 4.8-4H20c1 0 2-1 2-2V2zM6 11H4V4h2zm14 0h-2V4h2z"/></symbol>
<symbol id="mdi-flag-checkered" viewBox="0 0 24 24"><path fill="currentColor" d="M14.4 6H20v10h-7l-.4-2H7v7H5V4h9zm-.4 8h2v-2h2v-2h-2V8h-2v2l-1-2V6h-2v2H9V6H7v2h2v2H7v2h2v-2h2v2h2v-2l1 2zm-3-4V8h2v2zm3 0h2v2h-2z"/></symbol>
<symbol id="mdi-target" viewBox="0 0 24 24"><path fill="currentColor" d="M11 2v2.07A8 8 0 0 0 4.07 11H2v2h2.07A8 8 0 0 0 11 19.93V22h2v-2.07A8 8 0 0 0 19.93 13H22v-2h-2.07A8 8 0 0 0 13 4.07V2m-2 4.08V8h2V6.09c2.5.41 4.5 2.41 4.92 4.91H16v2h1.91c-.41 2.5-2.41 4.5-4.91 4.92V16h-2v1.91C8.5 17.5 6.5 15.5 6.08 13H8v-2H6.09C6.5 8.5 8.5 6.5 11 6.08M12 11a1 1 0 0 0-1 1a1 1 0 0 0 1 1a1 1 0 0 0 1-1a1 1 0 0 0-1-1"/></symbol>
<symbol id="mdi-star" viewBox="0 0 24 24"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2L9.19 8.62L2 9.24l5.45 4.73L5.82 21z"/></symbol>
<symbol id="mdi-lightning-bolt" viewBox="0 0 24 24"><path fill="currentColor" d="M11 15H6l7-14v8h5l-7 14z"/></symbol>
<symbol id="mdi-walk" viewBox="0 0 24 24"><path fill="currentColor" d="M14.12 10H19V8.2h-3.62l-2-3.33c-.3-.5-.84-.84-1.46-.84c-.18 0-.34.03-.5.08L6 5.8V11h1.8V7.33l2.11-.66L6 22h1.8l2.87-8.11L13 17v5h1.8v-6.41l-2.49-4.54l.73-2.87M14 3.8c1 0 1.8-.8 1.8-1.8S15 .2 14 .2S12.2 1 12.2 2S13 3.8 14 3.8"/></symbol>
`;
/*
Lucide · https://github.com/lucide-icons/lucide
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2023 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2025.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The MIT License (MIT) (for portions derived from Feather)

Copyright (c) 2013-2023 Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Material Design Icons · Pictogrammers · https://github.com/Templarian/MaterialDesign
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
