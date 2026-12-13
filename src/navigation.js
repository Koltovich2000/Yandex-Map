const radians = Math.PI / 180

export function metersBetween(a, b) {
  const hav = Math.sin((b[1] - a[1]) * radians / 2) ** 2
    + Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin((b[0] - a[0]) * radians / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, hav)))
}

function bearingBetween(from, to) {
  const delta = (to[0] - from[0]) * radians
  const a = from[1] * radians
  const b = to[1] * radians
  return Math.atan2(Math.sin(delta) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(delta)) / radians
}

export function makeJourney(route) {
  let time = 0
  let distance = 0
  const stages = route.legs.flatMap(leg => leg.steps).map(step => {
    const points = step.geometry.coordinates
    const lengths = [0]
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + metersBetween(points[i - 1], points[i]))
    const stage = { step, points, lengths, time, distance }
    time += step.duration
    distance += step.distance
    return stage
  })
  const active = stages.filter(stage => stage.step.duration > 0)
  return { stages, active, duration: time, distance }
}

function positionAt(stage, ratio) {
  const { points, lengths } = stage
  const total = lengths.at(-1)
  if (points.length < 2 || total === 0) return { point: points[0] || stage.step.maneuver.location, bearing: stage.step.maneuver.bearing_after }
  const current = total * ratio
  let right = lengths.findIndex((length, index) => index > 0 && length >= current && length > lengths[index - 1])
  if (right < 0) right = lengths.length - 1
  const from = points[right - 1]
  const to = points[right]
  const fraction = Math.max(0, (current - lengths[right - 1]) / (lengths[right] - lengths[right - 1] || 1))
  const point = [from[0] + (to[0] - from[0]) * fraction, from[1] + (to[1] - from[1]) * fraction]
  const look = lengths.findIndex(length => length >= current + 13)
  return { point, bearing: bearingBetween(from, look > right ? points[look] : to) }
}

export function sampleJourney(journey, elapsed) {
  const { active, stages, distance, duration } = journey
  const finished = elapsed >= duration
  if (!active.length) return null
  const index = finished ? active.length - 1 : Math.max(0, active.findIndex(stage => elapsed < stage.time + stage.step.duration))
  const stage = active[index]
  const ratio = Math.min(1, Math.max(0, (elapsed - stage.time) / stage.step.duration))
  const next = active[index + 1]?.step || stages.at(-1).step
  const toManeuver = stage.step.distance * (1 - ratio)
  return {
    ...positionAt(stage, ratio),
    current: stage.step,
    next,
    index,
    toManeuver,
    remaining: Math.max(0, distance - stage.distance - stage.step.distance * ratio),
    time: Math.max(0, duration - elapsed),
    finished,
  }
}

const modify = {
  'left': ['Поверните налево', 'turnLeft'],
  'right': ['Поверните направо', 'turnRight'],
  'sharp left': ['Резко поверните налево', 'turnLeft'],
  'sharp right': ['Резко поверните направо', 'turnRight'],
  'slight left': ['Плавно поверните налево', 'slightLeft'],
  'slight right': ['Плавно поверните направо', 'slightRight'],
  'straight': ['Продолжайте прямо', 'straight'],
  'uturn': ['Развернитесь', 'uturn'],
}

export function describe(step) {
  const { type, modifier, exit } = step.maneuver
  const turn = modify[modifier] || ['Продолжайте движение', 'straight']
  if (type === 'arrive') return ['Прибытие', 'flag']
  if (type === 'depart') return ['Начните движение', 'straight']
  if (['roundabout', 'rotary', 'roundabout turn'].includes(type)) {
    return [exit ? 'На круге используйте съезд № ' + exit : 'Въезжайте на круг', 'roundabout']
  }
  if (['exit roundabout', 'exit rotary'].includes(type)) return ['Съезжайте с круга', 'roundabout']
  if (['fork', 'on ramp', 'off ramp', 'merge'].includes(type) && modifier?.includes('left')) return ['Держитесь левее', 'slightLeft']
  if (['fork', 'on ramp', 'off ramp', 'merge'].includes(type) && modifier?.includes('right')) return ['Держитесь правее', 'slightRight']
  if (type === 'new name' || type === 'notification') return ['Продолжайте движение', 'straight']
  return turn
}

