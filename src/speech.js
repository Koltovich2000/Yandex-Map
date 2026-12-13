export const voiceStyles = [
  { id: 'cartoon', label: 'Мультяшный', pitch: 1.55, rate: 1.13 },
  { id: 'grumpy', label: 'Ворчун', pitch: .68, rate: .88 },
  { id: 'natural', label: 'Обычный', pitch: 1, rate: 1.03 },
]

export function russianVoices(synth) {
  return (synth?.getVoices() || []).filter(voice => /^ru(?:-|_|$)/i.test(voice.lang))
}

export function configureUtterance(message, voices, styleId, voiceURI) {
  const style = voiceStyles.find(item => item.id === styleId) || voiceStyles[0]
  message.lang = 'ru-RU'
  message.voice = voices.find(voice => voice.voiceURI === voiceURI)
    || voices.find(voice => voice.localService) || voices[0] || null
  message.pitch = style.pitch
  message.rate = style.rate
}

export function setAudioSession(type) {
  try {
    const session = navigator.audioSession
    if (session && session.type !== type) session.type = type
  } catch {
    // Audio Session is optional; the device can still choose the route itself.
  }
}
