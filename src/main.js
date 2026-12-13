import './app.css'
import { icon } from './icons.js'
import { collections, getPhoto, getWeather, inMoscow, loadRoutes, MOSCOW, recommendations, searchPlaces } from './services.js'
import { arrivalTime, bearingBetween, createVoice, describe, formatDistance, formatTime, makeJourney, metersBetween, spokenCue } from './navigation.js'
import { maxNavigationAccuracy, trackJourney } from './live-navigation.js'
import { configureUtterance, russianVoices, setAudioSession, voiceStyles } from './speech.js'
import { createTripMusic } from './trip-music.js'
import { navFrame, searchResults, tabBar, toolbar, view } from './views.js'

const get = id => document.getElementById(id)
const app = get('app')
const drawer = get('drawer')
const drawerView = get('drawer-view')
const grip = get('grip')
const navigation = get('navigation')

function stored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('povorot.' + key)) ?? fallback
  } catch {
    return fallback
  }
}

function persist(key, value) {
  try {
    localStorage.setItem('povorot.' + key, JSON.stringify(value))
  } catch {
    // The current session can continue with in-memory preferences.
  }
}

const blankTrip = kind => ({ kind, start: null, end: null, routes: [], selected: 0, loading: false, error: '' })
const state = {
  view: 'home', expanded: false, theme: stored('theme', 'dark'), strong: stored('strong', true),
  voiceStyle: stored('voiceStyle', 'cartoon'), voiceURI: stored('voiceURI', ''), voices: russianVoices(window.speechSynthesis),
  bookmarks: stored('bookmarks', []), history: stored('history', []),
  muted: stored('muted', false), overview: false, traffic: false,
  bearing: 0, weather: null, weatherLoading: true, gps: null, gpsFollowing: false,
  place: null, search: null, category: null, trip: blankTrip('car'), nav: null,
}
const decorate = createVoice()
const requests = {}
let map
let tileTimeout
let toastTimeout
let queryTimeout
let gpsWatch
let keepAwake
let recognition
let pendingInstall
let activeUtterance
let pickField = ''
let tilesReady = false
const tripMusic = createTripMusic({
  canPlay: () => !state.muted && !document.hidden,
  voiceBusy: () => Boolean(recognition || window.speechSynthesis?.speaking),
  onPlayback: playing => {
    if (playing) setAudioSession('playback')
    else if (!recognition && !activeUtterance) setAudioSession('auto')
  },
})

function prepareMusic() {
  if (!state.muted) tripMusic.prepare()
}

function notice(message) {
  const toast = get('toast')
  clearTimeout(toastTimeout)
  toast.textContent = message
  toast.hidden = false
  toastTimeout = setTimeout(() => { toast.hidden = true }, 4300)
}

function controller(key) {
  requests[key]?.abort()
  const next = new AbortController()
  requests[key] = next
  return next
}

function mapNotice(message) {
  const alert = get('map-alert')
  alert.textContent = message
  alert.hidden = !message
}

function renderToolbar() {
  get('map-ui').innerHTML = toolbar(state)
  compass(state.bearing)
}

function compass(bearing) {
  state.bearing = bearing
  const button = get('map-ui').querySelector('.compass')
  if (!button) return
  button.hidden = Math.abs(bearing) < 3
  button.firstElementChild.style.transform = 'rotate(' + (-bearing) + 'deg)'
}

function render() {
  document.documentElement.dataset.theme = state.theme
  const isNav = Boolean(state.nav)
  const navPanel = Boolean(state.nav?.panel)
  drawer.hidden = isNav && !navPanel
  navigation.hidden = !isNav
  get('tabs').hidden = isNav
  grip.hidden = isNav
  get('map-ui').hidden = isNav
  get('fix-map').hidden = !state.trip.routes.length
  app.dataset.view = isNav ? 'navigation' : state.view
  app.dataset.navPanel = String(navPanel)
  drawer.dataset.expanded = String(state.expanded)
  grip.setAttribute('aria-expanded', String(state.view !== 'home' || state.expanded))
  grip.setAttribute('aria-label', state.view !== 'home' || state.expanded ? 'Свернуть панель' : 'Развернуть панель')
  if (isNav && !navPanel) return
  drawerView.innerHTML = view(state)
  drawerView.scrollTop = 0
  const tripTab = state.trip.kind === 'taxi' && state.view !== 'home' && ['route', 'pick'].includes(state.view)
  const categoryTab = state.view === 'category' && ['fuel', 'transit'].includes(state.category.key)
  get('tabs').innerHTML = tabBar(tripTab ? 'taxi' : categoryTab ? state.category.key : 'home')
  renderSearch()
}

