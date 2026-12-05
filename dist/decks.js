import { dailyReadings, dailyVerses, weeklyReadings } from "./interpretations.js";
// Existing questions remain the final prompt; readings and verses are authored separately.
const questions = (entries) => Object.fromEntries(
  Object.entries(entries).map(([mood, question]) => [mood, [question, ""]])
);

const dailyDeck = [
  {
    title: "关灯人", symbol: "☾", color: "#795276", verse: "什么才算足够？",
    messages: questions({
      default: "你要做到什么程度，才肯承认自己已经做得够多了？",
      happy: "这份开心里，有多少来自事情本身，有多少来自终于被肯定？",
      calm: "没有人等着你交出成果的时候，你会怎样度过一天？",
      anxious: "你心里那个不允许出错的人，最初是谁？",
      angry: "这件事让你生气，是因为做得不够好，还是你付出的那部分没人看见？",
      low: "这次失望，为什么会让你开始怀疑整个自己？",
      envious: "如果没人知道你拥有它，你还会这么想要吗？",
      regretful: "回头评价那个决定时，你有没有忘记自己当时知道的其实很有限？"
    })
  },
  {
    title: "绕路者", symbol: "⌁", color: "#5b658f", verse: "这条路是谁选的？",
    messages: questions({
      default: "你现在走的这条路，是自己仍然想走，还是已经走了太久？",
      happy: "这次让你开心的选择，和你平时做的有什么不同？",
      calm: "如果不用向任何人解释，你会改变生活里的哪一个决定？",
      anxious: "你担心选错时，心里用来判断对错的是谁的标准？",
      angry: "你答应走这条路的时候，有没有真正说过自己的想法？",
      low: "让你舍不得的，是这个结果，还是你为它放弃过的那些可能？",
      envious: "如果选择对方的生活，你愿意同时接受它不被展示的部分吗？",
      regretful: "那条没走过的路，在你的想象里是不是从来没有代价？"
    })
  },
  {
    title: "空座位", symbol: "◇", color: "#66578c", verse: "给自己留的位置。",
    messages: questions({
      default: "你安排了那么多人的需要，自己的需要排在什么位置？",
      happy: "和谁分享这份开心时，你最不需要担心自己显得得意？",
      calm: "一个人待着的时候，你更接近自己，还是更容易听见别人的评价？",
      anxious: "如果暂时没有人需要你，你会感到轻松，还是有点不安？",
      angry: "这次答应别人之前，你有没有给自己拒绝的余地？",
      low: "你希望有人陪着的，是现在的你，还是那个努力表现得没事的你？",
      envious: "你羡慕的是有人陪伴，还是有人在场时也能自在做自己？",
      regretful: "如果再给那段关系一个位置，你希望这次自己的位置在哪里？"
    })
  },
  {
    title: "窗边", symbol: "▣", color: "#496d8d", verse: "换一个位置看自己。",
    messages: questions({
      default: "你认定的那个自己，有多久没有被重新认识过了？",
      happy: "这次顺利，有没有让你看见自己以前不相信的一面？",
      calm: "最近有没有一件小事，让你对原来很笃定的看法产生了疑问？",
      anxious: "如果只保留已经发生的事实，你最担心的那件事还剩下多少？",
      angry: "你确定对方的用意，和你确实知道的事情之间，还隔着什么？",
      low: "如果朋友经历同样的失望，你会用现在评价自己的话评价他吗？",
      envious: "你拿来比较的，是彼此的生活，还是自己的日常和对方被看见的片段？",
      regretful: "当时做决定的你，正在承受哪些现在容易被忘记的压力？"
    })
  },
  {
    title: "热茶", symbol: "♨", color: "#94575a", verse: "照顾也有自己的理由。",
    messages: questions({
      default: "你习惯怎样照顾别人，又为什么很少这样对待自己？",
      happy: "如果这次没有做出成绩，你还愿意这样善待自己吗？",
      calm: "最近一次感到被照顾，是因为对方做了什么，还是因为你终于不用撑着？",
      anxious: "当你说自己不能停下来时，最担心失去的是什么？",
      angry: "你希望得到的那份体谅，有没有被你清楚地说出来过？",
      low: "此刻的难过，最需要被谁认真听见？",
      envious: "别人被好好对待时，你想起了自己哪一次没有被接住的期待？",
      regretful: "你希望通过不断责怪自己，确认哪一件事不会再发生？"
    })
  },
  {
    title: "回声", symbol: "◉", color: "#6b597c", verse: "心里的话来自哪里？",
    messages: questions({
      default: "你反复用来评价自己的那句话，最早是从谁那里听来的？",
      happy: "什么样的认可，会让你觉得对方真的看见了你？",
      calm: "当外面的声音安静下来，心里还有哪句话一直没被听见？",
      anxious: "你反复问“怎么办”的时候，最想得到的是答案，还是有人愿意一起面对？",
      angry: "你最希望对方听懂的，究竟是哪一句话？",
      low: "你失望的那件事，碰到了心里哪个一直没有被回应的期待？",
      envious: "“我也想要”的后面，是哪一个你很少承认的愿望？",
      regretful: "那句没说出口的话，是你不想说，还是觉得说了也不会被听见？"
    })
  },
  {
    title: "旧歌", symbol: "♪", color: "#84567e", verse: "过去留下了什么？",
    messages: questions({
      default: "你想念的那段日子里，有哪一部分其实是你想念的自己？",
      happy: "和以前相比，你现在因为什么而开心，这件事变了吗？",
      calm: "曾经让你很在意的事，现在为什么可以平静地谈起了？",
      anxious: "让你担心的，是眼前这件事，还是它让你想起了以前的某一次？",
      angry: "这次生气里，有多少属于这一次，又有多少来自以前没有说开的事？",
      low: "你怀念的那个人，有哪些部分属于真实的相处，哪些属于后来的想象？",
      envious: "你羡慕的生活，和从前对自己的期待有什么关系？",
      regretful: "如果这段经历没有一个圆满结局，你希望自己从中保留什么？"
    })
  },
  {
    title: "一盏灯", symbol: "✶", color: "#8a5c4c", verse: "看得见的与握得住的。",
    messages: questions({
      default: "最近那件让你反复费心的事，究竟有哪一部分是你能够决定的？",
      happy: "这次顺利中，你自己的哪一份努力值得被单独看见？",
      calm: "如果生活暂时不再变得更好，你会想保留现在的哪一部分？",
      anxious: "你为最坏的结果做准备，做到哪一步才会觉得够了？",
      angry: "你真正想改变的，是对方的看法，还是自己在这件事里的处境？",
      low: "这件事没有照期待发展之后，你还有什么是没有失去的？",
      envious: "对方拥有的东西里，哪一种是你愿意为之付出时间的？",
      regretful: "这件事里还能够改变的部分，和你一直在责怪自己的部分，是同一件吗？"
    })
  },
  {
    title: "小邮差", symbol: "✉", color: "#6c5c99", verse: "话要送到哪里？",
    messages: questions({
      default: "最近一次说“都可以”的时候，你心里有没有一个没有说出来的选择？",
      happy: "你第一个想告诉这件好事的人，为什么是他？",
      calm: "哪段关系，让你不必不停解释自己？",
      anxious: "你正在猜测的那个人的想法，有没有可能直接问清楚？",
      angry: "你希望这次对话结束后，彼此之间有什么真正不同？",
      low: "当你告诉别人“没事”的时候，希望他相信，还是希望他再问一句？",
      envious: "你羡慕对方被理解时，有没有想过自己最希望被理解的是哪一面？",
      regretful: "你现在想说的那句话，希望照顾到谁的感受？"
    })
  },
  {
    title: "潮汐", symbol: "≋", color: "#496c87", verse: "感受还没说完的话。",
    messages: questions({
      default: "哪一种感受，是你一出现就急着让它消失的？",
      happy: "开心的时候，你能安心享受，还是会开始担心它很快结束？",
      calm: "你现在的平静，是事情得到了解决，还是有些事终于不再那么重要？",
      anxious: "如果不用立刻消除不安，你想先弄清自己正在害怕什么？",
      angry: "愤怒退下去之后，你最希望留下的是怎样的改变？",
      low: "如果难过暂时不会过去，你最希望身边的人怎样陪你？",
      envious: "看到对方之前，你对自己的生活也有同样的不满足吗？",
      regretful: "每次重新想起这件事，你是在获得新的理解，还是重复同一种责备？"
    })
  },
  {
    title: "纸飞机", symbol: "➶", color: "#586e8d", verse: "还没有发生的自己。",
    messages: questions({
      default: "那个一直被你说成“以后再说”的愿望，在等什么条件出现？",
      happy: "这次让你感到有活力的事，为什么没有更常出现在生活里？",
      calm: "如果不用把爱好变成成果，你最想重新捡起什么？",
      anxious: "你需要多少确定性，才允许自己试一次不熟悉的事？",
      angry: "你现在想推翻的生活里，有没有一部分其实一直是自己想要的？",
      low: "当初对这件事抱有期待时，你最看重的究竟是什么？",
      envious: "如果暂时不考虑该不该，你愿意承认自己想要什么？",
      regretful: "你以为已经错过的东西，有哪些只是需要换一种方式开始？"
    })
  },
  {
    title: "慢火", symbol: "♢", color: "#8a545c", verse: "什么值得等待？",
    messages: questions({
      default: "你用什么判断自己有没有进步，这个标准适合现在的你吗？",
      happy: "今天的这个结果，承接了哪些当时看起来没有回报的努力？",
      calm: "最近有什么变化很慢，却让你越来越像自己？",
      anxious: "你觉得自己来不及时，正在赶谁设定的时间表？",
      angry: "你希望马上得到回应的事，在对方那里是否也被理解为同样重要？",
      low: "这次失望之前，你有多久没有认真问过自己还想不想继续？",
      envious: "如果看不见别人的进度，你还会觉得自己走得太慢吗？",
      regretful: "经历这件事以后，你对“做一个好决定”的理解有什么不同？"
    })
  }
];

