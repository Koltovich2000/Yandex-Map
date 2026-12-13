import { metersBetween, routeProgress } from './navigation.js'

const metersPerDegree = Math.PI * 6371000 / 180
export const maxNavigationAccuracy = 75

function routeSegments(journey) {
  const segments = []
  for (const stage of journey.active) {
    const { points, lengths, step } = stage
    const length = lengths.at(-1)
    if (!length) continue
    for (let i = 1; i < points.length; i++) {
      if (lengths[i] === lengths[i - 1]) continue
      const from = points[i - 1]
      const to = points[i]
      const longitudeScale = metersPerDegree * Math.cos((from[1] + to[1]) * Math.PI / 360)
      const dx = (to[0] - from[0]) * longitudeScale
      const dy = (to[1] - from[1]) * metersPerDegree
      const start = lengths[i - 1] / length
      const end = lengths[i] / length
      segments.push({
        from, longitudeScale, dx, dy, squaredLength: dx * dx + dy * dy,
        startDistance: stage.distance + start * step.distance,
        endDistance: stage.distance + end * step.distance,
        startTime: stage.time + start * step.duration,
        duration: (end - start) * step.duration,
      })
    }
  }
  return segments
}

function projection(segment, point) {
  const x = (point[0] - segment.from[0]) * segment.longitudeScale
  const y = (point[1] - segment.from[1]) * metersPerDegree
  const ratio = Math.max(0, Math.min(1, (x * segment.dx + y * segment.dy) / segment.squaredLength))
  return {
    offset: Math.hypot(x - ratio * segment.dx, y - ratio * segment.dy),
    progress: segment.startDistance + ratio * (segment.endDistance - segment.startDistance),
    elapsed: segment.startTime + ratio * segment.duration,
  }
}

export function trackJourney(journey) {
  const segments = routeSegments(journey)
  const destination = journey.stages.at(-1)?.step.maneuver.location
  let last = null

  return function update(point, accuracy, timestamp) {
    if (accuracy > maxNavigationAccuracy || !destination) return null
    const minProgress = last ? last.progress - 45 : 0
    const seconds = last ? Math.max(0, (timestamp - last.timestamp) / 1000) : 0
    const maxProgress = last ? last.progress + Math.max(110, seconds * 42 + 35) : Infinity
    const maxOffset = Math.max(35, accuracy * 1.5)
    let best
    let bestScore = Infinity
    for (const segment of segments) {
      if (segment.endDistance < minProgress) continue
      if (segment.startDistance > maxProgress) break
      const match = projection(segment, point)
      if (match.offset > maxOffset || match.progress < minProgress || match.progress > maxProgress) continue
      const score = match.offset + (last ? Math.abs(match.progress - last.progress) * .04 : match.progress * .0008)
      if (score >= bestScore) continue
      best = match
      bestScore = score
    }
    if (!best) return null
    // Keep progress stable when a fix moves a few metres around a stationary device.
    const estimate = last && best.progress < last.progress + Math.max(3, accuracy * .22) ? last : best
    last = { ...estimate, timestamp }
    const sample = routeProgress(journey, estimate.elapsed)
    const arrivalRadius = Math.max(18, Math.min(26, accuracy))
    const arrived = accuracy <= 40 && sample.remaining <= arrivalRadius
      && metersBetween(point, destination) <= arrivalRadius
    return arrived ? { ...sample, remaining: 0, time: 0, finished: true } : { ...sample, finished: false }
  }
}