function updatePins() {
  if (!map) return
  let markers = []
  if (state.trip.start || state.trip.end) {
    for (const kind of ['start', 'end']) {
      if (state.trip[kind]) markers.push({ place: state.trip[kind], kind })
    }
  }
  if (state.nav) {
    map.setMarkers(markers.filter(marker => marker.kind === 'end'))
    return
  }
  if (state.view === 'search') markers.push(...state.search.places.map(place => ({ place, kind: 'result', key: 'search' })))
  if (state.view === 'category') markers.push(...state.category.places.map(place => ({ place, kind: 'result', key: 'category' })))
  if (state.view === 'place') markers.push({ place: state.place, kind: 'selected', key: 'selected' })
  if (['home', 'spots', 'layers', 'traffic', 'weather', 'profile'].includes(state.view) && !markers.length) {
    const places = state.view === 'spots' ? recommendations : recommendations.slice(0, 2)
    markers = places.map(place => ({ place, kind: 'editorial', key: 'editorial' }))
  }
  if (state.view === 'bookmarks') markers.push(...state.bookmarks.map(place => ({ place, kind: 'editorial', key: 'bookmark' })))
  map.setMarkers(markers)
}

function changeView(next) {
  if (state.view === 'search' && next !== 'search') {
    clearTimeout(queryTimeout)
    requests.search?.abort()
    recognition?.abort()
  }
  if (state.view === 'category' && next !== 'category') requests.category?.abort()
  if (state.view === 'place' && next !== 'place') requests.photo?.abort()
  state.view = next
  render()
  updatePins()
}

function showHome() {
  state.expanded = false
  changeView('home')
}

function openSearch(field = '', query = '', focus = true) {
  state.search = { field, query, places: [], loading: Boolean(query), error: false }
  changeView('search')
  if (focus) get('query')?.focus()
  if (query) scheduleQuery(query, true)
}

function renderSearch() {
  const target = get('search-results')
  if (target) target.innerHTML = searchResults(state)
}

function logQuery(query) {
  const term = query.trim()
  if (term.length < 2) return
  state.history = [term, ...state.history.filter(item => item.toLowerCase() !== term.toLowerCase())].slice(0, 10)
  persist('history', state.history)
}

function scheduleQuery(query, immediate = false, log = false) {
  const search = state.search
  const request = controller('search')
  clearTimeout(queryTimeout)
  const term = query.trim()
  search.query = query
  search.loading = term.length >= 2
  search.error = false
  search.places = []
  renderSearch()
  updatePins()
  if (!search.loading) return
  if (log) logQuery(query)
  queryTimeout = setTimeout(async () => {
    try {
      search.places = await searchPlaces({ query, center: map?.center() || MOSCOW, signal: request.signal })
    } catch (error) {
      if (request.signal.aborted) return
      search.error = true
    }
    if (request.signal.aborted || state.view !== 'search' || state.search !== search) return
    search.loading = false
    renderSearch()
    updatePins()
  }, immediate ? 0 : 520)
}

async function openCategory(key) {
  const request = controller('category')
  const category = { key, loading: true, error: false, places: [] }
  state.category = category
  changeView('category')
  try {
    const center = state.nav?.fix?.point || map?.center() || MOSCOW
    category.places = await searchPlaces({ category: key, center, signal: request.signal })
  } catch {
    if (request.signal.aborted) return
    category.error = true
  }
  if (request.signal.aborted || state.category !== category) return
  category.loading = false
  if (state.view !== 'category') return
  render()
  updatePins()
}

async function openPlace(place) {
  if (!place) return
  state.place = place
  changeView('place')
  requestAnimationFrame(() => { if (!state.nav && state.place === place && state.view === 'place') map?.showPlace(place.point) })
  if (place.photo) return
  const request = controller('photo')
  try {
    const photo = await getPhoto(place, request.signal)
    if (!photo || request.signal.aborted || state.place !== place || state.view !== 'place') return
    state.place = { ...place, ...photo }
    render()
  } catch {
    // Available place details remain visible when an optional photo cannot load.
  }
}

function choosePlace(place, origin) {
  if (!place) return
  if (origin === 'search' && state.view === 'search') {
    logQuery(state.search.query)
    get('query')?.blur()
    const field = state.search.field
    if (field) {
      assignPoint(field, place)
      return
    }
  }
  void openPlace(place)
}

function savePlace() {
  const place = state.place
  const saved = state.bookmarks.some(item => item.id === place.id)
  state.bookmarks = saved ? state.bookmarks.filter(item => item.id !== place.id) : [place, ...state.bookmarks]
  persist('bookmarks', state.bookmarks)
  render()
  notice(saved ? 'Закладка удалена' : 'Добавлено в закладки')
}

