// Skyhook · the sparring deck. Original score and foley, synthesized locally.
// AudioContext construction is confined to unlock(), called by a user gesture.
const TAU = 2 * Math.PI;
const RATE = 32000;
const clamp = (v, fallback = 1) => Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
const hz = key => 440 * 2 ** ((key - 69) / 12);
const pitch = cents => 2 ** (cents / 1200);

function randomStream(seed) {
  let n = seed | 0;
  return () => {
    n ^= n << 13; n ^= n >>> 17; n ^= n << 5;
    return (n >>> 0) / 4294967296;
  };
}

// Render short resonators once. Each overtone is a damped second-order mode.
// Wood, foam, string and metal use different overtone spacings and decay times.
function instrumentBank(ctx) {
  const cache = new Map();
  function bake(key, duration, render) {
    if (cache.has(key)) return cache.get(key);
    const buffer = ctx.createBuffer(1, Math.ceil(duration * RATE), RATE);
    const out = buffer.getChannelData(0);
    let seed = 0x518a33;
    for (const c of key) seed = Math.imul(seed ^ c.charCodeAt(0),16777619);
    const rand = randomStream(seed);
    function mode(f, level, decay, delay = 0, attack = .001) {
      const start = Math.round(delay * RATE);
      const stop = Math.min(out.length, start + Math.ceil(6.7 * decay * RATE));
      const w = TAU * f / RATE;
      const damp = Math.exp(-1 / (decay * RATE));
      const a = 2 * damp * Math.cos(w), b = -damp * damp;
      const rise = 1 / (RATE * attack);
      let prev = -Math.sin(w) * level / damp, now = 0;
      for (let i = start; i < stop; ++i) {
        out[i] += now * Math.min(1, (i - start) * rise);
        const next = a * now + b * prev;
        prev = now; now = next;
      }
    }
    function thump(high, low, slide, level, decay, delay = 0) {
      const start = Math.round(delay * RATE);
      const stop = Math.min(out.length, start + Math.ceil(6.7 * decay * RATE));
      let phase = 0, drift = TAU * (high - low) / RATE;
      const fall = Math.exp(-1 / (RATE * slide)), damp = Math.exp(-1 / (RATE * decay));
      for (let i = start; i < stop; ++i) {
        out[i] += Math.sin(phase) * level * Math.min(1, (i - start) / 36);
        phase += TAU * low / RATE + drift;
        drift *= fall; level *= damp;
      }
    }
    // A band of friction noise with controllable attack and surface grain.
    function rub(lo, hi, level, decay, delay = 0, attack = .0015, grain = 0) {
      const start = Math.round(delay * RATE);
      const stop = Math.min(out.length, start + Math.ceil(6.7 * decay * RATE));
      const hp = 1 - Math.exp(-TAU * lo / RATE), lp = 1 - Math.exp(-TAU * hi / RATE);
      const damp = Math.exp(-1 / (RATE * decay));
      const rise = 1 / (RATE * attack);
      level *= Math.sqrt(3 * (2 - lp) / lp);
      let low = 0, high = 0, texture = 1;
      for (let i = start; i < stop; ++i) {
        high += lp * (2 * rand() - 1 - high);
        low += hp * (high - low);
        if (grain && !(i & 63)) texture = 1 + grain * (2 * rand() - 1);
        out[i] += (high - low) * level * Math.min(1, (i - start) * rise) * texture;
        level *= damp;
      }
    }
    render(mode, thump, rub);
    const edge = Math.round(.012 * RATE);
    for (let i = 0; i < edge; ++i) out[out.length - i - 1] *= i / edge;
    cache.set(key, buffer);
    return buffer;
  }

  function sample(which) {
    switch (which) {
      case 'heel': return bake(which, .46, (m,t,r) => {
        t(194, 73, .013, .46, .044);
        m(119,.21,.08,.004); m(186,.16,.064,.002); m(343,.12,.04,.001);
        m(487,.075,.031); m(673,.054,.024); m(1099,.05,.014);
        r(130,825,.21,.019,.001,.001,.35);
        r(890,4900,.089,.02,.002,.001,.48);
        r(1770,7660,.056,.025,.005,.004,.86);
      });
      case 'sole': return bake(which, .27, (m,t,r) => {
        t(276,115,.012,.18,.031);
        r(240,1800,.145,.025,.002,.003,.65);
        r(1120,6370,.089,.04,.001,.008,.56);
        r(590,2330,.039,.014,.036,.003,.96);
        m(267,.14,.047); m(604,.08,.035,.001); m(857,.038,.016);
      });
      case 'skid': return bake(which, .32, (m,t,r) => {
        r(115,730,.15,.062,.001,.013,.77);
        r(655,4040,.11,.047,0,.026,.93);
        r(1310,6900,.046,.033,.066,.012,.72);
        m(748,.036,.02,.051,.008); m(839,.032,.022,.067,.009);
      });
      case 'buckle': return bake(which, .38, (m,t,r) => {
        r(1700,7690,.084,.009);
        m(1492,.19,.047); m(2216,.131,.033); m(3574,.077,.026,.002);
        m(2028,.118,.046,.019); m(4468,.064,.024,.019);
      });
      case 'pad': return bake(which, .43, (m,t,r) => {
        // The contact slap precedes the compression of the lower, denser pad.
        t(246,58,.011,.58,.063,.002);
        t(473,145,.005,.23,.029,.001);
        r(90,575,.23,.029,0,.001,.33);
        r(320,1850,.193,.024,.002,.001,.29);
        r(1530,7420,.139,.011,0,.0007,.37);
        r(880,3210,.066,.02,.012,.001,.42);
        r(65,355,.131,.051,.011,.008,.27);
        r(355,2250,.076,.032,.029,.004,.66);
        m(169,.17,.051,.004); m(334,.09,.023,.002);
      });
      case 'post': return bake(which, .68, (m,t,r) => {
        m(102,.295,.13,.001,.004); m(153,.235,.084); m(262,.21,.054,.001);
        m(482,.137,.047); m(715,.099,.043); m(1098,.071,.026); m(1510,.045,.019);
        r(245,2430,.168,.019,0,.001,.31);
        t(130,61,.021,.15,.072,.007);
        // The Bellkeeper's torso spring reaches its first maximum at ~72 ms.
        r(350,2300,.077,.014,.065,.001,.42);
        m(291,.113,.038,.065); m(532,.051,.037,.067); m(1123,.027,.024,.069);
        m(618,.042,.064,.049,.006); m(652,.041,.066,.055,.005);
      });
      case 'plate': return bake(which, 1.35, (m,t,r) => {
        r(1130,8280,.135,.022); r(340,3300,.061,.025,.012);
        m(541,.124,.191); m(910,.171,.214); m(914,.099,.161,.001);
        m(1194,.104,.144,.002); m(1329,.151,.126); m(1767,.081,.108);
        m(1831,.135,.091); m(2478,.129,.082,.001); m(2983,.061,.072);
        m(3364,.093,.065); m(4332,.064,.048); m(5471,.039,.022);
        r(2420,7820,.056,.033,.006,.003,.38);
      });
      case 'snap': return bake(which, .21, (m,t,r) => {
        r(195,1190,.21,.025,.001,.006,.37);
        r(732,4340,.11,.017,.01,.002,.68); r(2510,8610,.057,.012,.013);
        t(317,121,.013,.17,.029);
      });
      case 'drum': return bake(which, .55, (m,t,r) => {
        t(149,72,.019,.51,.081);
        m(111,.23,.083); m(191,.15,.057); m(369,.063,.049);
        r(188,2200,.064,.019,.001,.001,.31);
      });
      case 'latch': return bake(which, .23, (m,t,r) => {
        r(865,4650,.109,.009); m(688,.183,.021); m(1311,.106,.017);
        m(2086,.076,.016); m(307,.114,.05,.002);
      });
      case 'harbor': return bake(which, 3.24, (m,t,r) => {
        // A horn carried across the water. Slow attack and a shifting pair of reeds.
        m(110,.23,.64,0,.45); m(110.61,.174,.59,0,.38);
        m(219.94,.361,.47,.012,.294); m(221.39,.104,.54,.053,.401);
        m(330.47,.229,.57,.033,.413); m(439.21,.097,.397,.044,.257);
        m(551,.106,.41,.007,.37); m(775,.077,.37,.009,.28);
        r(76,479,.054,.67,.04,.28);
      });
    }
  }
  function note(key, bell = false) {
    return bake((bell ? 'glass' : 'lute') + key, bell ? 2.4 : 1.82, (m,t,r) => {
      const f = hz(key);
      if (bell) {
        m(f,.46,.41,0,.005); m(f * 1.004,.16,.35,.002,.006);
        m(f * 2.011,.211,.26,.001,.004); m(f * 3.016,.087,.19,.002,.003);
        m(f * 4.144,.074,.17); m(f * 5.446,.041,.081);
      } else {
        m(f,.412,.326,0,.003); m(f * 1.004,.101,.236,.0007,.003);
        m(f * 1.998,.241,.186,0,.002); m(f * 3.008,.173,.151,.0005);
        m(f * 4.024,.089,.107,.0006); m(f * 5.051,.082,.078);
        m(f * 6.077,.052,.053,.001); m(f * 7.062,.034,.041);
        m(272,.085,.056); m(491,.055,.035,.002);
        r(534,4260,.052,.018,0,.001,.4);
        r(2100,7350,.024,.014,.001,.002,.5);
      }
      r(200,1230,.037,.027);
    });
  }
  return { sample, note, bake };
}

