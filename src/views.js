import { icon } from './icons.js'
import { arrivalTime, describe, formatDistance, formatTime } from './navigation.js'
import { collections, recommendations } from './services.js'
import { voiceStyles } from './speech.js'

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]))

export const iconButton = (action, symbol, label, classes = '', extra = '') =>
  '<button type="button" class="icon-button ' + classes + '" data-action="' + action
  + '" aria-label="' + escape(label) + '" title="' + escape(label) + '" ' + extra + '>' + icon(symbol) + '</button>'

export const actionButton = (action, symbol, label, classes = '', extra = '') =>
  '<button type="button" class="action-button ' + classes + '" data-action="' + action + '" ' + extra + '>'
  + (symbol ? icon(symbol) : '') + '<span>' + escape(label) + '</span></button>'

const badge = (text = 'ДЕМО') => '<span class="demo-badge">' + text + '</span>'

export function weatherInfo(code) {
  if (code === 0) return ['Ясно', 'sun']
  if (code === 1 || code === 2) return ['Переменная облачность', 'partlyCloudy']
  if (code === 3) return ['Облачно', 'cloud']
  if (code <= 48) return ['Туман', 'cloud']
  if (code <= 57) return ['Морось', 'drizzle']
  if (code <= 67 || code === 80 || code === 81 || code === 82) return ['Дождь', 'rain']
  if (code <= 86) return ['Снег', 'snow']
  return ['Гроза', 'storm']
}

function degrees(temperature) {
  const rounded = Math.round(temperature)
  return (rounded > 0 ? '+' : rounded < 0 ? '−' : '') + Math.abs(rounded) + '°'
}

export function toolbar(state) {
  const temperature = state.weather ? degrees(state.weather.temperature_2m) : '—'
  const weatherIcon = state.weather ? weatherInfo(state.weather.weather_code)[1] : 'cloud'
  return `
    <div class="map-top-left">
      ${iconButton('profile', 'profile', 'Профиль и настройки', 'map-button profile-button')}
    </div>
    <div class="map-top-right">
      ${iconButton('layers', 'layers', 'Слои карты', 'map-button')}
      ${iconButton('traffic', 'activity', 'Дорожная обстановка', 'map-button' + (state.traffic ? ' is-on' : ''), 'aria-pressed="' + state.traffic + '"')}
      <button type="button" class="icon-button map-button weather-button" data-action="weather" aria-label="Погода в Москве">
        ${icon(weatherIcon)}<span>${temperature}</span>
      </button>
      <button type="button" data-action="north" class="compass icon-button" hidden aria-label="Сбросить поворот карты">${icon('compass')}</button>
    </div>
    <span class="traffic-chip" ${state.traffic ? '' : 'hidden'}>${icon('activity')} Пробки · демо</span>
    <div class="map-zoom">
      ${iconButton('plus', 'plus', 'Приблизить', 'map-button')}
      ${iconButton('minus', 'minus', 'Отдалить', 'map-button')}
    </div>
    ${iconButton('route', 'route', 'Построить маршрут', 'map-button map-route')}
    ${iconButton('locate', 'nav', 'Моё местоположение', 'map-button map-location' + (state.gpsFollowing ? ' is-on' : ''))}
  `
}

const tabs = [
  ['home', 'nav', 'Навигатор'], ['fuel', 'fuel', 'Заправки'],
  ['transit', 'train', 'Транспорт'], ['taxi', 'taxi', 'Такси'],
]

export function tabBar(active) {
  return tabs.map(([action, symbol, text]) => `<button type="button" class="tab ${action === active ? 'active' : ''}"
      data-action="${action}" ${action === active ? 'aria-current="page"' : ''}>
      <span class="tab-icon">${icon(symbol)}</span><span>${text}</span></button>`).join('')
}

const chip = (action, symbol, label) => `<button type="button" data-action="${action}" class="chip">
  <span class="chip-icon">${icon(symbol)}</span>${label}</button>`

function card(place, i) {
  return `<button type="button" class="photo-card" data-action="editorial" data-index="${i}" aria-label="${escape(place.name)}">
    <img src="${escape(place.photo)}" alt="" draggable="false" loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async">
    <span class="photo-card-icon">${icon(place.category)}</span>
    <span class="photo-card-title">${escape(place.name)}</span>
  </button>`
}