function setTrip(kind, end = null) {
  requests.route?.abort()
  state.trip = blankTrip(kind)
  if (end) {
    state.trip.end = end
    state.trip.start = state.gps && inMoscow(state.gps.point) ? state.gps : null
  }
  changeView('route')
  void recalculate()
}

function assignPoint(field, place) {
  state.trip[field] = place
  changeView('route')
  void recalculate()
}

function cancelTrip() {
  requests.route?.abort()
  state.trip = blankTrip('car')
  map?.showRoutes([], 0)
  showHome()
}

function renderTrip() {
  if (state.view === 'route') render()
  updatePins()
  get('fix-map').hidden = !state.trip.routes.length
}

async function recalculate() {
  const request = controller('route')
  const trip = state.trip
  trip.error = ''
  trip.routes = []
  trip.selected = 0
  trip.loading = false
  map?.showRoutes([], 0)
  if (!trip.start || !trip.end) {
    renderTrip()
    return
  }
  if (metersBetween(trip.start.point, trip.end.point) < 18) {
    trip.error = 'Укажите две разные точки.'
    renderTrip()
    return
  }
  trip.loading = true
  renderTrip()
  try {
    trip.routes = await loadRoutes(trip.start, trip.end, request.signal)
    if (!trip.routes.length) trip.error = 'Автомобильный маршрут между точками не найден.'
  } catch {
    if (request.signal.aborted) return
    trip.error = 'Маршрут недоступен. Повторите запрос.'
  }
  if (request.signal.aborted || trip !== state.trip) return
  trip.loading = false
  renderTrip()
  map?.showRoutes(trip.routes, trip.selected, trip.routes.length > 0 && state.view === 'route')
}

function pick(point) {
  if (state.view !== 'pick') return false
  if (!inMoscow(point)) {
    notice('Выберите точку в Москве или Московской области')
    return true
  }
  assignPoint(pickField, { id: point.join(','), name: 'Точка на карте', detail: point.slice().reverse().map(n => n.toFixed(5)).join(', '), point })
  return true
}

function selectRoute(id) {
  if (!state.trip.routes.some(route => route.id === id)) return
  state.trip.selected = id
  map?.showRoutes(state.trip.routes, id)
  renderTrip()
}

function gpsErrorMessage(error) {
  return error.code === 1 ? 'Разрешите геолокацию в настройках браузера.'
    : error.code === 3 ? 'GPS не ответил вовремя. Попробуйте ещё раз.' : 'Геолокация сейчас недоступна.'
}

const gpsError = error => notice(gpsErrorMessage(error))

function stopMapGpsWatch() {
  if (gpsWatch === undefined) return
  navigator.geolocation.clearWatch(gpsWatch)
  gpsWatch = undefined
}

function locate(asStart = false) {
  if (!navigator.geolocation || !window.isSecureContext) {
    notice('Для GPS откройте приложение через HTTPS.')
    return
  }
  if (asStart) {
    const trip = state.trip
    const view = state.view
    const search = state.search
    navigator.geolocation.getCurrentPosition(position => {
      if (state.nav || trip !== state.trip || state.view !== view || (view === 'search' && search !== state.search)) return
      const place = acceptPosition(position, false)
      if (!inMoscow(place.point)) {
        notice('Выберите начальную точку в Москве или области.')
        return
      }
      assignPoint('start', place)
    }, gpsError, { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 })
    return
  }
  state.gpsFollowing = !state.gpsFollowing
  renderToolbar()
  if (!state.gpsFollowing) return
  if (state.gps) map?.setGPS(state.gps.point, true)
  if (gpsWatch !== undefined) return
  gpsWatch = navigator.geolocation.watchPosition(position => acceptPosition(position, state.gpsFollowing && !state.nav), error => {
    state.gpsFollowing = false
    if (error.code === 1) stopMapGpsWatch()
    renderToolbar()
    gpsError(error)
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 8000 })
}

function acceptPosition({ coords }, follow) {
  state.gps = {
    id: 'my-location', name: 'Моё местоположение', detail: 'GPS',
    point: [coords.longitude, coords.latitude],
  }
  if (!state.nav) map?.setGPS(state.gps.point, follow)
  return state.gps
}

function stopGpsFollow() {
  if (!state.gpsFollowing) return
  state.gpsFollowing = false
  renderToolbar()
}

function cancelSpeech() {
  activeUtterance = null
  window.speechSynthesis?.cancel()
  if (!recognition && !tripMusic.playing) setAudioSession('auto')
}