// Shared air and a short set of reflections off planks, rails and nearby roofs.
function space(ctx) {
  const rand = randomStream(0x72fc418);
  const noise = ctx.createBuffer(1, 6 * RATE, RATE);
  const dust = noise.getChannelData(0);
  for (let i = 0; i < dust.length; ++i) dust[i] = 2 * rand() - 1;
  const rate = ctx.sampleRate;
  const impulse = ctx.createBuffer(2, Math.ceil(rate * .41), rate);
  for (let ch = 0; ch < 2; ++ch) {
    const x = impulse.getChannelData(ch);
    let prev = 0;
    for (let i = Math.ceil(rate * .018); i < x.length; ++i) {
      prev += .42 * (2 * rand() - 1 - prev);
      x[i] = prev * .037 * Math.exp(-i / (rate * .105)) * Math.sqrt(48000 / rate);
    }
    const times = ch ? [.013, .017, .032, .051, .089, .106] : [.009, .021, .026, .054, .082, .121];
    times.forEach((t, i) => { x[Math.floor(t * rate)] = [.57,-.38,.34,.23,-.16,.109][i]; });
  }
  const echo = ctx.createConvolver();
  echo.normalize = false; echo.buffer = impulse;
  const dc = ctx.createBiquadFilter();
  dc.type = 'highpass'; dc.frequency.value = 30; dc.Q.value = -3;
  const trim = ctx.createGain();
  trim.gain.value = .25;
  const ceiling = ctx.createWaveShaper();
  // Give the transfer function four times the nominal range before its endpoint.
  ceiling.curve = Float32Array.from({length: 4097}, (_, i) => .959 * Math.tanh(4.44 * (i / 2048 - 1)));
  const master = ctx.createGain();
  master.gain.value = 0;
  echo.connect(dc); dc.connect(trim); trim.connect(ceiling); ceiling.connect(master); master.connect(ctx.destination);
  function bus(output, send = 0) {
    const dry = ctx.createGain();
    dry.connect(output);
    if (send) {
      const wet = ctx.createGain();
      wet.gain.value = send;
      dry.connect(wet); wet.connect(echo);
    }
    return dry;
  }
  const bed = bus(dc);
  return {noise, master: master.gain, effects: bus(dc,.145), music: bus(bed,.34), air: bed};
}