const cards = () => '<div class="photo-grid">' + recommendations.map(card).join('') + '</div>'

const home = () => `
  <div class="home-search">
    <div class="search-shell">
      <button type="button" class="search-trigger" data-action="search">${icon('search')}<span>Поиск мест и адресов</span></button>
      ${iconButton('voice-search', 'mic', 'Голосовой поиск', 'search-mic')}
    </div>
    ${iconButton('bookmarks', 'save', 'Закладки', 'bookmark-trigger')}
  </div>
  <div class="chips">
    ${chip('ai', 'ai', 'Спросить AI')}
    ${chip('food', 'food', 'Где поесть')}
    ${chip('fuel', 'fuel', 'АЗС рядом')}
  </div>
  <div class="section-heading">
    <h2>Места в Москве</h2>
    <button class="text-button" type="button" data-action="spots">На карте ${icon('next')}</button>
  </div>
  ${cards()}
`

function header(title, demo = false, close = 'close') {
  return `<div class="panel-header"><h1>${title}</h1>${demo ? badge() : ''}${iconButton(close, 'close', 'Закрыть', 'close-button')}</div>`
}

function option(action, symbol, title, detail, selected, extra = '') {
  return `<button type="button" class="option ${selected ? 'selected' : ''}" data-action="${action}" ${extra}>
    <span class="option-icon">${icon(symbol)}</span>
    <span class="option-text"><strong>${escape(title)}</strong>${detail ? '<small>' + escape(detail) + '</small>' : ''}</span>
    ${icon(selected ? 'check' : 'next', 'option-end')}
  </button>`
}

export const status = (heading, detail = '') =>
  '<div class="status-text"><strong>' + escape(heading) + '</strong>' + (detail ? '<small>' + escape(detail) + '</small>' : '') + '</div>'

export function listPlaces(places, action = 'search-result') {
  return places.map((place, i) => option(action, place.category, place.name, place.detail, false, 'data-index="' + i + '"')).join('')
}

function search(state) {
  const search = state.search
  const heading = search.field === 'start' ? 'Начальная точка' : search.field === 'end' ? 'Конечная точка' : 'Поиск по карте'
  return header(heading, false, 'close-search') + `
    <form class="input-shell" id="search-form" role="search">
      ${icon('search')}<input id="query" type="search" dir="auto" placeholder="Адрес, место или метро" aria-label="Адрес, место или метро"
        value="${escape(search.query)}" autocomplete="off" enterkeyhint="search">
      ${iconButton('voice-search', 'mic', 'Голосовой поиск', 'search-mic')}
    </form>
    ${search.field ? '<div class="compact-actions">' + actionButton('pick', 'pin', 'На карте')
      + (search.field === 'start' ? actionButton('start-gps', 'locate', 'Моё местоположение') : '') + '</div>' : ''}
    <div class="panel-list" id="search-results" aria-live="polite"></div>
  `
}

export function searchResults(state) {
  const search = state.search
  if (search.loading) return status('Ищем в Москве и области…')
  if (search.error) return status('Поиск временно недоступен', 'Проверьте интернет и повторите запрос.') + actionButton('search-retry', 'search', 'Повторить')
  if (search.query.trim().length >= 2) return search.places.length ? listPlaces(search.places) : status('Места не найдены', 'Уточните улицу, номер дома или название.')
  if (state.history.length) {
    return `<div class="section-heading secondary"><h2>Недавние запросы</h2><button class="text-button" data-action="clear-history" type="button">Очистить</button></div>`
      + state.history.map((term, i) => option('history', 'clock', term, '', false, 'data-index="' + i + '"')).join('')
  }
  return status('Что ищем?', 'Введите название, адрес или станцию метро.')
}

