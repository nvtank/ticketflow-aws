'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, Volume2, VolumeX } from 'lucide-react';

const notes = ['Đô', 'Rê', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Đô cao'];
const intervals = [0, 2, 4, 5, 7, 9, 11, 12];

export function Encore() {
  const sound = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(
    () => () => {
      void sound.current?.close();
      sound.current = null;
    },
    [],
  );
  function play(index: number, button: HTMLButtonElement) {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      button
        .querySelector('b')
        ?.animate(
          [
            { transform: 'translateY(0)' },
            { transform: 'translateY(-20%) rotate(-8deg)' },
            { transform: 'translateY(0)' },
          ],
          { duration: 400, easing: 'ease-out' },
        );
    }
    if (muted || unavailable) return;
    try {
      const audio = (sound.current ??= new AudioContext());
      if (audio.state === 'suspended') void audio.resume().catch(() => setUnavailable(true));
      const t = audio.currentTime;
      const hz = 261.626 * Math.pow(2, intervals[index]! / 12);
      // A short attack with two quiet overtones and a natural decay.
      [1, 2, 3].forEach((harmonic, k) => {
        const osc = audio.createOscillator();
        const envelope = audio.createGain();
        osc.frequency.value = hz * harmonic;
        envelope.gain.setValueAtTime(0, t);
        envelope.gain.linearRampToValueAtTime(0.105 / (harmonic * harmonic), t + 0.009);
        envelope.gain.exponentialRampToValueAtTime(0.0001, t + 1.35 - k * 0.36);
        osc.connect(envelope).connect(audio.destination);
        osc.start(t);
        osc.stop(t + 1.45);
      });
    } catch {
      setUnavailable(true);
    }
  }
  return (
    <div className="encore">
      <div className="encore-heading">
        <span>
          <AudioLines size={23} /> Encore
        </span>
        <p>{unavailable ? 'Trình duyệt không hỗ trợ âm thanh' : 'Chạm vào chữ để chơi nhạc'}</p>
        <button
          type="button"
          disabled={unavailable}
          onClick={() => {
            if (!muted) {
              void sound.current?.close();
              sound.current = null;
            }
            setMuted(!muted);
          }}
          aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          {muted || unavailable ? <VolumeX size={19} /> : <Volume2 size={19} />}
        </button>
      </div>
      <div
        className="encore-keys"
        role="group"
        aria-label="Đàn TickFlow"
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !/^[1-8]$/.test(e.key)) return;
          e.preventDefault();
          const key = e.currentTarget.querySelectorAll('button')[Number(e.key) - 1];
          key?.focus({ preventScroll: true });
          key?.click();
        }}
      >
        {Array.from('TickFlow').map((letter, i) => (
          <button
            key={letter}
            className="encore-key"
            type="button"
            aria-label={letter + ' · Nốt ' + notes[i]}
            aria-keyshortcuts={String(i + 1)}
            onClick={(e) => play(i, e.currentTarget)}
          >
            <span>0{i + 1}</span>
            <b>{letter}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
