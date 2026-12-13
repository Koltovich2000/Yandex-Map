import { Map, Marker, ScaleControl, LngLatBounds, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import liberty from './liberty.json'
import { icon } from './icons.js'

setWorkerUrl(workerUrl)

const paints = {
  background: '#182331',
  landuse_residential: '#222d3e',
  park: '#193c39',
  park_outline: '#234942',
  landcover_wood: '#1b3c39',
  landcover_grass: '#213b35',
  landcover_ice: '#486383',
  landuse_pitch: '#26443e',
  landuse_track: '#30463f',
  landuse_cemetery: '#243c3b',
  landuse_hospital: '#302c3f',
  landuse_school: '#373749',
  water: '#173a59',
  landcover_sand: '#383d43',
  aeroway_fill: '#2c3748',
  aeroway_runway: '#546179',
  aeroway_taxiway: '#414f65',
  building: '#333d50',
  'building-3d': '#333d50',
  boundary_3: '#46556c',
  boundary_2: '#647a93',
  boundary_disputed: '#546579',
}
const roadPaints = [
  [/rail/, '#303e54'],
  [/casing/, '#192536'],
  [/motorway/, '#be8369'],
  [/trunk_primary/, '#677f9c'],
  [/secondary_tertiary/, '#526885'],
  [/minor|street/, '#3b4e68'],
  [/path/, '#43516a'],
  [/.*/, '#3c4b60'],
]
const localName = ['coalesce', ['get', 'name:ru'], ['get', 'name:nonlatin'], ['get', 'name'], ['get', 'name:en']]
const geojson = features => ({ type: 'FeatureCollection', features })

function makeStyle(theme) {
  const style = structuredClone(liberty)
  style.name = 'Поворот · ' + (theme === 'dark' ? 'Ночь' : 'День')
  const labels = style.layers.filter(layer => layer.type === 'symbol' && layer.layout['text-field'])
  for (const layer of labels) {
    if (!layer.id.includes('shield')) layer.layout['text-field'] = localName
    if (layer.id.startsWith('poi')) layer.layout['text-font'] = ['Noto Sans Regular']
    if (layer.id === 'label_city_capital') {
      layer.layout['text-anchor'] = 'top'
      layer.layout['text-offset'] = [0, .68]
    }
  }
  style.layers.push({
    id: 'district-names', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 10.1, maxzoom: 15,
    filter: ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood'], true, false],
    layout: { 'text-field': localName, 'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10.1, 10.5, 14, 14], 'text-max-width': 12, 'text-padding': 4 },
    paint: { 'text-color': '#555d6e', 'text-halo-width': 1.3, 'text-halo-color': '#fff' },
  })
  if (theme === 'light') return style
  for (const layer of style.layers) {
    const { id, type, paint } = layer
    if (!paint) continue
    if (id === 'natural_earth' || id === 'road_area_pattern') {
      layer.layout = { ...layer.layout, visibility: 'none' }
      continue
    }
    const color = paints[id]
      || (id.startsWith('waterway') && type === 'line' && '#234766')
      || (/^(road|bridge|tunnel)_/.test(id) && type === 'line' && roadPaints.find(([pattern]) => pattern.test(id))[1])
    if (color) paint[type + '-color'] = color
    if (type === 'line' && /^(road|bridge|tunnel)_trunk_primary$/.test(id)) {
      paint['line-color'] = ['match', ['get', 'class'], 'trunk', '#a88172', '#677f9c']
    }
    if (paint['fill-outline-color']) paint['fill-outline-color'] = id === 'building' ? '#3d495b' : '#2c3d4c'
    if (type !== 'symbol' || !layer.layout['text-field'] || id.includes('shield')) continue
    const major = id === 'label_city_capital' || id === 'label_city'
    const isRoad = layer['source-layer'] === 'transportation_name'
    paint['text-color'] = major ? '#f0f3ff' : isRoad ? '#a7b9d1' : id === 'district-names' ? '#a6b0c1' : '#b4c5db'
    paint['text-halo-color'] = '#192435'
    paint['text-halo-width'] = major ? 2 : 1.3
    paint['text-halo-blur'] = .35
  }
  return style
}

export function createMap(element, callbacks, initialTheme) {
  let routes = []
  let activeRoute = 0
  let traffic = false
  let markers = []
  let gpsMarker
  let carMarker
  let maneuverMarker
  let navigating = false
  let followZoom = 16.4
  let theme = initialTheme
  const desktop = matchMedia('(min-width: 760px)')
  const map = new Map({
    container: element,
    style: makeStyle(theme),
    center: desktop.matches ? [37.605, 55.760] : [37.617, 55.762],
    zoom: desktop.matches ? 10.25 : 9.35,
    minZoom: 3, maxZoom: 20, maxPitch: 60,
    attributionControl: false,
    renderWorldCopies: false,
    canvasContextAttributes: { antialias: true },
    localIdeographFontFamily: false,
    locale: { 'ScaleControl.Meters': 'м', 'ScaleControl.Kilometers': 'км' },
  })
  const scale = new ScaleControl({ maxWidth: 75, unit: 'metric' })
  document.querySelector('#map-scale').append(scale.onAdd(map))
  map.getCanvas().setAttribute('aria-label', 'Интерактивная карта Москвы и Московской области')

  const redraw = () => {
    const source = map.getSource('journey')
    if (!source) return
    source.setData(geojson(routes.map(route => ({
      type: 'Feature', properties: { id: route.id }, geometry: route.geometry,
    }))))
    map.setFilter('journey-alt', ['!=', ['get', 'id'], activeRoute])
    for (const id of ['journey-casing', 'journey-main']) map.setFilter(id, ['==', ['get', 'id'], activeRoute])
  }

  function routeColors() {
    if (navigating) return ['#103933', theme === 'dark' ? '#54e3b3' : '#008765']
    return theme === 'dark' ? ['#191919', '#f0f0f0'] : ['#f5f5f5', '#303030']
  }

  map.on('style.load', () => {
    const label = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id
    map.addLayer({
      id: 'traffic-demo', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 7,
      filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, false],
      layout: { 'line-cap': 'round', visibility: traffic ? 'visible' : 'none' },
      paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 12, 3.2, 17, 7],
        'line-color': ['match', ['get', 'class'], 'motorway', '#eeeeee', 'trunk', '#aaaaaa', '#666666'] },
    }, label)
    map.addSource('journey', { type: 'geojson', data: geojson([]) })
    const [casing, main] = routeColors()
    for (const layer of [
      ['journey-alt', theme === 'dark' ? '#9a9a9a' : '#808080', 5],
      ['journey-casing', casing, 10],
      ['journey-main', main, 6.5],
    ]) {
      map.addLayer({ id: layer[0], type: 'line', source: 'journey',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': layer[1], 'line-width': layer[2], 'line-opacity': .96 } }, label)
    }
    redraw()
    callbacks.ready()
  })
  map.on('click', event => {
    if (callbacks.pick(event.lngLat.toArray())) return
    if (map.getLayer('journey-alt')) {
      const area = [[event.point.x - 8, event.point.y - 8], [event.point.x + 8, event.point.y + 8]]
      const alternative = map.queryRenderedFeatures(area, { layers: ['journey-alt'] })[0]
      if (alternative) callbacks.route(alternative.properties.id)
    }
  })
  map.on('rotate', () => callbacks.rotate(map.getBearing()))
  map.on('dragstart', () => callbacks.drag())
  map.on('sourcedata', event => {
    if (event.sourceId === 'openmaptiles' && event.tile?.state === 'loaded') callbacks.tiles()
  })
  new ResizeObserver(() => map.resize()).observe(element)

  function setMarkers(items) {
    markers.forEach(marker => marker.remove())
    markers = items.map(({ place, key, kind }) => {
      const marker = document.createElement('button')
      marker.className = 'map-pin map-pin--' + kind
      marker.type = 'button'
      marker.setAttribute('aria-label', place.name)
      marker.innerHTML = '<span class="map-pin-body">' + icon(kind === 'end' ? 'flag' : kind === 'start' ? 'pin' : place.category) + '</span>'
      marker.addEventListener('click', event => {
        event.stopPropagation()
        if (!['start', 'end'].includes(kind)) callbacks.place(place, key)
      })
      if (['start', 'end'].includes(kind)) {
        marker.tabIndex = -1
        marker.style.pointerEvents = 'none'
      }
      return new Marker({ element: marker, anchor: 'bottom' }).setLngLat(place.point).addTo(map)
    })
  }

  function boundsFor(points, maxZoom, bottom = 38) {
    if (!points.length) return
    const bounds = new LngLatBounds(points[0], points[0])
    points.slice(1).forEach(point => bounds.extend(point))
    const left = desktop.matches && bottom < 80 ? Math.min(484, element.clientWidth * .4) : 36
    map.fitBounds(bounds, { maxZoom, bearing: 0, pitch: 0, duration: 720,
      padding: { left, right: 42, top: Math.min(156, element.clientHeight * .26), bottom } })
  }

  return {
    zoom(delta, keepFollowing = false) {
      const zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + delta))
      if (keepFollowing) followZoom = zoom
      map.easeTo({ zoom, duration: 240 })
    },
    center: () => map.getCenter().toArray(),
    north: () => map.easeTo({ bearing: 0, pitch: 0 }),
    setTheme(next) {
      if (theme === next) return
      theme = next
      map.setStyle(makeStyle(theme), { diff: false })
    },
    setTraffic(value) {
      traffic = value
      if (map.getLayer('traffic-demo')) map.setLayoutProperty('traffic-demo', 'visibility', value ? 'visible' : 'none')
    },
    setMarkers,
    showPoints: points => boundsFor(points, 13.5),
    showPlace: point => map.easeTo({ center: point, zoom: Math.max(14.2, map.getZoom()), duration: 620,
      offset: desktop.matches ? [Math.min(190, element.clientWidth * .12), 0] : [0, 0] }),
    setGPS(point, follow) {
      if (!gpsMarker) {
        const element = document.createElement('div')
        element.className = 'gps-marker'
        element.setAttribute('aria-label', 'Моё местоположение')
        gpsMarker = new Marker({ element }).setLngLat(point).addTo(map)
      }
      gpsMarker.setLngLat(point)
      if (follow) map.easeTo({ center: point, zoom: Math.max(14, map.getZoom()), duration: 550 })
    },
    clearGPS() {
      gpsMarker?.remove()
      gpsMarker = null
    },
    showRoutes(items, selected, fit = false) {
      routes = items
      activeRoute = selected
      redraw()
      if (fit) requestAnimationFrame(() => boundsFor(items.flatMap(route => route.geometry.coordinates), 15.7))
    },
    overview(route) {
      boundsFor(route.geometry.coordinates, 16, 180)
    },
    setNavigation(value) {
      if (navigating === value) return
      navigating = value
      if (value) followZoom = 16.4
      if (map.getLayer('journey-main')) {
        const [casing, main] = routeColors()
        map.setPaintProperty('journey-casing', 'line-color', casing)
        map.setPaintProperty('journey-main', 'line-color', main)
      }
    },
    setManeuver(step, symbol) {
      if (!step?.maneuver.location) {
        maneuverMarker?.remove()
        maneuverMarker = null
        return
      }
      if (!maneuverMarker) {
        const element = document.createElement('div')
        element.className = 'next-turn-marker'
        element.setAttribute('aria-hidden', 'true')
        maneuverMarker = new Marker({ element, rotationAlignment: 'map', pitchAlignment: 'viewport' })
          .setLngLat(step.maneuver.location).addTo(map)
      }
      const element = maneuverMarker.getElement()
      if (element.dataset.symbol !== symbol) {
        element.dataset.symbol = symbol
        element.innerHTML = icon(symbol)
      }
      maneuverMarker.setLngLat(step.maneuver.location).setRotation(step.maneuver.bearing_before || 0)
    },
    follow(point, bearing, { moveCamera = true, snap = false, north = false } = {}) {
      if (!carMarker) {
        const element = document.createElement('div')
        element.className = 'car-marker'
        element.setAttribute('aria-label', 'Текущая геопозиция')
        element.innerHTML = '<span class="car-glyph"></span>'
        carMarker = new Marker({ element, rotationAlignment: 'map', pitchAlignment: 'viewport' }).setLngLat(point).addTo(map)
      }
      carMarker.setLngLat(point).setRotation(bearing)
      if (moveCamera) map.easeTo({ center: point, bearing: north ? 0 : bearing, zoom: followZoom,
        pitch: north ? 0 : 32, duration: snap ? 450 : 245, offset: [0, Math.min(97, element.clientHeight * .115)] })
    },
    end() {
      carMarker?.remove()
      carMarker = null
      maneuverMarker?.remove()
      maneuverMarker = null
      map.stop()
      map.easeTo({ bearing: 0, pitch: 0, duration: 350 })
    },
    resize: () => map.resize(),
  }
}