function placePanel(place, saved, canRoute) {
  return header(escape(place.name)) + `
    <p class="panel-description">${escape(place.detail || 'Москва и область')}</p>
    ${place.photo ? `<figure class="place-photo">
      <img src="${escape(place.photo)}" alt="${escape(place.name)}">
      <figcaption>Фото · <a href="${escape(place.photoSource)}" target="_blank" rel="noopener">${escape(place.credit)}</a></figcaption>
    </figure>` : ''}
    <div class="panel-actions">
      ${canRoute ? actionButton('route-place', 'route', 'Сюда', 'primary') : ''}
      ${iconButton('toggle-bookmark', 'save', saved ? 'Убрать из закладок' : 'Сохранить в закладки', saved ? 'is-on' : '', 'aria-pressed="' + saved + '"')}
    </div>`
}

function routePanel(state) {
  const { start, end, routes, selected, loading, error, kind } = state.trip
  const taxi = kind === 'taxi'
  const active = routes.find(route => route.id === selected)
  const time = active ? formatTime(active.duration) : ''
  const fare = active ? (180 + Math.round((active.distance / 1000 * 24 + active.duration / 60 * 6) / 10) * 10) + ' ₽' : ''
  return header(taxi ? 'Такси' : 'Маршрут', taxi, 'close-route')
    + (taxi ? '<p class="panel-description">Примерный расчёт стоимости поездки.</p>' : '')
    + `<div class="route-fields">
      <div>
        <button type="button" data-action="route-start"><span class="endpoint-dot"></span><span>${escape(start?.name || 'Откуда')}</span>${icon('next')}</button>
        <button type="button" data-action="route-end"><span class="endpoint-dot end"></span><span>${escape(end?.name || 'Куда')}</span>${icon('next')}</button>
      </div>
      ${iconButton('swap', 'swap', 'Поменять точки местами', 'swap-button')}
    </div>`
    + (loading ? status('Строим автомобильный маршрут…') : '')
    + (error ? status(error) + actionButton('route-retry', 'route', 'Повторить') : '')
    + (active ? `
      <div class="route-options" aria-label="Варианты маршрута">
        ${routes.map((route, i) => `<button type="button" class="route-option ${route.id === selected ? 'active' : ''}"
          data-action="select-route" data-index="${route.id}" aria-pressed="${route.id === selected}">
          <strong>${formatTime(route.duration)}</strong><small>${formatDistance(route.distance)}</small><span>${i === 0 ? 'Основной' : 'Вариант ' + (i + 1)}</span>
        </button>`).join('')}
      </div>
      <div class="route-meta">${icon('clock')} Прибытие в ${arrivalTime(active.duration)}${taxi ? ' · ' + fare + ' (демо)' : ''}</div>
      ${taxi ? '' : '<div class="panel-actions">' + actionButton('go', 'nav', 'Поехали', 'primary') + '</div>'}
    ` : '')
    + (!loading && end && !start ? '<div class="panel-actions">' + actionButton('route-gps', 'locate', 'Маршрут от меня', 'primary') + '</div>' : '')
    + (active && !taxi ? '<p class="fine-print">«Поехали» использует геопозицию устройства.</p>' : '')
}

function settings(state) {
  return header('Профиль и настройки') + `
    <div class="panel-list">
      ${option('audio-mute', state.muted ? 'muted' : 'sound', 'Звук приложения', state.muted ? 'Выключен' : 'Включён', !state.muted, 'aria-pressed="' + !state.muted + '"')}
      ${option('toggle-strong', 'sound', 'Крепкая лексика', state.strong ? 'Включена · 18+' : 'Выключена', state.strong, 'aria-pressed="' + state.strong + '"')}
    </div>
    <div class="voice-settings">
      <strong>Озвучка</strong>
      <div class="voice-options" role="group" aria-label="Стиль голоса">
        ${voiceStyles.map((style, index) => `<button type="button" class="voice-option" data-action="voice-style"
          data-index="${index}" aria-pressed="${style.id === state.voiceStyle}">${style.label}</button>`).join('')}
      </div>
      ${state.voices.length ? `<label class="system-voice"><span>Голос устройства</span>
        <select id="system-voice"><option value="">Автоматически</option>
          ${state.voices.map(voice => `<option value="${escape(voice.voiceURI)}" ${voice.voiceURI === state.voiceURI ? 'selected' : ''}>${escape(voice.name)}</option>`).join('')}
        </select></label>` : ''}
      ${option('listen', 'sound', 'Проверить голос', '', false)}
    </div>
    ${option('install', 'help', 'Установить приложение', 'На экран «Домой»', false)}
  `
}