function speak(line, interrupt = false, preview = false) {
  const caption = get('nav-caption')
  if (caption) caption.textContent = line
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance || (state.nav && state.muted && !preview)) {
    if (!state.nav) notice('Озвучка недоступна в этом браузере.')
    return
  }
  if (window.speechSynthesis.speaking && !interrupt) return
  if (recognition) {
    const listener = recognition
    recognition = null
    listener.abort()
  }
  if (interrupt) cancelSpeech()
  tripMusic.interrupt()
  const message = new SpeechSynthesisUtterance(line)
  configureUtterance(message, russianVoices(window.speechSynthesis), state.voiceStyle, state.voiceURI)
  setAudioSession('playback')
  activeUtterance = message
  const releaseAudio = () => {
    if (activeUtterance !== message) return
    activeUtterance = null
    if (!recognition) setAudioSession('auto')
  }
  message.onend = releaseAudio
  message.onerror = event => {
    if (activeUtterance !== message) return
    releaseAudio()
    if (['interrupted', 'canceled'].includes(event.error)) return
    if (!state.muted || !state.nav) notice('Русский голос недоступен. Проверьте голоса в настройках устройства.')
  }
  window.speechSynthesis.speak(message)
}

function sayCue(step, distance, interrupt = false) {
  speak(decorate(...spokenCue(step, distance), state.strong), interrupt)
}

function voiceSearch() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Recognition) {
    if (state.view !== 'search') openSearch()
    notice('Голосовой поиск здесь недоступен. Можно ввести адрес вручную.')
    return
  }
  if (state.view !== 'search') openSearch('', '', false)
  const search = state.search
  recognition?.abort()
  tripMusic.interrupt()
  cancelSpeech()
  setAudioSession('auto')
  const listener = new Recognition()
  recognition = listener
  listener.lang = 'ru-RU'
  listener.interimResults = false
  listener.onstart = () => notice('Слушаю…')
  listener.onresult = event => {
    if (state.view !== 'search' || state.search !== search) return
    const transcript = event.results[0][0].transcript
    get('query').value = transcript
    scheduleQuery(transcript, true, true)
  }
  listener.onerror = event => {
    if (recognition !== listener || event.error === 'aborted') return
    notice(event.error === 'not-allowed' ? 'Разрешите доступ к микрофону.' : 'Речь не распознана. Попробуйте ещё раз.')
  }
  listener.onend = () => {
    if (recognition !== listener) return
    recognition = null
    setAudioSession('auto')
  }
  try {
    listener.start()
  } catch {
    recognition = null
    notice('Голосовой поиск временно недоступен.')
  }
}

async function lockScreen() {
  const nav = state.nav
  try {
    if (!navigator.wakeLock || document.hidden || !nav || nav.finished) return
    const lock = await navigator.wakeLock.request('screen')
    if (state.nav !== nav || nav.finished) await lock.release()
    else keepAwake = lock
  } catch {
    // Wake lock is optional.
  }
}

function startNavigation() {
  const route = state.trip.routes.find(item => item.id === state.trip.selected)
  if (!route) return
  if (!navigator.geolocation || !window.isSecureContext) {
    notice('Откройте приложение через HTTPS, чтобы использовать GPS.')
    return
  }
  const journey = makeJourney(route)
  if (!journey.active.length) return notice('Маршрут недоступен для навигации.')
  state.overview = false
  const nav = {
    route, track: trackJourney(journey), sample: null, fix: null, status: 'Определяем геопозицию…',
    detail: '', retryGPS: false, finished: false, cue: '', cueAt: performance.now(),
    offRouteFix: null, rerouting: false, nextRerouteAt: 0, panel: false, north: false,
  }
  state.nav = nav
  stopGpsFollow()
  stopMapGpsWatch()
  map?.clearGPS()
  render()
  map?.setNavigation(true)
  map?.showRoutes([route], route.id)
  updatePins()
  paintNavFrame()
  speak('Навигация по GPS.', true)
  watchNavigationGPS(nav)
  void lockScreen()
}

function paintNavFrame() {
  const lastCaption = get('nav-caption')?.textContent || ''
  navigation.innerHTML = navFrame(state)
  get('nav-caption').textContent = lastCaption
  paintProgress()
}

function label(id, value) {
  const element = get(id)
  if (element.textContent !== value) element.textContent = value
}