function panNode(ctx, pan) {
  if (!ctx.createStereoPanner) return ctx.createGain();
  const node = ctx.createStereoPanner();
  node.pan.value = pan;
  return node;
}

function port(ctx, mix) {
  // Independent, slowly moving layers. Free-running LFOs keep this off the frame loop.
  function layer(pan, speed, freq, q, level, pulse, width, offset) {
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter();
    const gain = ctx.createGain(), lfo = ctx.createOscillator(), swell = ctx.createGain();
    const pos = panNode(ctx, pan);
    const fade = ctx.createGain();
    src.buffer = mix.noise; src.loop = true; src.playbackRate.value = speed;
    band.type = 'bandpass'; band.frequency.value = freq; band.Q.value = q;
    gain.gain.value = level;
    lfo.frequency.value = pulse; swell.gain.value = width * level;
    const now = ctx.currentTime;
    fade.gain.setValueAtTime(0,now);
    fade.gain.linearRampToValueAtTime(1,now + 1.25);
    lfo.connect(swell); swell.connect(gain.gain);
    src.connect(band); band.connect(gain); gain.connect(pos); pos.connect(fade); fade.connect(mix.air);
    src.start(now, offset); lfo.start(now);
  }
  layer(-.67,.76,178,.68,.081,.092,.44,0);
  layer( .64,.89,285,.92,.052,.127,.53,1.32);
  layer(-.27,.95,1480,.93,.009,.161,.67,3.43);
  layer( .59,.71,2350,1.1,.004,.073,.51,5.15);
}