function category(state) {
  const { key, loading, error, places } = state.category
  return header(collections[key].title)
    + '<p class="panel-description">Рядом с центром карты · OpenStreetMap</p>'
    + (loading ? status('Загружаем места…') : '')
    + (error ? status('Список временно недоступен', 'Проверьте интернет и повторите запрос.') : '')
    + (!loading && !error && !places.length ? status('Поблизости ничего не найдено') : '')
    + '<div class="panel-list">' + listPlaces(places, 'category-result') + '</div>'
    + actionButton('category-refresh', 'locate', 'Искать в этой области', 'secondary-button')
}

function maneuverList(nav) {
  const steps = nav.route.legs.flatMap(leg => leg.steps).filter(step => step.duration > 0 || step.maneuver.type === 'arrive')
  const index = nav.sample?.finished ? steps.length - 1 : nav.sample?.index || 0
  return header('По шагам') + '<ol class="maneuver-list">' + steps.slice(index).map(step => {
    const [instruction, symbol] = describe(step)
    return `<li><span class="option-icon">${icon(symbol)}</span>
      <div><strong>${instruction}</strong>${step.name ? '<small>' + escape(step.name) + '</small>' : ''}</div>
      ${step.distance > 0 ? '<small>' + formatDistance(step.distance) + '</small>' : ''}</li>`
  }).join('') + '</ol>'
}

export function view(state) {
  switch (state.view) {
    case 'home': return home()
    case 'search': return search(state)
    case 'place': return placePanel(state.place, state.bookmarks.some(place => place.id === state.place.id), !state.nav)
    case 'route': return routePanel(state)
    case 'pick': return header('Точка на карте', false, 'close-pick') + status('Коснитесь карты для выбора точки') + actionButton('pick-center', 'locate', 'Выбрать центр карты', 'primary')
    case 'category': return category(state)
    case 'spots': return header('Места в Москве') + cards()
    case 'bookmarks': return header('Закладки') + '<div class="panel-list">'
      + (state.bookmarks.length ? listPlaces(state.bookmarks, 'bookmark') : status('Здесь будут ваши места', 'Откройте карточку места и нажмите на значок закладки.')) + '</div>'
    case 'profile': return settings(state)
    case 'steps': return maneuverList(state.nav)
    case 'install': return header('Установка приложения') + status('На iPhone', 'Откройте приложение в Safari. Нажмите «Поделиться», затем «На экран “Домой”» и «Добавить».')
      + status('На других устройствах', 'Выберите установку приложения в меню браузера, если она доступна.')
    case 'layers': return header('Слои карты') + `
      <div class="theme-options">
        <button type="button" data-action="theme-dark" class="${state.theme === 'dark' ? 'active' : ''}" aria-pressed="${state.theme === 'dark'}">
          <span class="theme-swatch night">${icon('moon')}</span><strong>Тёмная</strong></button>
        <button type="button" data-action="theme-light" class="${state.theme === 'light' ? 'active' : ''}" aria-pressed="${state.theme === 'light'}">
          <span class="theme-swatch day">${icon('sun')}</span><strong>Светлая</strong></button>
      </div>
      ${option('toggle-traffic', 'activity', 'Дорожная обстановка', 'Демонстрационный слой', state.traffic, 'aria-pressed="' + state.traffic + '"')}
    `
    case 'traffic': return header('Дорожная обстановка', true)
      + '<p class="panel-description">Демонстрационный слой. Оттенки показывают пример загрузки дорог.</p>'
      + '<div class="traffic-legend"><span>Свободно</span><span>Плотно</span><span>Затор</span></div>'
      + actionButton('toggle-traffic', 'activity', state.traffic ? 'Скрыть слой' : 'Показать слой', 'primary', 'aria-pressed="' + state.traffic + '"')
    case 'weather': {
      const current = state.weather
      const info = current ? weatherInfo(current.weather_code) : []
      return header('Погода в Москве') + (current ? `<div class="weather-detail">
        ${icon(info[1])}<strong>${degrees(current.temperature_2m)}</strong><span>${info[0]}</span></div>
        <p class="weather-wind">${icon('wind')} Ветер ${Math.round(current.wind_speed_10m)} км/ч</p>
        <p class="fine-print"><a href="https://open-meteo.com/" target="_blank" rel="noopener">Данные Open-Meteo</a></p>`
        : status(state.weatherLoading ? 'Обновляем погоду…' : 'Погода временно недоступна')
          + (state.weatherLoading ? '' : actionButton('weather-retry', 'cloud', 'Обновить', 'secondary-button')))
    }
    case 'ai': return header('Спросить AI', true)
      + '<p class="panel-description">Напишите, что хотите найти. Демо распознаёт категории и передаёт запрос в поиск по карте.</p>'
      + `<form class="input-shell" id="ask-form">${icon('ai')}<input name="question" aria-label="Вопрос о местах"
        placeholder="Например, где поесть?" required maxlength="160" autocomplete="off" enterkeyhint="search">
        <button type="submit" class="icon-button" aria-label="Найти">${icon('right')}</button></form>
        <div class="compact-actions">${chip('food', 'food', 'Где поесть')}${chip('fuel', 'fuel', 'Ближайшие АЗС')}</div>`
    default: return ''
  }
}