function paintProgress() {
  const { sample, status, detail, retryGPS } = state.nav
  const progress = status ? null : sample
  const next = progress?.finished ? { maneuver: { type: 'arrive' } } : progress?.next
  const [instruction, symbol] = next ? describe(next) : ['', 'locate']
  const maneuverIcon = get('maneuver-icon')
  if (maneuverIcon.dataset.icon !== symbol) {
    maneuverIcon.dataset.icon = symbol
    maneuverIcon.innerHTML = icon(symbol)
  }
  label('maneuver-distance', progress ? (progress.finished ? 'Вы на месте' : formatDistance(progress.toManeuver)) : status)
  label('maneuver-street', progress?.finished ? state.trip.end.name : next?.name || instruction)
  label('maneuver-label', progress ? (next.name && !progress.finished ? instruction : '') : detail)
  label('nav-time', progress ? formatTime(progress.time) : '—')
  label('nav-distance', progress ? formatDistance(progress.remaining) : '—')
  label('nav-arrival', progress ? arrivalTime(progress.time) : '—')
  get('gps-retry').hidden = !retryGPS
  get('nav-progress').value = progress ? Math.max(0, 1 - progress.remaining / state.nav.route.distance) : 0
  const nearby = progress && !progress.finished && progress.toManeuver <= 160 && !state.overview
  map?.setManeuver(nearby ? next : null, symbol)
}

function stopNavigationGPS(nav) {
  if (nav.watch === undefined) return
  navigator.geolocation.clearWatch(nav.watch)
  nav.watch = undefined
}

function watchNavigationGPS(nav) {
  stopNavigationGPS(nav)
  nav.status = 'Определяем геопозицию…'
  nav.detail = ''
  nav.retryGPS = false
  paintProgress()
  try {
    nav.watch = navigator.geolocation.watchPosition(position => updateNavigationPosition(nav, position),
      error => navigationGPSError(nav, error), { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 })
  } catch {
    navigationGPSError(nav, { code: 2 })
  }
}

function navigationGPSError(nav, error) {
  if (state.nav !== nav || nav.finished) return
  if (error.code === 1) stopNavigationGPS(nav)
  cancelSpeech()
  nav.status = error.code === 1 ? 'Нет доступа к GPS' : 'Ждём сигнал GPS'
  nav.detail = gpsErrorMessage(error)
  nav.retryGPS = true
  paintProgress()
}

function updateNavigationPosition(nav, position) {
  if (state.nav !== nav || nav.finished) return
  const { accuracy, heading, latitude, longitude } = position.coords
  if (![accuracy, latitude, longitude].every(Number.isFinite) || accuracy < 0) return
  const previous = nav.fix
  const timestamp = position.timestamp
  if (previous && timestamp < previous.timestamp) return
  const { point } = acceptPosition(position, false)
  const moved = previous && metersBetween(previous.point, point) >= Math.max(8, accuracy * .65, previous.accuracy * .65)
  const bearing = Number.isFinite(heading) ? heading
    : moved ? bearingBetween(previous.point, point)
      : previous?.bearing ?? nav.route.legs[0].steps[0].maneuver.bearing_after ?? 0
  nav.fix = { point, accuracy, timestamp, bearing }
  nav.retryGPS = false
  map?.follow(point, bearing, { moveCamera: !state.overview, snap: !previous, north: nav.north })
  if (accuracy > maxNavigationAccuracy) {
    nav.status = 'Низкая точность GPS'
    nav.detail = 'Ожидаем более точные координаты.'
    paintProgress()
    return
  }
  updateRouteProgress(nav, nav.fix)
}

function updateRouteProgress(nav, fix) {
  const sample = nav.track(fix.point, fix.accuracy, fix.timestamp)
  if (!sample) {
    updateOffRoute(nav, fix)
    return
  }
  if (nav.rerouting) requests.reroute?.abort()
  nav.rerouting = false
  nav.offRouteFix = null
  nav.status = ''
  nav.detail = ''
  nav.sample = sample
  paintProgress()
  if (sample.finished) {
    nav.finished = true
    stopNavigationGPS(nav)
    sayCue({ maneuver: { type: 'arrive' } }, 0, true)
    void keepAwake?.release()
    return
  }
  maybeSpeakManeuver(nav, sample)
}

function maybeSpeakManeuver(nav, sample) {
  const now = performance.now()
  const cueRange = sample.toManeuver <= 50 ? 50 : sample.toManeuver <= 170 ? 170 : sample.toManeuver <= 500 ? 500 : 0
  const key = sample.index + '-' + cueRange
  if (cueRange && key !== nav.cue && now - nav.cueAt > 2200 && (state.muted || !window.speechSynthesis?.speaking)) {
    nav.cue = key
    nav.cueAt = now
    sayCue(sample.next, Math.max(10, sample.toManeuver))
  }
}

