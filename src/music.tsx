import { useEffect, useRef, useState } from 'react'
import { Music2, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import neon from './music/neon-overdrive.mp3'
import sidewalk from './music/sidewalk-shuffle.mp3'
import pixel from './music/pixel-rush.mp3'

const tracks = [
  { name: 'Neon Overdrive', style: 'Synthwave', bpm: 128, url: neon },
  { name: 'Sidewalk Shuffle', style: 'Electro funk', bpm: 106, url: sidewalk },
  { name: 'Pixel Rush', style: 'Chiptune', bpm: 150, url: pixel },
]

function preference(key: string, fallback: number, max: number) {
  try {
    const raw = localStorage.getItem('arena.' + key)
    const value = Number(raw)
    if (raw !== null && Number.isInteger(value) && value >= 0 && value <= max) return value
  } catch {
    /* Private browsing and file previews can disable storage. */
  }
  return fallback
}

export type Cue = number | 'impact' | 'guard' | 'victory' | 'defeat'
function synth(ctx: AudioContext, cue: Cue) {
  function note(
    f: number,
    to: number,
    duration: number,
    level: number,
    delay = 0,
    type: OscillatorType = 'triangle',
  ) {
    const tone = ctx.createOscillator(),
      amp = ctx.createGain(),
      t = ctx.currentTime + delay
    tone.type = type
    tone.frequency.setValueAtTime(f, t)
    tone.frequency.exponentialRampToValueAtTime(to, t + duration)
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.exponentialRampToValueAtTime(level, t + 0.008)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    tone.connect(amp).connect(ctx.destination)
    tone.start(t)
    tone.stop(t + duration)
  }
  if (typeof cue === 'number') note(cue, cue * 1.6, 0.18, 0.095)
  else if (cue === 'impact') {
    note(215, 42, 0.32, 0.34, 0, 'sine')
    note(820, 80, 0.13, 0.11)
  } else {
    const notes = {
      guard: [659, 988, 1318],
      victory: [523, 659, 784, 1046, 1318],
      defeat: [392, 330, 294, 220],
    }
    notes[cue].forEach((f, i) => note(f, f, 0.55, 0.104, i * (cue === 'guard' ? 0.06 : 0.12)))
  }
}

export function useAudio() {
  const audio = useRef<HTMLAudioElement>(null)
  const context = useRef<AudioContext | null>(null)
  const gain = useRef<GainNode | null>(null)
  const started = useRef(false)
  const [track, setTrack] = useState(() => preference('track', 0, tracks.length - 1))
  const [volume, setVolume] = useState(() => preference('volume', 32, 100))
  const [enabled, setEnabled] = useState(() => !!preference('music', 1, 1))
  const [effects, setEffects] = useState(() => !!preference('effects', 1, 1))
  // A turn can finish after the player has changed the sound preference.
  const effectsEnabled = useRef(effects)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    try {
      for (const [key, value] of Object.entries({
        track,
        volume,
        music: +enabled,
        effects: +effects,
      }))
        localStorage.setItem('arena.' + key, String(value))
    } catch {
      /* Sound still works without saved preferences. */
    }
  }, [track, volume, enabled, effects])
  useEffect(() => {
    if (gain.current && context.current)
      gain.current.gain.setTargetAtTime(volume / 100, context.current.currentTime, 0.025)
    else if (audio.current) audio.current.volume = volume / 100
  }, [volume])

  function activate() {
    try {
      if (!context.current) {
        const ctx = (context.current = new AudioContext())
        // Use a gain node so the slider also works on mobile browsers with fixed media volume.
        const node = ctx.createGain()
        node.gain.value = volume / 100
        ctx.createMediaElementSource(audio.current!).connect(node).connect(ctx.destination)
        gain.current = node
        audio.current!.volume = 1
      }
      if (context.current.state === 'suspended') void context.current.resume().catch(() => {})
    } catch {
      /* The HTML player can also run without Web Audio. */
    }
  }
  function ping(cue: Cue = 370) {
    if (!effectsEnabled.current || document.hidden) return
    activate()
    if (context.current) synth(context.current, cue)
  }
  function play(index: number) {
    const el = audio.current
    if (!el || document.hidden) return
    activate()
    setError(false)
    started.current = true
    if (el.dataset.track !== String(index)) {
      el.src = tracks[index].url
      el.dataset.track = String(index)
    }
    void el.play().catch((e) => {
      if (e.name !== 'AbortError') setError(true)
    })
  }
  function unlock() {
    if (enabled && !started.current && !error) play(track)
  }
  function select(index: number) {
    const next = (index + tracks.length) % tracks.length
    setEnabled(true)
    setTrack(next)
    play(next)
  }
  function toggle() {
    if (!playing) select(track)
    else {
      setEnabled(false)
      audio.current?.pause()
    }
  }
  function toggleEffects() {
    if (!effects) {
      activate()
      if (context.current) synth(context.current, 400)
    }
    effectsEnabled.current = !effects
    setEffects(!effects)
  }
  useEffect(() => {
    function visibility() {
      if (document.hidden) audio.current?.pause()
      else if (enabled && started.current) play(track)
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [enabled, track, volume])
  useEffect(
    () => () => {
      void context.current?.close()
    },
    [],
  )
  const player = (
    <audio
      ref={audio}
      preload="none"
      onPlaying={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onEnded={() => select(track + 1)}
      onError={() => setError(true)}
    />
  )
  const effectLabel = effects ? 'Mute sound effects' : 'Enable sound effects'
  const effectIcon = effects ? <Volume2 /> : <VolumeX />
  const controls = (
    <div className="radio">
      <div className="tracklist">
        {tracks.map((song, i) => (
          <button
            key={song.name}
            className={i === track ? 'on' : ''}
            aria-pressed={track === i && playing}
            onClick={() => (i === track ? toggle() : select(i))}
          >
            <span className="album">{i === track && playing ? <Pause /> : <Play />}</span>
            <span>
              <strong>{song.name}</strong>
              <small>
                {song.style} · {song.bpm} BPM
              </small>
            </span>
            {i === track && playing && <Equalizer />}
          </button>
        ))}
      </div>
      <div className="transport">
        <button aria-label="Previous song" onClick={() => select(track - 1)}>
          <SkipBack />
        </button>
        <button aria-label={playing ? 'Pause music' : 'Play music'} onClick={toggle}>
          {playing ? <Pause /> : <Play />}
        </button>
        <button aria-label="Next song" onClick={() => select(track + 1)}>
          <SkipForward />
        </button>
      </div>
      <label>
        Music volume <span>{volume}%</span>
        <input
          type="range"
          aria-label="Music volume"
          min="0"
          max="100"
          value={volume}
          onChange={(e) => setVolume(+e.target.value)}
        />
      </label>
      <button className="secondary" onClick={toggleEffects}>
        {effectIcon} Sound effects {effects ? 'on' : 'off'}
      </button>
      <p aria-live="polite">
        {error
          ? 'Playback unavailable. Press play to retry.'
          : !started.current && enabled
            ? 'Music starts with your first battle action.'
            : playing
              ? 'Now playing · ' + tracks[track].name
              : 'Music paused'}
      </p>
    </div>
  )
  return { ping, unlock, player, controls, playing, effectIcon, effectLabel, toggleEffects }
}
export function Equalizer() {
  return (
    <span className="eq" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}
export function MusicButton({ playing, open }: { playing: boolean; open: () => void }) {
  return (
    <button aria-label="Arena radio" title="Music and sound" onClick={open}>
      {playing ? <Equalizer /> : <Music2 />}
    </button>
  )
}
