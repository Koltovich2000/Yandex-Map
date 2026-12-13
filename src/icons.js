import {
  Activity, ArrowLeftRight, ArrowRight, ArrowUp, Building2,
  ArrowUpLeft, ArrowUpRight, Bookmark, CarFront, Check, ChevronDown, ChevronRight,
  CircleHelp, Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSnow, CloudSun, Compass, CornerUpLeft, CornerUpRight,
  Crosshair, Flag, Fuel, History, Landmark, Layers2, List, Map, MapPin, Mic, Minus, Moon, Navigation, ParkingSquare,
  Plus, RotateCcw, Route, Search, Settings2, ShoppingBag, Sparkles, Sun, TrainFront,
  Trees, Undo2, UserRound, Utensils, Volume2, VolumeX, Wind, X, createElement,
} from 'lucide'

const icons = {
  activity: Activity, taxi: CarFront, swap: ArrowLeftRight,
  right: ArrowRight, straight: ArrowUp, slightLeft: ArrowUpLeft, slightRight: ArrowUpRight,
  save: Bookmark, check: Check, expand: ChevronDown, next: ChevronRight, help: CircleHelp,
  cloud: Cloud, drizzle: CloudDrizzle, storm: CloudLightning, rain: CloudRain, snow: CloudSnow,
  partlyCloudy: CloudSun, compass: Compass, locate: Crosshair, flag: Flag, fuel: Fuel,
  clock: History, layers: Layers2, overview: Map, pin: MapPin, mic: Mic,
  minus: Minus, moon: Moon, nav: Navigation, plus: Plus, roundabout: RotateCcw, route: Route,
  search: Search, sliders: Settings2, shop: ShoppingBag, ai: Sparkles, sun: Sun, train: TrainFront,
  park: Trees, profile: UserRound, food: Utensils, landmark: Landmark, building: Building2, sound: Volume2, muted: VolumeX, wind: Wind,
  close: X, uturn: Undo2, turnLeft: CornerUpLeft, turnRight: CornerUpRight,
  list: List, parking: ParkingSquare,
}
const markup = {}

export function icon(name, classes = '') {
  const resolved = icons[name] ? name : 'pin'
  markup[resolved] ||= createElement(icons[resolved], {
    'aria-hidden': 'true', 'focusable': 'false', 'stroke-width': '1.8',
  }).outerHTML
  return classes ? markup[resolved].replace('<svg', '<svg class="' + classes + '"') : markup[resolved]
}