function updateOffRoute(nav, fix) {
  if (nav.rerouting) {
    nav.status = 'Перестраиваем маршрут…'
    nav.detail = 'Старт от вашей геопозиции.'
    paintProgress()
    return
  }
  if (!nav.offRouteFix) {
    nav.offRouteFix = fix
    cancelSpeech()
    get('nav-caption').textContent = ''
  }
  const first = nav.offRouteFix
  const moved = metersBetween(first.point, fix.point) > 40
  const confirmed = !nav.sample || fix.timestamp - first.timestamp >= 3500 || moved
  if (confirmed && performance.now() >= nav.nextRerouteAt) {
    void rerouteFromGPS(nav, fix)
    return
  }
  nav.status = 'Вне маршрута'
  nav.detail = 'Проверяем положение по GPS.'
  paintProgress()
}

async function rerouteFromGPS(nav, fix) {
  const request = controller('reroute')
  nav.rerouting = true
  nav.nextRerouteAt = performance.now() + 15000
  nav.status = 'Перестраиваем маршрут…'
  nav.detail = 'Старт от вашей геопозиции.'
  paintProgress()
  try {
    const [route] = await loadRoutes(fix, state.trip.end, request.signal)
    if (request.signal.aborted || state.nav !== nav) return
    if (!route) throw new Error('Вариант маршрута не найден')
    nav.track = trackJourney(makeJourney(route))
    nav.route = route
    nav.sample = null
    nav.offRouteFix = null
    nav.rerouting = false
    nav.cue = ''
    nav.cueAt = performance.now()
    map?.showRoutes([route], route.id)
    if (state.overview) map?.overview(route)
    if (nav.panel && state.view === 'steps') render()
    if (!nav.retryGPS && nav.fix.accuracy <= maxNavigationAccuracy) {
      speak(decorate('', 'Маршрут перестроен', '', state.strong), true)
      updateRouteProgress(nav, nav.fix)
    }
  } catch {
    if (request.signal.aborted || state.nav !== nav) return
    nav.rerouting = false
    nav.status = 'Маршрут недоступен'
    nav.detail = 'Следующая попытка при обновлении GPS.'
    paintProgress()
  }
}

function endNavigation() {
  stopNavigationGPS(state.nav)
  requests.reroute?.abort()
  cancelSpeech()
  void keepAwake?.release()
  keepAwake = undefined
  state.nav = null
  navigation.replaceChildren()
  map?.end()
  map?.setNavigation(false)
  if (state.gps) map?.setGPS(state.gps.point, false)
  cancelTrip()
}

function toggleOverview() {
  state.overview = !state.overview
  paintNavFrame()
  const nav = state.nav
  if (state.overview) map?.overview(nav.route)
  else if (nav.fix) map?.follow(nav.fix.point, nav.fix.bearing, { snap: true, north: nav.north })
}

function recenterNavigation() {
  const nav = state.nav
  if (state.overview) {
    toggleOverview()
    return
  }
  if (nav.fix) map?.follow(nav.fix.point, nav.fix.bearing, { snap: true, north: nav.north })
  else notice('Ожидаем геопозицию.')
}

function openNavigationPanel(section) {
  state.nav.panel = true
  if (section === 'search') openSearch()
  else if (['parking', 'fuel'].includes(section)) void openCategory(section)
  else changeView(section)
}

function closePanel() {
  if (state.nav) {
    state.nav.panel = false
    changeView('route')
    return
  }
  showHome()
}

async function updateWeather() {
  state.weatherLoading = true
  if (state.view === 'weather') render()
  try {
    state.weather = await getWeather()
  } catch {
    // The weather panel offers a retry when the provider is unavailable.
  } finally {
    state.weatherLoading = false
    renderToolbar()
    if (state.view === 'weather') render()
  }
}

function install() {
  if (!pendingInstall) {
    changeView('install')
    return
  }
  const prompt = pendingInstall
  pendingInstall = null
  void prompt.prompt()
}

