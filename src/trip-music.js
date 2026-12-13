const interval = 120_000
const duration = 3
const durationMs = duration * 1000

export function createTripMusic({ canPlay, voiceBusy, onPlayback }) {
  let context
  let clip
  let loading
  let timer
  let source

  function prepare() {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    context ||= new Audio()
    if (context.state !== 'running') void context.resume().catch(() => {})
    if (clip || loading) return
    loading = fetch(new URL('./gazyava.mp3', document.baseURI)).then(response => {
      if (!response.ok) throw new Error('Trip audio unavailable')
      return response.arrayBuffer()
    }).then(data => context.decodeAudioData(data)).then(buffer => { clip = buffer })
      .catch(() => {}).finally(() => { loading = null })
  }

  function endPlayback(playing) {
    if (source !== playing) return
    source = null
    playing.disconnect()
    onPlayback(false)
  }

  function interrupt() {
    if (!source) return
    const playing = source
    endPlayback(playing)
    playing.stop()
  }

  function stop() {
    clearTimeout(timer)
    interrupt()
  }

  function play() {
    const playing = context.createBufferSource()
    playing.buffer = clip
    playing.connect(context.destination)
    source = playing
    playing.onended = () => endPlayback(playing)
    onPlayback(true)
    playing.start(0, 0, duration)
  }

  function schedule(start) {
    const end = start + interval
    const offset = Math.random() * (interval - durationMs)
    timer = setTimeout(() => attempt(end), Math.max(0, start + offset - performance.now()))
  }

  function attempt(end) {
    const now = performance.now()
    const remaining = end - now - durationMs
    if (remaining > 0 && canPlay()) {
      if (!clip || context.state !== 'running' || voiceBusy()) {
        timer = setTimeout(() => attempt(end), Math.min(500, remaining))
        return
      }
      play()
    }
    schedule(Math.max(end, now))
  }

  return {
    prepare,
    start() {
      stop()
      schedule(performance.now())
    },
    stop,
    interrupt,
    get playing() { return Boolean(source) },
  }
}
