export const MOSCOW = [37.6221, 55.7521]
export const REGION = [35.12, 54.23, 40.28, 57.08]

const photon = (import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io').replace(/\/$/, '')
const osrm = (import.meta.env.VITE_OSRM_URL || 'https://routing.openstreetmap.de/routed-car/route/v1/driving').replace(/\/$/, '')
const searchCache = new Map()
const routeCache = new Map()
let lastSearch = 0
let lastRoute = 0

export const collections = {
  food: { title: 'Где поесть', tag: 'amenity:restaurant', icon: 'food' },
  fuel: { title: 'Заправки', tag: 'amenity:fuel', icon: 'fuel' },
  transit: { title: 'Метро и транспорт', tag: 'railway:station', icon: 'train' },
  shop: { title: 'Магазины', tag: 'shop', icon: 'shop' },
}

export const recommendations = [
  { id: 'editorial-market', name: 'Усачёвский рынок', detail: 'Фуд-маркет · ул. Усачёва, 26', point: [37.56752, 55.72743], category: 'food',
    photo: './photos/market.jpg',
    credit: 'Артём Светлов, CC BY 4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Moscow_Usachevsky_market_2024-10_1729187534.webp' },
  { id: 'editorial-park', name: 'Парк «Зарядье»', detail: 'Парк · ул. Варварка, 6', point: [37.62869, 55.75145], category: 'park',
    photo: './photos/zaryadye.jpg',
    credit: 'Bestalex, CC0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Moscow._Floating_bridge_in_Zaryadye_Park.jpg' },
  { id: 'editorial-vdnh', name: 'ВДНХ', detail: 'Главный вход · проспект Мира', point: [37.6376085, 55.8262761], category: 'landmark',
    photo: './photos/vdnh.jpg',
    credit: 'Gennady Grachev, CC BY 2.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Moscow,_Main_Gate_of_the_VDNKh_(22160019302).jpg' },
  { id: 'editorial-city', name: 'Москва-Сити', detail: 'Деловой квартал · Пресненский район', point: [37.5392144, 55.7491213], category: 'building',
    photo: './photos/moscow-city.jpg',
    credit: 'Юрий Д.К., CC BY 4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Moscow_City_at_evening.jpg' },
  { id: 'editorial-tretyakov', name: 'Третьяковская галерея', detail: 'Музей · Лаврушинский пер., 10', point: [37.6202196, 55.7413613], category: 'landmark',
    photo: './photos/tretyakov.jpg',
    credit: 'Soghomon Matevosyan, CC BY-SA 4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Государственная_Третьяковская_галерея_SM_01.jpg' },
  { id: 'editorial-danilovsky', name: 'Даниловский рынок', detail: 'Фуд-маркет · Мытная улица', point: [37.6206113, 55.7121286], category: 'food',
    photo: './photos/danilovsky.jpg',
    credit: 'Andrey Filippov 安德烈, CC BY 2.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Danilovsky_Market,_Moscow,_Russia_(38901412360).jpg' },
  { id: 'editorial-gorky', name: 'Парк Горького', detail: 'Главный вход · ул. Крымский Вал, 9', point: [37.6034249, 55.7314377], category: 'park',
    photo: './photos/gorky.jpg',
    credit: 'A.Savin, Wikipedia, CC BY-SA 3.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Moscow_Gorky_Park_entrance.jpg' },
  { id: 'editorial-bolshoi', name: 'Большой театр', detail: 'Историческая сцена · Театральная пл., 1', point: [37.6186118, 55.7601296], category: 'landmark',
    photo: './photos/bolshoi.jpg',
    credit: 'Юрий Д.К., CC BY 4.0',
    photoSource: 'https://commons.wikimedia.org/wiki/File:Moscow_-_2026_-_Facade_of_the_Bolshoi_Theatre.jpg' },
]

export const rehearsalStart = { id: 'rehearsal-start', name: 'Музей Москвы', detail: 'Зубовский бульвар, 2', point: [37.59354, 55.73616] }

async function request(url, signal) {
  const timeout = AbortSignal.timeout(11000)
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

async function limit(lastTime, signal) {
  const remaining = lastTime + 1050 - Date.now()
  if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining))
  if (signal?.aborted) throw signal.reason
}

function keep(cache, key, value) {
  if (cache.size >= 45) cache.delete(cache.keys().next().value)
  cache.set(key, value)
  return value
}

const categories = {
  fuel: 'fuel', restaurant: 'food', cafe: 'food', fast_food: 'food',
  station: 'train', subway_entrance: 'train', park: 'park',
}

export function asPlace(feature) {
  const p = feature.properties
  const address = [p.street, p.housenumber].filter(Boolean).join(', ')
  const name = p.name || address || p.locality || p.district || p.city || p.state
  if (!name || feature.geometry?.type !== 'Point') return null
  const area = p.city || p.county || p.state
  const detail = [...new Set([address, area].filter(part => part && part !== name))].join(' · ')
  return {
    id: p.osm_type + p.osm_id,
    name,
    detail,
    point: feature.geometry.coordinates,
    category: categories[p.osm_value] || (p.osm_key === 'shop' ? 'shop' : 'pin'),
    osmType: p.osm_type,
    osmId: p.osm_id,
    extra: p.extra,
  }
}