const actions = {
  home: () => { if (state.trip.start || state.trip.end) cancelTrip(); else showHome() },
  close: closePanel,
  profile: () => changeView('profile'),
  layers: () => changeView('layers'),
  north: () => map?.north(),
  traffic: () => changeView('traffic'),
  weather: () => changeView('weather'),
  'weather-retry': updateWeather,
  plus: () => map?.zoom(1),
  minus: () => map?.zoom(-1),
  locate: () => locate(),
  search: () => openSearch(),
  'voice-search': voiceSearch,
  bookmarks: () => changeView('bookmarks'),
  spots: () => {
    changeView('spots')
    requestAnimationFrame(() => { if (state.view === 'spots') map?.showPoints(recommendations.map(place => place.point)) })
  },
  ai: () => changeView('ai'),
  taxi: () => setTrip('taxi'),
  route: () => { if (state.trip.start || state.trip.end) changeView('route'); else setTrip('car') },
  'route-place': () => setTrip('car', state.place),
  'route-start': () => openSearch('start'),
  'route-end': () => openSearch('end'),
  'close-search': () => state.search.field ? changeView('route') : closePanel(),
  'clear-history': () => { state.history = []; persist('history', []); renderSearch() },
  'search-retry': () => scheduleQuery(state.search.query, true),
  history: i => { get('query').value = state.history[i]; scheduleQuery(state.history[i], true) },
  'search-result': i => choosePlace(state.search.places[i], 'search'),
  'category-result': i => choosePlace(state.category.places[i], 'category'),
  bookmark: i => choosePlace(state.bookmarks[i], 'bookmark'),
  editorial: i => choosePlace(recommendations[i], 'editorial'),
  'toggle-bookmark': savePlace,
  food: () => openCategory('food'),
  fuel: () => openCategory('fuel'),
  transit: () => openCategory('transit'),
  'category-refresh': () => openCategory(state.category.key),
  'toggle-traffic': () => {
    state.traffic = !state.traffic
    map?.setTraffic(state.traffic)
    renderToolbar()
    render()
  },
  'theme-dark': () => changeTheme('dark'),
  'theme-light': () => changeTheme('light'),
  'toggle-strong': () => { state.strong = !state.strong; persist('strong', state.strong); render() },
  'voice-style': index => {
    const style = voiceStyles[index]
    if (!style) return
    state.voiceStyle = style.id
    persist('voiceStyle', style.id)
    render()
  },
  listen: () => speak(decorate('Через триста метров', 'Поверните направо', '', state.strong), true, true),
  install,
  'route-retry': recalculate,
  'close-route': cancelTrip,
  'select-route': selectRoute,
  'close-pick': () => changeView('route'),
  pick: () => { pickField = state.search.field; get('query')?.blur(); changeView('pick') },
  'pick-center': () => pick(map?.center() || MOSCOW),
  'start-gps': () => locate(true),
  'route-gps': () => locate(true),
  swap: () => {
    const { start, end } = state.trip
    state.trip.start = end
    state.trip.end = start
    void recalculate()
  },
  go: startNavigation,
  'gps-retry': () => watchNavigationGPS(state.nav),
  'audio-mute': () => {
    state.muted = !state.muted
    persist('muted', state.muted)
    if (state.muted) {
      tripMusic.interrupt()
      cancelSpeech()
    } else {
      prepareMusic()
      if (state.nav?.sample && !state.nav.status) {
        const { sample } = state.nav
        sayCue(sample.finished ? { maneuver: { type: 'arrive' } } : sample.next, sample.finished ? 0 : sample.toManeuver, true)
      }
    }
    if (state.nav) paintNavFrame()
    if (state.view === 'profile') render()
  },
  'nav-overview': toggleOverview,
  'nav-recenter': recenterNavigation,
  'nav-north': () => {
    const nav = state.nav
    nav.north = !nav.north
    if (nav.north && (state.overview || !nav.fix)) map?.north()
    else recenterNavigation()
    paintNavFrame()
  },
  'nav-plus': () => map?.zoom(1, !state.overview),
  'nav-minus': () => map?.zoom(-1, !state.overview),
  'nav-steps': () => openNavigationPanel('steps'),
  'nav-layers': () => openNavigationPanel('layers'),
  'nav-parking': () => openNavigationPanel('parking'),
  'nav-search': () => openNavigationPanel('search'),
  'nav-fuel': () => openNavigationPanel('fuel'),
  'nav-bookmarks': () => openNavigationPanel('bookmarks'),
  'nav-profile': () => openNavigationPanel('profile'),
  'nav-end': endNavigation,
}

function changeTheme(theme) {
  state.theme = theme
  persist('theme', theme)
  map?.setTheme(theme)
  render()
}

function toggleDrawer(expanded = !state.expanded) {
  if (state.view === 'home') {
    state.expanded = expanded
    render()
  } else if (!expanded) {
    const dismiss = drawerView.querySelector('.close-button')
    if (dismiss) dismiss.click()
    else showHome()
  }
}

let downY = 0
let gripDrag = false
grip.addEventListener('pointerdown', event => { downY = event.clientY; gripDrag = false; grip.setPointerCapture(event.pointerId) })
grip.addEventListener('pointerup', event => {
  const delta = event.clientY - downY
  if (Math.abs(delta) > 24) {
    gripDrag = true
    toggleDrawer(delta < 0)
  }
})
grip.addEventListener('click', () => {
  if (!gripDrag) toggleDrawer(state.view === 'home' ? !state.expanded : false)
  gripDrag = false
})

