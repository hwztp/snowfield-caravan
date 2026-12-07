// 앰비언트/효과음/레코드 음악. 외부 음원 없이 WebAudio로 실시간 합성(저작권 문제 없음).
// shortcut: 계획서의 "CC0 음원 파일" 대신 합성음 사용, CC0 파일을 받으면 burst/bed 대신 AudioBuffer 재생으로 교체.

export const RECORDS = [
  { name: '첫눈 오는 밤', bpm: 64, beats: 4, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]], mel: [2, 3, 1, -1, 2, 4, 3, 1] },
  { name: '난롯가 왈츠', bpm: 92, beats: 3, chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], mel: [0, 1, 2, 2, 1, -1] },
  { name: '오로라 아래서', bpm: 56, beats: 4, chords: [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61]], mel: [3, -1, 2, 1, 4, -1, 2, 0] },
];

export function createAudio() {
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const g = () => ac.createGain();
  const master = g(), duck = g(), amb = g(), sfxG = g(), music = g(), rec = g();
  amb.connect(duck); rec.connect(music); music.connect(duck); duck.connect(master); sfxG.connect(master); master.connect(ac.destination);
  rec.gain.value = 0;

  const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), ch = nb.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  const filt = (type, f, q = 1) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const bed = (type, f, dest, q) => {
    const s = ac.createBufferSource(); s.buffer = nb; s.loop = true;
    const fl = filt(type, f, q), gg = g(); gg.gain.value = 0; s.connect(fl).connect(gg).connect(dest); s.start(); return { f: fl, g: gg };
  };
  const wind = bed('bandpass', 450, amb, 0.6), water = bed('lowpass', 420, amb), fire = bed('lowpass', 160, amb),
    run = bed('highpass', 1200, sfxG, 0.5), boil = bed('lowpass', 280, sfxG), sizzle = bed('bandpass', 4200, sfxG, 0.6);
  const set = (p, v) => p.setTargetAtTime(v, ac.currentTime, 0.25);
  const prox = (d, r) => d == null ? 0 : Math.max(0, 1 - d / r);

  function burst(dur, type, f, gain, dest = sfxG, q = 1) {
    const t = ac.currentTime, s = ac.createBufferSource(), gg = g(); s.buffer = nb;
    gg.gain.setValueAtTime(gain, t); gg.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(filt(type, f, q)).connect(gg).connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function tone(freq, t, dur, type, gain, dest, att = 0.02) {
    const o = ac.createOscillator(), gg = g(); o.type = type; o.frequency.value = freq;
    gg.gain.setValueAtTime(0.0001, t); gg.gain.linearRampToValueAtTime(gain, t + att); gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gg).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  // 레코드: 코드 패드 + 베이스 + 멜로디 + 바늘 잡음
  let timer = null, nextT = 0, beat = 0, cur = null;
  const mtof = m => 440 * 2 ** ((m - 69) / 12);
  function schedule() {
    const spb = 60 / cur.bpm;
    while (nextT < ac.currentTime + 0.25) {
      const chord = cur.chords[Math.floor(beat / cur.beats) % cur.chords.length];
      if (beat % cur.beats === 0) {
        chord.forEach(n => tone(mtof(n), nextT, spb * cur.beats * 1.1, 'triangle', 0.035, rec, 0.4));
        tone(mtof(chord[0] - 12), nextT, spb * cur.beats, 'sine', 0.12, rec, 0.05);
      }
      const idx = cur.mel[beat % cur.mel.length];
      if (idx >= 0) tone(mtof(chord[idx % chord.length] + 12 * (1 + Math.floor(idx / chord.length))), nextT, spb * 0.95, 'sine', 0.06, rec, 0.03);
      if (Math.random() < 0.5) burst(0.01, 'highpass', 3000, 0.04, rec);
      nextT += spb; beat++;
    }
  }

  const SFX = {
    door: () => burst(0.3, 'lowpass', 220, 0.6),
    curtain: () => burst(0.4, 'bandpass', 2600, 0.15, sfxG, 0.7),
    click: () => tone(1500, ac.currentTime, 0.05, 'square', 0.03, sfxG, 0.002),
    sip: () => burst(0.25, 'lowpass', 600, 0.2),
    pour: () => burst(0.8, 'bandpass', 1500, 0.15, sfxG, 0.5),
    log: () => burst(0.25, 'lowpass', 350, 0.5),
    pick: () => burst(0.08, 'bandpass', 900, 0.15),
    shutter: () => { // 찰칵 + 사진 배출 모터
      burst(0.05, 'highpass', 2500, 0.4); setTimeout(() => burst(0.04, 'bandpass', 1800, 0.3), 70);
      const t = ac.currentTime + 0.25; tone(180, t, 0.9, 'sawtooth', 0.02, sfxG, 0.05); tone(270, t, 0.9, 'square', 0.008, sfxG, 0.05);
    },
    bite: () => { burst(0.12, 'lowpass', 900, 0.35); setTimeout(() => burst(0.1, 'lowpass', 700, 0.25), 220); },
    whistle: () => {
      const t = ac.currentTime, o = ac.createOscillator(), gg = g();
      o.frequency.setValueAtTime(1700, t); o.frequency.linearRampToValueAtTime(2000, t + 0.4);
      gg.gain.setValueAtTime(0.0001, t); gg.gain.linearRampToValueAtTime(0.05, t + 0.3); gg.gain.linearRampToValueAtTime(0.0001, t + 1.8);
      o.connect(gg).connect(sfxG); o.start(t); o.stop(t + 1.9);
    },
  };

  return {
    start: () => ac.resume(),
    setVolumes: v => { master.gain.value = v.master; amb.gain.value = v.amb; music.gain.value = v.music; },
    duck: on => set(duck.gain, on ? 0.45 : 1), // 유튜브 재생 중엔 환경음/레코드를 낮춤
    sfx: k => SFX[k]?.(),
    step: kind => kind === 'snow' ? burst(0.18, 'bandpass', 1200 + Math.random() * 800, 0.25, sfxG, 0.9) : burst(0.1, 'lowpass', 240, 0.4),
    playRecord(i) { this.stopRecord(); cur = RECORDS[i]; beat = 0; nextT = ac.currentTime + 0.3; timer = setInterval(schedule, 50); },
    stopRecord() { clearInterval(timer); timer = null; },
    // s: { snow, inside, lakeD, fires:[{d,level}], shower, sink, kettle, record, sizzle } (거리 m, 꺼짐 = null)
    update(dt, t, s) {
      set(wind.g.gain, (0.04 + 0.22 * s.snow) * (s.inside ? 0.3 : 1));
      wind.f.frequency.value = (s.inside ? 300 : 450) + 180 * Math.sin(t * 0.13) + 120 * Math.sin(t * 0.41);
      set(water.g.gain, prox(s.lakeD, 90) * 0.3 * (s.inside ? 0.3 : 1));
      let f = 0; for (const x of s.fires) f += prox(x.d, 9) * x.level;
      set(fire.g.gain, Math.min(0.35, f * 0.3));
      if (Math.random() < f * 9 * dt) burst(0.01 + Math.random() * 0.03, 'highpass', 1800 + Math.random() * 3000, Math.min(0.5, 0.15 + f * 0.3), amb);
      set(run.g.gain, Math.max(prox(s.shower, 7), prox(s.sink, 5) * 0.6) * 0.25);
      set(boil.g.gain, prox(s.kettle, 6) * 0.3);
      const sz = prox(s.sizzle, 6); set(sizzle.g.gain, sz * 0.12);
      if (Math.random() < sz * 25 * dt) burst(0.004 + Math.random() * 0.01, 'highpass', 3000 + Math.random() * 3000, 0.12 * sz, sfxG); // 기름 튀는 소리
      set(rec.gain, s.record == null || !timer ? 0 : Math.max(0.12, prox(s.record, 14)));
    },
  };
}