const song = [
  [38, null,57,62,null,64, null,54,null,57,null,null],
  [43, null,null,59,null,62, null,null,57,null,null,null],
  [47, null,54,null,59,null, 64,null,66,null,64,null],
  [45, null,null,57,null,52, null,null,null,null,null,null],
  [38, null,57,62,null,64, null,66,null,69,null,null],
  [43, null,null,59,null,62, null,null,57,null,54,null],
  [40, null,59,null,62,null, 59,null,null,54,null,null],
  [45, null,null,52,null,57, null,null,61,null,null,null],
  [47, null,54,null,59,62, null,null,66,null,null,null],
  [43, null,null,59,null,null, null,57,null,54,null,null],
  [38, null,52,54,null,57, null,64,null,62,null,null],
  [45, null,null,57,null,null, null,null,null,null,null,null],
  [43, null,50,null,55,null, 59,null,62,null,66,null],
  [40, null,null,59,null,62, null,null,null,64,null,null],
  [45, null,52,null,57,null, 61,null,64,null,62,null],
  [38, null,null,57,null,54, null,null,null,null,null,null],
];

function strike(kind) {
  const text = String(kind).toLowerCase();
  if (/spin|round|whirl|sweep/.test(text)) return 4;
  if (/kick|heel|side|leg/.test(text)) return 3;
  if (/heavy|upper|finish|hook|power|jab3|punch3/.test(text)) return 2;
  return /cross|straight|right|jab2|punch2/.test(text) ? 1 : 0;
}

