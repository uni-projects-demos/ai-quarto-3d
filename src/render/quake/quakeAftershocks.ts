export interface AftershockPeriod {
  readonly days: number;
  readonly m4: number;
  readonly m5Plus: number;
}

export const AFTERSHOCK_PERIODS: readonly AftershockPeriod[] = [
  { days: 1, m4: 114, m5Plus: 18 },
  { days: 1, m4: 19, m5Plus: 1 },
  { days: 7, m4: 37, m5Plus: 4 },
  { days: 7, m4: 20, m5Plus: 0 },
  { days: 7, m4: 9, m5Plus: 0 },
  { days: 7, m4: 3, m5Plus: 0 },
  { days: 28, m4: 15, m5Plus: 3 },
  { days: 28, m4: 11, m5Plus: 0 },
  { days: 28, m4: 3, m5Plus: 0 },
  { days: 28, m4: 7, m5Plus: 1 },
  { days: 28, m4: 5, m5Plus: 0 },
] as const;

export const GAMEPLAY_SECS_PER_DAY: number = 8 * 60;
export const VISIBLE_EVENT_FRACTION: number = 0.12;
export const INFERRED_M3_PER_M4: number = 9;

export interface QuakeRotation {
  readonly pitch: number;
  readonly roll: number;
  readonly yaw: number;
}

interface TaniwhaEvent {
  readonly triggeredAt: number;
  readonly waveStart: number;
  readonly freq: number;
  readonly phase: number;
}

interface TremorAmps {
  readonly amp: number;
  readonly pieceAmp: number;
}

interface ActiveTremor extends TremorAmps {
  readonly start: number;
  readonly dur: number;
  readonly freq: number;
  readonly phase: number;
}

const MAX_STEP_SECS: number = 0.1;
const MIN_HAZARD: number = 1e-12;

const TANIWHA_AMPS: TremorAmps = tremorAmps(1);
const TANIWHA_MOAN_SECS: number = 2.4;
const TANIWHA_HOLD_SECS: number = 2.8;
const TANIWHA_RELEASE_SECS: number = 4.0;
export const TANIWHA_EVENT_DUR_SECS: number =
  TANIWHA_MOAN_SECS + TANIWHA_HOLD_SECS + TANIWHA_RELEASE_SECS;

function smoothstep(t: number): number {
  const clamped: number = constrain(t, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function constrain(val: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, val));
}

function sampleMagnitude(lower: number, random: () => number): number {
  return lower - Math.log10(1 - 0.9 * constrain(random(), 0, 1 - Number.EPSILON));
}

function tremorAmps(felt: number): TremorAmps {
  return {
    amp: 0.002 + 0.038 * felt ** 1.35,
    pieceAmp: 0.15 * Math.max(0, felt - 0.39) ** 1.25,
  };
}

export class CanterburyAftershocks {
  private time: number = 0;
  private virtualTime: number = 0;
  private remainingHazard: number;
  private readonly active: ActiveTremor[] = [];
  private taniwha: TaniwhaEvent | null = null;

  constructor(
    private readonly random: () => number = Math.random,
    private readonly onTremor?: (magnitude: number) => void,
  ) {
    this.remainingHazard = this.nxtHazard();
  }

  reset(): void {
    this.time = 0;
    this.virtualTime = 0;
    this.active.length = 0;
    this.taniwha = null;
    this.remainingHazard = this.nxtHazard();
  }

  triggerTaniwhaEvent(): void {
    if (this.taniwha !== null) return;
    let strongest: ActiveTremor | undefined;
    let strongestAmp: number = 0;
    for (const event of this.active) {
      const currentAmp: number = event.amp * this.envelope(event, this.time - event.start);
      if (currentAmp > strongestAmp) {
        strongestAmp = currentAmp;
        strongest = event;
      }
    }
    this.taniwha = {
      triggeredAt: this.time,
      waveStart: strongest?.start ?? this.time,
      freq: strongest?.freq ?? 2.5 + 3.3 * this.random(),
      phase: strongest?.phase ?? Math.PI * 2 * this.random(),
    };
  }

  step(secs: number): QuakeRotation {
    const dt: number = constrain(Number.isFinite(secs) ? secs : 0, 0, MAX_STEP_SECS);
    if (dt > 0) {
      this.time += dt;
      this.advanceCatalog(dt);
    }
    if (this.taniwha && this.time - this.taniwha.triggeredAt >= TANIWHA_EVENT_DUR_SECS) {
      this.taniwha = null;
    }
    for (let i: number = this.active.length - 1; i >= 0; i -= 1) {
      const event: ActiveTremor | undefined = this.active[i];
      if (event && this.time >= event.start + event.dur) this.active.splice(i, 1);
    }

    let pitch: number = 0;
    let roll: number = 0;
    let yaw: number = 0;
    for (const event of this.active) {
      const local: number = this.time - event.start;
      const envelope: number = this.envelope(event, local);
      const wave: number = 2 * Math.PI * event.freq * local + event.phase;
      pitch += event.amp * envelope * Math.sin(wave);
      roll += event.amp * envelope * Math.sin(wave * 0.79 + 1.32);
      yaw += event.amp * 0.32 * envelope * Math.sin(wave * 0.41 - 0.68);
    }
    const mix: number = this.taniwhaMix();
    if (mix > 0 && this.taniwha) {
      const wave: number = this.taniwhaWave();
      const { amp }: TremorAmps = TANIWHA_AMPS;
      pitch = pitch * (1 - mix) + amp * Math.sin(wave) * mix;
      roll = roll * (1 - mix) + amp * Math.sin(wave * 0.79 + 1.32) * mix;
      yaw = yaw * (1 - mix) + amp * 0.32 * Math.sin(wave * 0.41 - 0.68) * mix;
    }
    return {
      pitch: constrain(pitch, -0.052, 0.052),
      roll: constrain(roll, -0.052, 0.052),
      yaw: constrain(yaw, -0.019, 0.019),
    };
  }

