import assert from 'node:assert/strict'
import test from 'node:test'
import { maxNavigationAccuracy, trackJourney } from '../src/live-navigation.js'
import { makeJourney, metersBetween } from '../src/navigation.js'

const start = [37.62, 55.75]
const corner = [37.622, 55.75]
const destination = [37.622, 55.751]
const step = (from, to, type) => ({
  distance: metersBetween(from, to),
  duration: metersBetween(from, to) / 10,
  geometry: { coordinates: [from, to] },
  maneuver: { type, location: from },
})

function routeTo(end) {
  return makeJourney({ legs: [{ steps: [
    step(start, corner, 'depart'),
    step(corner, end, 'turn'),
    step(end, end, 'arrive'),
  ] }] })
}

test('remaining distance follows fixes, filters stationary noise and advances maneuvers', () => {
  const update = trackJourney(routeTo(destination))
  const initial = update(start, 7, 1000)
  const stationary = update([37.62002, 55.75], 7, 9000)
  assert.equal(stationary.remaining, initial.remaining)
  assert.equal(stationary.time, initial.time)
  assert.equal(initial.next.maneuver.type, 'turn')

  const approaching = update([37.6215, 55.75], 7, 17000)
  assert.ok(approaching.toManeuver < initial.toManeuver)
  const passed = update([37.622, 55.7505], 7, 26000)
  assert.equal(passed.next.maneuver.type, 'arrive')
  assert.ok(passed.remaining < approaching.remaining)
  assert.equal(passed.finished, false)

  const arrived = update(destination, 7, 35000)
  assert.equal(arrived.finished, true)
  assert.equal(arrived.remaining, 0)
})

test('unreliable and off-route fixes do not advance the trip', () => {
  const update = trackJourney(routeTo(destination))
  const initial = update(start, 7, 1000)
  assert.equal(update(corner, maxNavigationAccuracy + 1, 2000), null)
  assert.equal(update([37.62, 55.744], 7, 3000), null)
  assert.equal(update(destination, 7, 4000), null)
  assert.equal(update(start, 7, 5000).remaining, initial.remaining)
})

test('a route returning to its start does not announce arrival at departure', () => {
  const route = routeTo(start)
  const update = trackJourney(route)
  const initial = update(start, 5, 1000)
  assert.equal(initial.finished, false)
  assert.equal(initial.remaining, route.distance)
})