export async function searchPlaces({ query = '', category, center = MOSCOW, signal }) {
  const term = query.trim()
  const station = term.match(/^(?:станция\s+)?метро\s+[«"]?(.+?)[»"]?$/i)?.[1]
  const anchor = inMoscow(center) ? center : MOSCOW
  const params = new URLSearchParams({
    limit: '18', lang: 'default',
    lat: anchor[1].toFixed(3), lon: anchor[0].toFixed(3),
  })
  let endpoint = '/api/?'
  if (category) {
    endpoint = '/reverse?'
    params.set('osm_tag', collections[category].tag)
    params.set('radius', '12')
  } else {
    params.set('q', station || term)
    if (station) params.set('osm_tag', collections.transit.tag)
    params.set('countrycode', 'RU')
    params.set('bbox', REGION.join(','))
    params.set('zoom', '11')
    params.set('location_bias_scale', '0.38')
  }
  const key = params.toString()
  if (searchCache.has(key)) return searchCache.get(key)
  await limit(lastSearch, signal)
  lastSearch = Date.now()
  const data = await request(photon + endpoint + key, signal)
  const seen = new Set()
  const places = (data.features || []).filter(({ properties: p }) =>
    !p.state || ['Москва', 'Московская область'].includes(p.state) || p.city === 'Москва'
  ).map(asPlace).filter(place => {
    if (!place) return false
    const id = place.name + '|' + place.detail + '|' + place.point.map(value => value.toFixed(3)).join(',')
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  if (term) {
    const normalize = value => String(value).toLocaleLowerCase('ru').replace(/ё/g, 'е')
      .replace(/(^|\s)(улица|ул\.?|москва|г\.)(?=\s|$)/g, ' ').replace(/[,\s]+/g, ' ').trim()
    const normalized = normalize(station || term)
    const rank = place => Number(normalize(place.name) === normalized)
    places.sort((a, b) => rank(b) - rank(a))
  }
  return keep(searchCache, key, places)
}

export async function loadRoutes(start, end, signal) {
  const points = [start, end].map(place => place.point.map(value => value.toFixed(6)).join(',')).join(';')
  if (routeCache.has(points)) return routeCache.get(points)
  await limit(lastRoute, signal)
  lastRoute = Date.now()
  const data = await request(osrm + '/' + points + '?alternatives=true&steps=true&overview=full&geometries=geojson', signal)
  return keep(routeCache, points, (data.routes || []).filter(route => route.distance > 0 && route.legs?.some(leg => leg.steps.length)).map((route, id) => ({ ...route, id })))
}

const weatherURL = import.meta.env.VITE_WEATHER_URL
  || 'https://api.open-meteo.com/v1/forecast?latitude=55.75&longitude=37.62&current=temperature_2m,weather_code,wind_speed_10m&timezone=Europe%2FMoscow'

export async function getWeather() {
  const { current } = await request(weatherURL)
  if (!current) throw new Error('No current weather')
  return current
}

const osmTypes = { N: 'node', W: 'way', R: 'relation' }

export async function getPhoto(place, signal) {
  if (!osmTypes[place.osmType] || !Number.isSafeInteger(place.osmId)) return null
  let tags = place.extra
  if (!tags) {
    const data = await request('https://api.openstreetmap.org/api/0.6/' + osmTypes[place.osmType] + '/' + place.osmId + '.json', signal)
    tags = data.elements?.[0]?.tags
  }
  const image = tags?.wikimedia_commons || tags?.image || ''
  const file = image.startsWith('File:') ? image.slice(5) : image.match(/commons\.wikimedia\.org\/wiki\/File:([^#?]+)/)?.[1]
  if (!file) return null
  const title = 'File:' + decodeURIComponent(file).replaceAll(' ', '_')
  const query = new URLSearchParams({ action: 'query', titles: title, prop: 'imageinfo',
    iiprop: 'url|extmetadata', iiurlwidth: '960', format: 'json', origin: '*' })
  const data = await request('https://commons.wikimedia.org/w/api.php?' + query, signal)
  const info = Object.values(data.query?.pages || {})[0]?.imageinfo?.[0]
  if (!info?.thumburl?.startsWith('https://') || !info.descriptionurl?.startsWith('https://')) return null
  const rawCredit = info.extmetadata?.Artist?.value || ''
  const credit = new DOMParser().parseFromString(rawCredit, 'text/html').body.textContent?.trim().slice(0, 100)
  return { photo: info.thumburl, photoSource: info.descriptionurl, credit: [credit, info.extmetadata?.LicenseShortName?.value].filter(Boolean).join(' · ') || 'Wikimedia Commons' }
}

export function inMoscow([longitude, latitude]) {
  return longitude >= REGION[0] && longitude <= REGION[2] && latitude >= REGION[1] && latitude <= REGION[3]
}