  pieceWobble(pieceId: number): QuakeRotation {
    let pitch: number = 0;
    let roll: number = 0;
    for (const event of this.active) {
      if (event.pieceAmp <= 0) continue;
      const local: number = this.time - event.start;
      const envelope: number = this.envelope(event, local);
      const phase: number = pieceId * 1.618 + event.phase;
      const wave: number = 2 * Math.PI * event.freq * local;
      pitch += event.pieceAmp * envelope * Math.sin(wave * 0.91 + phase);
      roll += event.pieceAmp * envelope * Math.sin(wave * 1.06 + phase * 0.73);
    }
    const mix: number = this.taniwhaMix();
    if (mix > 0 && this.taniwha) {
      const event: TaniwhaEvent = this.taniwha;
      const local: number = this.time - event.waveStart;
      const phase: number = pieceId * 1.618 + event.phase;
      const wave: number = 2 * Math.PI * event.freq * local;
      const { pieceAmp }: TremorAmps = TANIWHA_AMPS;
      pitch = pitch * (1 - mix) + pieceAmp * Math.sin(wave * 0.91 + phase) * mix;
      roll = roll * (1 - mix) + pieceAmp * Math.sin(wave * 1.06 + phase * 0.73) * mix;
    }
    return {
      pitch: constrain(pitch, -0.075, 0.075),
      roll: constrain(roll, -0.075, 0.075),
      yaw: 0,
    };
  }

  private taniwhaMix(): number {
    if (!this.taniwha) return 0;
    const elapsed: number = this.time - this.taniwha.triggeredAt;
    if (elapsed < TANIWHA_MOAN_SECS) return smoothstep(elapsed / TANIWHA_MOAN_SECS);
    if (elapsed < TANIWHA_MOAN_SECS + TANIWHA_HOLD_SECS) return 1;
    const releaseElapsed: number = elapsed - TANIWHA_MOAN_SECS - TANIWHA_HOLD_SECS;
    return 1 - smoothstep(releaseElapsed / TANIWHA_RELEASE_SECS);
  }

  private taniwhaWave(): number {
    const event: TaniwhaEvent | null = this.taniwha;
    if (!event) return 0;
    return 2 * Math.PI * event.freq * (this.time - event.waveStart) + event.phase;
  }

  private nxtHazard(): number {
    return -Math.log(Math.max(MIN_HAZARD, 1 - constrain(this.random(), 0, 1 - 1e-12)));
  }

  private locatePeriod(secs: number): {
    period: AftershockPeriod;
    end: number;
  } {
    let end: number = 0;
    for (const period of AFTERSHOCK_PERIODS) {
      end += period.days * GAMEPLAY_SECS_PER_DAY;
      if (secs < end) return { period, end };
    }
    const firstPeriod: AftershockPeriod | undefined = AFTERSHOCK_PERIODS[0];
    if (firstPeriod === undefined) {
      throw new Error("No aftershock periods configured");
    }
    return { period: firstPeriod, end: GAMEPLAY_SECS_PER_DAY };
  }

  private advanceCatalog(delta: number): void {
    let timeLeft: number = delta;
    const ttlSecs: number = AFTERSHOCK_PERIODS.reduce(
      (sum: number, period: AftershockPeriod): number => sum + period.days * GAMEPLAY_SECS_PER_DAY,
      0,
    );
    let iterations: number = 0;
    while (timeLeft > 1e-10 && iterations < 32) {
      iterations += 1;
      if (this.virtualTime >= ttlSecs - 1e-8) this.virtualTime = 0;
      const { period, end } = this.locatePeriod(this.virtualTime);
      const maxSlice: number = Math.min(timeLeft, end - this.virtualTime);
      const count: number = period.m4 * (INFERRED_M3_PER_M4 + 1) + period.m5Plus;
      const rate: number = (VISIBLE_EVENT_FRACTION * count) / (period.days * GAMEPLAY_SECS_PER_DAY);
      const toNext: number = rate > 0 ? this.remainingHazard / rate : Infinity;
      if (toNext <= maxSlice) {
        this.virtualTime += toNext;
        timeLeft -= toNext;
        this.startTremor(period);
        this.remainingHazard = this.nxtHazard();
      } else {
        this.remainingHazard -= maxSlice * rate;
        this.virtualTime += maxSlice;
        timeLeft -= maxSlice;
      }
    }
  }

  private startTremor(period: AftershockPeriod): void {
    const m3: number = period.m4 * INFERRED_M3_PER_M4;
    const draw: number = this.random() * (m3 + period.m4 + period.m5Plus);
    const lower: 3 | 4 | 5 = draw < m3 ? 3 : draw < m3 + period.m4 ? 4 : 5;
    const magnitude: number = sampleMagnitude(lower, this.random);
    this.onTremor?.(magnitude);
    const siteFactor: number = 0.76 + 0.46 * this.random();
    const felt: number = constrain(((magnitude - 2.85) / 2.7) * siteFactor, 0.07, 1);
    const { amp, pieceAmp }: TremorAmps = tremorAmps(felt);
    const dur: number = 1.45 + 5.3 * felt + this.random() * 1.2;
    this.active.push({
      start: this.time,
      amp,
      pieceAmp,
      dur,
      freq: 2.5 + 3.3 * this.random(),
      phase: Math.PI * 2 * this.random(),
    });
  }

  private envelope(event: ActiveTremor, elapsed: number): number {
    if (elapsed <= 0 || elapsed >= event.dur) return 0;
    return Math.sin((Math.PI * elapsed) / event.dur) ** 1.3;
  }
}