export function navFrame(state) {
  const shortcuts = [
    ['nav-search', 'search', 'Поиск'],
    ['nav-fuel', 'fuel', 'АЗС'],
    ['nav-bookmarks', 'save', 'Закладки'],
    ['nav-profile', 'sliders', 'Настройки'],
  ]
  return `
    <div class="nav-top">
      <div class="maneuver">
        <div class="nav-mode">${badge('GPS')}<span class="visually-hidden">Навигация по геопозиции</span></div>
        <div id="maneuver-icon" class="maneuver-icon"></div>
        <div class="maneuver-copy"><strong id="maneuver-distance"></strong><span id="maneuver-street"></span><small id="maneuver-label"></small></div>
      </div>
      ${actionButton('gps-retry', 'locate', 'Повторить GPS', 'gps-retry', 'id="gps-retry" hidden')}
    </div>
    <div class="nav-tools">
      ${iconButton('nav-layers', 'layers', 'Слои карты', 'map-button')}
      ${iconButton('nav-parking', 'parking', 'Парковки рядом', 'map-button')}
      ${iconButton('audio-mute', state.muted ? 'muted' : 'sound', state.muted ? 'Включить звук' : 'Выключить звук', 'map-button', 'aria-pressed="' + state.muted + '"')}
    </div>
    <div class="nav-zoom">
      ${iconButton('nav-plus', 'plus', 'Приблизить', 'map-button')}
      ${iconButton('nav-minus', 'minus', 'Отдалить', 'map-button')}
    </div>
    <div class="nav-bottom">
      <div class="nav-quick">
        ${actionButton('nav-steps', 'list', 'По шагам', 'nav-steps')}
        ${iconButton('nav-north', 'compass', 'Север сверху', 'map-button nav-orient', 'aria-pressed="' + state.nav.north + '"')}
        ${iconButton('nav-recenter', 'locate', 'К моей геопозиции', 'map-button nav-orient')}
      </div>
      <div id="nav-caption" class="nav-caption" aria-live="off"></div>
      <div class="nav-summary">
        ${iconButton('nav-overview', state.overview ? 'nav' : 'overview', state.overview ? 'Вернуться к движению' : 'Обзор маршрута', 'map-button summary-button', 'aria-pressed="' + state.overview + '"')}
        <div class="nav-readout">
          <div class="nav-stat"><strong id="nav-distance"></strong><span>осталось</span></div>
          <div class="nav-stat"><strong id="nav-arrival"></strong><span>прибытие</span></div>
          <div class="nav-stat"><strong id="nav-time"></strong><span>в пути</span></div>
          <progress id="nav-progress" max="1" value="0" aria-label="Пройденная доля маршрута"></progress>
        </div>
        ${iconButton('nav-end', 'close', 'Завершить маршрут', 'finish-button')}
      </div>
      <div class="nav-dock" role="group" aria-label="Инструменты навигации">
        ${shortcuts.map(([action, symbol, label]) => `<button type="button" data-action="${action}">${icon(symbol)}<span>${label}</span></button>`).join('')}
      </div>
    </div>`
}