app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]')
  if (button && actions[button.dataset.action]) actions[button.dataset.action](Number(button.dataset.index))
})

app.addEventListener('input', event => {
  if (event.target.id === 'query') scheduleQuery(event.target.value)
})

app.addEventListener('change', event => {
  if (event.target.id !== 'system-voice') return
  state.voiceURI = event.target.value
  persist('voiceURI', state.voiceURI)
})

app.addEventListener('submit', event => {
  event.preventDefault()
  if (event.target.id === 'search-form') {
    get('query')?.blur()
    scheduleQuery(state.search.query, true, true)
  }
  if (event.target.id === 'ask-form') {
    const question = new FormData(event.target).get('question').trim()
    if (!question) return
    const category = /где поесть|ресторан|кафе|пообедать/.test(question.toLowerCase()) ? 'food'
      : /заправ|азс|топлив/.test(question.toLowerCase()) ? 'fuel'
      : /ближайш.*метро|транспорт|станци[яию] метро рядом/.test(question.toLowerCase()) ? 'transit'
      : /магазин.*рядом/.test(question.toLowerCase()) ? 'shop' : ''
    if (category) void openCategory(category)
    else openSearch('', question.replace(/^(где |найди(те)? |покажи(те)? )+/i, '').replace(/[?!.]+$/, ''), false)
  }
})

app.addEventListener('error', event => {
  if (event.target?.matches('img')) event.target.hidden = true
}, true)

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  if (state.nav?.panel) closePanel()
  else if (state.view !== 'home' && !state.nav) toggleDrawer(false)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    tripMusic.interrupt()
  } else {
    prepareMusic()
    if (state.nav && !state.nav.finished && (!keepAwake || keepAwake.released)) void lockScreen()
  }
})
for (const event of ['pointerup', 'click', 'keydown']) {
  document.addEventListener(event, prepareMusic, true)
}
tripMusic.start()
prepareMusic()
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); pendingInstall = event })
window.addEventListener('offline', () => mapNotice('Вы офлайн. Для новых данных карты нужен интернет.'))
window.addEventListener('online', () => mapNotice(''))
window.speechSynthesis?.addEventListener('voiceschanged', () => {
  state.voices = russianVoices(window.speechSynthesis)
  if (state.view === 'profile') render()
})

render()
renderToolbar()
if (!navigator.onLine) mapNotice('Вы офлайн. Для новых данных карты нужен интернет.')
new ResizeObserver(() => {
  if (!drawer.hidden) app.style.setProperty('--drawer-height', drawer.offsetHeight + 'px')
}).observe(drawer)

function adjustKeyboardViewport() {
  const viewport = window.visualViewport
  const editing = document.activeElement?.matches('input') && viewport?.scale === 1
  const keyboard = editing && document.documentElement.clientHeight - viewport.height > 100
  app.dataset.keyboard = String(keyboard)
  if (keyboard) app.style.setProperty('--keyboard-height', viewport.height + 'px')
  else app.style.removeProperty('--keyboard-height')
}
window.visualViewport?.addEventListener('resize', adjustKeyboardViewport)
document.addEventListener('focusin', adjustKeyboardViewport)
document.addEventListener('focusout', () => requestAnimationFrame(adjustKeyboardViewport))

async function initializeMap() {
  try {
    const { createMap } = await import('./map.js')
    map = createMap(get('map'), {
      ready: updatePins,
      rotate: compass,
      tiles: () => {
        if (tilesReady) return
        tilesReady = true
        clearTimeout(tileTimeout)
        if (navigator.onLine) mapNotice('')
      },
      drag: stopGpsFollow,
      pick,
      route: selectRoute,
      place: choosePlace,
    }, state.theme)
    map.setTraffic(state.traffic)
    if (state.nav) {
      map.setNavigation(true)
      map.showRoutes([state.nav.route], state.nav.route.id)
      const fix = state.nav.fix
      if (fix) map.follow(fix.point, fix.bearing, { moveCamera: !state.overview, snap: true, north: state.nav.north })
      paintProgress()
    } else {
      map.showRoutes(state.trip.routes, state.trip.selected, state.view === 'route' && state.trip.routes.length > 0)
      if (state.gps) map.setGPS(state.gps.point, state.gpsFollowing)
    }
    updatePins()
    tileTimeout = setTimeout(() => {
      if (!tilesReady && navigator.onLine) mapNotice('Карта не загрузилась. Проверьте подключение и обновите страницу.')
    }, 12500)
  } catch {
    mapNotice('Карта недоступна. Проверьте подключение и поддержку WebGL.')
  }
}
void initializeMap()
void updateWeather()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('./sw.js', document.baseURI)).catch(error => console.warn('PWA', error))
}