export function makeSound() {
  let ctx, mix, bank, disposed = false, ready = false, enabled = true, level = .80;
  let stepSide = -1, beat = 0, nextBeat = 0, energy = 0, motion = 0;
  let slowing = false, lastClock = -1, gameSeconds = 0;
  const last = Object.create(null);
  const rand = randomStream(0x556c112);
  const between = (a,b) => a + (b - a) * rand();
  function fade(param, to, time, sec) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time);
    else {
      const value = param.value;
      param.cancelScheduledValues(time);
      param.setValueAtTime(value, time);
    }
    param.setTargetAtTime(to, time, sec / 6);
    param.setValueAtTime(to, time + sec);
  }
  function sync() {
    if (mix) fade(mix.master, enabled ? level : 0, ctx.currentTime, .025);
  }
  async function unlock() {
    if (disposed) return false;
    if (ready && ctx?.state === 'running') return true;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    const user = globalThis.navigator?.userActivation;
    if (!Audio || (!ctx && user && !user.isActive && !user.hasBeenActive)) return false;
    try {
      if (!ctx) ctx = new Audio({ latencyHint:'interactive' });
      const resume = ctx.state === 'running' ? null : ctx.resume();
      if (!mix) {
        bank = instrumentBank(ctx);
        mix = space(ctx);
        port(ctx,mix);
        nextBeat = ctx.currentTime + .66;
        sync();
      }
      if (resume) await resume;
      ready = !disposed && ctx?.state === 'running';
      return !!ready;
    } catch {
      ready = false;
      return false;
    }
  }
  function toggle(on = !enabled) {
    if (enabled === !!on) return enabled;
    enabled = !!on;
    sync();
    return enabled;
  }
  function volume(v) {
    if (level === clamp(v, level)) return level;
    level = clamp(v, level);
    sync();
    return level;
  }
  function canPlay() {
    return !disposed && enabled && level > 0 && !!mix &&
      (ctx.state === 'running' || (!ready && ctx.state === 'suspended'));
  }
  function permit(group, gap) {
    if (!canPlay()) return false;
    const now = ctx.currentTime;
    if (now - (last[group] ?? -1) < gap) return false;
    last[group] = now;
    return true;
  }
  function play(buffer, at, gain, rate = 1, pan = 0, bus = mix.effects) {
    const src = ctx.createBufferSource(), amp = ctx.createGain(), pos = panNode(ctx,pan);
    src.buffer = buffer; src.playbackRate.value = rate; amp.gain.value = gain;
    src.connect(amp); amp.connect(pos); pos.connect(bus);
    src.start(at);
  }
  function foley(name, at, gain, rate = 1, pan = 0) {
    play(bank.sample(name), at, gain, rate, pan);
  }
  function pluck(key, at, gain, pan = 0, bell = false, bus = mix.music) {
    play(bank.note(key,bell), at, gain, pitch(between(-4,4)), pan, bus);
  }
  // Air displaced by a passing limb. Pressure and fabric use different spectral paths.
  function air(at, dur, gain, low, high, q, left, right, crest = .59) {
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter();
    const amp = ctx.createGain(), pos = panNode(ctx,left);
    const peak = at + dur * crest, end = at + dur;
    src.buffer = mix.noise;
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(low, at);
    bp.frequency.exponentialRampToValueAtTime(high, peak);
    bp.frequency.exponentialRampToValueAtTime(low * .77, end);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(gain * .31, at + dur * crest * .55);
    amp.gain.linearRampToValueAtTime(gain, peak);
    amp.gain.exponentialRampToValueAtTime(.0001, end);
    if (pos.pan) {
      pos.pan.setValueAtTime(left,at);
      pos.pan.linearRampToValueAtTime(right,at + dur * .87);
    }
    src.connect(bp); bp.connect(amp); amp.connect(pos); pos.connect(mix.effects);
    src.start(at,between(0,4)); src.stop(end);
  }

  // The performance controller advances its own timecode even when muted.
  // Its optional instrument shares this bank, room, music drive and output.
  function articulate(render, note, pan, orientation) {
    if (!canPlay()) return;
    const kit = {at:ctx.currentTime, between, bake:bank.bake, play, air, foley};
    energy = Math.max(energy, clamp(render(kit,note,pan,orientation),0));
  }
  function step(speed, foot) {
    if (!permit('step', .072)) return;
    const s = clamp(speed,.52);
    const tag = String(foot).toLowerCase();
    stepSide = /^(-1|0|l|left|false)$/.test(tag) ? -1 :
      /^(1|r|right|true)$/.test(tag) ? 1 : -stepSide;
    const at = ctx.currentTime, pan = stepSide * between(.12,.23);
    const rate = between(.952,1.066) + .026 * stepSide - .05 * s;
    const weight = (.127 + .19 * s) * between(.90,1.04);
    foley('heel', at, weight, rate, pan);
    foley('sole', at + between(.044,.071) - .018 * s, weight * between(.66,.95), rate * 1.07, pan);
    if (rand() < .31 + .25 * s) foley('buckle',at + .071,weight * .31,between(.91,1.1),pan);
    if (rand() < .22) foley('skid', at + .033,weight * .41,between(1.13,1.38),pan);
  }
  function swing(kind, strength) {
    if (!permit('swing', .045)) return;
    const at = ctx.currentTime, i = strike(kind);
    const force = .54 + .46 * clamp(strength), dir = i === 1 || i === 4 ? -1 : 1;
    // Match the limb sweeps and contact windows in the sparring controller.
    const length = [.127,.163,.224,.267,.362][i] * between(.965,1.05);
    const crest = [.39,.435,.48,.46,.348][i];
    const weight = [.47,.58,.67,.76,.81][i] * force;
    const spread = [.26,.33,.43,.49,.65][i] * dir;
    const tip = between(.92,1.065);
    energy = Math.max(energy,.48 + .09 * i);
    if (i === 4) {
      air(at, .18, weight * .53, 122, 588, .79, -.41, .52, .39);
      foley('skid',at,.19 * force, .92,-.19);
    }
    const turn = i === 4 ? .041 : 0;
    const start = at + turn;
    const d = length - turn;
    air(start,d,weight * 1.47,113,[597,504,452,395,372][i] * tip,.62,-spread,spread,crest);
    air(start + d * .069,d * .88,weight * .58,[547,478,425,340,296][i],
      [2260,1870,1590,1330,1520][i] * tip,.84,-spread,spread,crest);
    foley('snap',start + .83 * crest * d,weight * .51, [1.37,1.16,1.02,.86,.78][i] * tip,spread * .47);
    if (i >= 2) air(start + d * .21,d * .96,weight * .54,145,633,.83,-spread * .2, spread,crest * .72);
    if (i >= 3) air(start + d * .32,d * 1.2,weight * .163,347,1407,.74,spread, -.24 * spread,crest * .74);
  }
  function hit(kind, power, zone) {
    if (!permit('hit', .046)) return;
    const at = ctx.currentTime, i = strike(kind);
    const p = clamp(power,.84), weight = (.49 + .51 * p) * [.78,.86,.96,1,1.08][i];
    const z = String(zone).toLowerCase();
    const plate = /brass|metal|bell|gold|guard|rim/.test(z);
    const high = plate || /head|top|high|face/.test(z);
    const low = /low|leg|bottom/.test(z);
    const pan = between(.055,.16), rate = between(.97,1.05) * [1.13,1.025,.949,.916,.848][i];
    const duck = mix.air.gain;
    fade(duck, .74 - .32 * p, at, .009);
    duck.linearRampToValueAtTime(1,at + .235 + .061 * p);
    energy = Math.max(.67 + p * .33, energy);
    foley('pad', at, weight * 1.24, rate * (high ? 1.06 : low ? .928 : 1),pan);
    foley('post', at + between(.005,.011), weight * .851, between(.936,1.046),pan * .4);
    foley('plate', at + .013, weight * (plate ? .52 : high ? .357 : low ? .094 : .134),between(.937,1.056),pan);
    if (i >= 2) {
      foley('drum',at + .003,weight * .54, between(.79,.93),-.044);
      air(at + .012,.197,weight * .36,103,382,.716,.04,-.25,.227);
    }
    if (high || i === 4) foley('buckle',at + (high ? .045 : .072),weight * .31,between(.76,.98),-.12);
  }
  function dash() {
    if (!permit('dash',.095)) return;
    const at = ctx.currentTime, dir = stepSide;
    energy = Math.max(.67,energy);
    foley('skid', at, .39,between(.92,1.08),-.23 * dir);
    air(at,.229,.77,136,675,.69,-.52 * dir,.55 * dir,.452);
    air(at + .017,.171,.29,482,2590,.73,-.38 * dir,.61 * dir,.54);
    foley('sole', at + .178,.22,.917,.27 * dir);
    foley('buckle',at + .171,.124,1.18,.19 * dir);
  }
  function cue(name) {
    if (!permit('cue', .06)) return;
    const at = ctx.currentTime;
    const text = String(name).toLowerCase();
    const accent = (key, t, gain, pan = 0, ring = false) =>
      pluck(key,at + t,gain,pan,ring,mix.effects);
    if (/win|success|perfect|complete|finish|victory/.test(text)) {
      if (!permit('fanfare', .56)) return;
      foley('drum',at,.48,.99);
      accent(50,0,.357,-.22); accent(57,.073,.35,.11); accent(64,.157,.31,-.15);
      accent(66,.282,.213,.27,true); accent(69,.402,.29,-.16);
      accent(62,.408,.264,.14,true); accent(38,.408,.364);
    } else if (/combo|streak/.test(text)) {
      accent(57,0,.217,-.14); accent(66,.096,.153,.12,true);
    } else if (/start|ready|enter|begin|resume/.test(text)) {
      foley('latch',at,.29,1.16);
      accent(50,0,.29,-.1); accent(57,.117,.234,.17);
      accent(64,.254,.133,-.07,true);
    } else if (/reset|restart|pause/.test(text)) {
      accent(57,0,.251,.07); accent(50,.117,.23,-.13);
      foley('latch',at + .126,.184,.823);
    } else {
      foley('latch',at,.26,between(1.08,1.16));
      foley('buckle',at + .018,.091,1.19);
    }
  }
  function update(dt, speed) {
    if (!canPlay()) return;
    const delta = Math.min(.25,clamp(dt,.016)), now = ctx.currentTime;
    // The host advances a scaled simulation clock, with a quarter-speed mode.
    // Measure over several audio blocks so low frame rates preserve cue timing.
    const wall = now - lastClock;
    if (lastClock < 0 || wall > .24 || wall < 0) {
      lastClock = now; gameSeconds = 0;
    } else {
      gameSeconds += delta;
      if (wall >= .072) {
        if (gameSeconds < .43 * wall) slowing = true;
        else if (gameSeconds > .73 * wall) slowing = false;
        gameSeconds = 0; lastClock = now;
      }
    }
    energy *= Math.exp(-delta * .74);
    motion += (clamp(speed,0) - motion) * (1 - Math.exp(-delta * 4.1));
    const drive = Math.max(motion,energy);
    if (nextBeat < now) nextBeat = now + .012;
    while (nextBeat < now + .129) {
      const slot = beat % 12, bar = Math.floor(beat / 12);
      const key = song[bar][slot];
      const at = nextBeat + (slot ? between(.001,.012) : 0);
      const level = .071 + .038 * drive;
      if (key != null) {
        pluck(key,at,level * (slot ? between(.68,.91) : 1.5), slot ? between(-.43,.43) : .04);
      }
      if (slot === 0 || slot === 7 || (slot === 5 && drive > .35)) {
        play(bank.sample('drum'),at + .009,(.053 + drive * .112) * (slot === 0 ? 1 : .67),
          slot === 5 ? 1.43 : .989, -.12, mix.music);
      }
      if (slot % 3 === 0 && drive > .18 && slot) {
        play(bank.sample('skid'),at,.063 * drive,1.64,.34,mix.music);
      }
      // A distant, answering bell above the last phrase.
      if (bar === 7 && slot === 7) pluck(69,at,.037,-.62,true);
      if (bar === 3 && slot === 3) play(bank.sample('harbor'),at,.084,1,.54,mix.music);
      if (bar === 11 && slot === 1) play(bank.sample('harbor'),at,.074,.667,-.44,mix.music);
      beat = (beat + 1) % (song.length * 12);
      nextBeat += 60 / 94 / 3;
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true; ready = false;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
    ctx = mix = bank = null;
  }
  return {unlock,toggle,volume,step,swing,hit,dash,cue,update,dispose,articulate,
    get slowed() { return slowing; }};
}