const weeklyDeck = [
  { title: "把问题说简单的人", symbol: "✧", color: "#74538d", verse: "从哪里开始？", reading: "谁能让你从反复设想结果，回到看清眼前的问题？", action: "" },
  { title: "愿意把话听完的人", symbol: "☾", color: "#635b94", verse: "有些话需要听完。", reading: "在谁面前，你不用先说一句“可能是我想多了”？", action: "" },
  { title: "会递小抄的人", symbol: "✎", color: "#6b5f8c", verse: "允许自己不会。", reading: "向谁承认“这件事我不会”的时候，你不会觉得自己变小了？", action: "" },
  { title: "邀请你出门的人", symbol: "☼", color: "#895b6b", verse: "熟悉之外还有什么？", reading: "谁让你接触到过一种生活，而那种生活曾经不在你的想象里？", action: "" },
  { title: "能看见进展的人", symbol: "✶", color: "#95614f", verse: "有人记得来时的你。", reading: "当你觉得自己毫无进展时，谁还记得你从哪里开始？", action: "" },
  { title: "敢问为什么的人", symbol: "◇", color: "#4d698e", verse: "一句有分量的追问。", reading: "谁曾经问过你一个当时不愿回答、后来却一直记得的问题？", action: "" },
  { title: "能让你笑出来的人", symbol: "♪", color: "#835d88", verse: "不用表现的时刻。", reading: "和谁在一起时，你可以暂时忘记自己应该表现成什么样？", action: "" },
  { title: "记得回消息的人", symbol: "✉", color: "#54618d", verse: "被记得的感觉。", reading: "谁记得你随口说过的小事，而你有没有让他知道这对你很重要？", action: "" }
];

const moodOrder = ["default", "happy", "calm", "anxious", "angry", "low", "envious", "regretful"];
const interpretedDailyDeck = dailyDeck.map(card => ({
  ...card,
  verse: dailyReadings[card.title].verse,
  messages: Object.fromEntries(moodOrder.map((mood, index) => [mood, [
    dailyReadings[card.title].readings[mood], card.messages[mood][0], dailyVerses[card.title][index]
  ]]))
}));
const interpretedWeeklyDeck = weeklyDeck.map(card => ({
  ...card, verse: weeklyReadings[card.title].verse,
  reading: weeklyReadings[card.title].reading, action: card.reading
}));
export { interpretedDailyDeck as dailyDeck, interpretedWeeklyDeck as weeklyDeck };
