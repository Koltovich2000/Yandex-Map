const interval = 120_000
const duration = 3

export function createTripMusic({ canPlay, voiceBusy, onPlayback }) {
  let context
  let track
  let loading
  let nextPlayback
  let pending = false
  let retryTimer
  let source

  function prepare() {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    context ||= new Audio()
    if (context.state === 'running') playPending()
    else void context.resume().then(playPending).catch(() => {})
    if (track || loading) return
    loading = fetch(new URL('./gazyava-full.mp3', document.baseURI)).then(response => {
      if (!response.ok) throw new Error('Trip audio unavailable')
      return response.arrayBuffer()
    }).then(data => context.decodeAudioData(data)).then(buffer => {
      track = buffer
      playPending()
    })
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

  function play() {
    const offset = Math.random() * Math.max(0, track.duration - duration)
    const playing = context.createBufferSource()
    playing.buffer = track
    playing.connect(context.destination)
    source = playing
    playing.onended = () => endPlayback(playing)
    onPlayback(true)
    playing.start(0, offset, duration)
  }

  function playPending() {
    clearTimeout(retryTimer)
    if (!pending) return
    if (!canPlay()) {
      pending = false
      return
    }
    if (!track || context.state !== 'running') return
    if (voiceBusy()) {
      retryTimer = setTimeout(playPending, 500)
      return
    }
    pending = false
    interrupt()
    play()
  }

  function tick() {
    const now = performance.now()
    if (now >= nextPlayback) {
      const elapsedIntervals = Math.floor((now - nextPlayback) / interval) + 1
      nextPlayback += elapsedIntervals * interval
      pending = true
      playPending()
    }
    setTimeout(tick, Math.max(0, Math.ceil(nextPlayback - performance.now())))
  }

  return {
    prepare,
    start() {
      if (nextPlayback !== undefined) return
      nextPlayback = performance.now() + interval
      tick()
    },
    interrupt,
    get playing() { return Boolean(source) },
  }
}