const openings = [
  'Ну, ёбаный рот', 'Так, блядь', 'Сука, внимание', 'Ну всё, пиздец', 'Ебать-колотить',
  'Мать твою', 'Так, нахуй', 'Блядь, слушай сюда', 'Бля, соберись', 'Ёб твою мать',
  'Ох ты ж, сука', 'Ебать, очнись', 'Ну-ка, бля', 'Сука, не зевай', 'Ебать мой хуй',
]
const interruptions = [
  'блядь', 'сука', 'нахуй', 'ёбаный рот', 'бля', 'твою мать', 'хуй его знает', 'ёб твою мать',
  'пиздец', 'глаза разуй, блядь', 'ёбаный насос', 'не проеби', 'смотри, бля', 'ну ё-моё, сука', 'да ёб твою мать',
]
const endings = [
  'долбоёб', 'уёбище', 'ебаный ты кретин', 'сука ты такая', 'мудак ты картографический',
  'идиот ты ёбаный', 'баран ебучий', 'долбоёб на колёсах', 'рукожоп ты ебучий', 'хуй ты навигационный',
  'ну наконец-то, блядь', 'тормоз ты ебаный', 'чтоб тебя, сука', 'сраный повелитель руля', 'ебучий гений',
  'капитан хуевых поворотов', 'ебать тебя в компас', 'мудила ты упёртый', 'пиздюк четырёхколёсный',
]

export function createVoice() {
  let last = ''
  let lastSlots = []
  function variant(list, index) {
    const candidates = list.filter(expression => expression !== lastSlots[index])
    return candidates[Math.floor(Math.random() * candidates.length)]
  }

  return function decorate(lead, action, street, strong = true) {
    const suffix = street ? '. Далее ' + street : ''
    const plain = (lead ? lead + ' ' + action.toLowerCase() : action) + suffix + '.'
    if (!strong) return plain
    const [opening, middle, ending] = [variant(openings, 0), variant(interruptions, 1), variant(endings, 2)]
    lastSlots = [opening, middle, ending]
    const instruction = lead ? lead + ', ' + middle + ', ' + action.toLowerCase() : action + ', ' + middle
    const options = [
      opening + '. ' + instruction + ', ' + ending + suffix + '.',
      instruction + ', ' + ending + suffix + '.',
      opening + '. ' + (lead ? lead + ' ' + action.toLowerCase() : action) + ', ' + ending + suffix + '.',
    ].filter(line => line !== last)
    last = options[Math.floor(Math.random() * options.length)]
    return last
  }
}

export function spokenCue(step, distance) {
  if (step.maneuver.type === 'arrive') return distance
    ? ['Через ' + speechDistance(distance), 'Вы прибудете в пункт назначения', '']
    : ['', 'Вы прибыли в пункт назначения', '']
  return [distance ? 'Через ' + speechDistance(distance) : '', describe(step)[0], step.name]
}

function plural(value, forms) {
  if (value % 100 >= 11 && value % 100 <= 14) return forms[2]
  if (value % 10 === 1) return forms[0]
  if (value % 10 >= 2 && value % 10 <= 4) return forms[1]
  return forms[2]
}

function speechDistance(distance) {
  const n = Math.max(10, Math.round(distance / 10) * 10)
  return n + ' ' + plural(n, ['метр', 'метра', 'метров'])
}

export const formatDistance = value => value >= 1000
  ? new Intl.NumberFormat('ru', { maximumFractionDigits: 1 }).format(value / 1000) + ' км'
  : Math.max(0, Math.round(value / 10) * 10) + ' м'

export const formatTime = seconds => {
  const minutes = Math.ceil(seconds / 60)
  return minutes >= 60 ? Math.floor(minutes / 60) + ' ч ' + (minutes % 60) + ' мин' : minutes + ' мин'
}

const clock = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' })
export const arrivalTime = seconds => clock.format(Date.now() + seconds * 1000)
