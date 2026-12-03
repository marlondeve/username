// Procedural Web Audio API sound cues for Meritum Market Conquerors
// Respects browser autoplay policy and display.muted setting.

class SoundController {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playTone(freq: number, durationSec: number, type: OscillatorType = 'sine', volume = 0.08) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationSec);
    } catch {
      // Ignore if autoplay blocked until user gesture
    }
  }

  public playRoundStart(muted: boolean) {
    if (muted) return;
    this.playTone(440, 0.14, 'triangle', 0.08);
    setTimeout(() => this.playTone(587.33, 0.22, 'triangle', 0.09), 120);
  }

  public playDiceReveal(muted: boolean) {
    if (muted) return;
    this.playTone(523.25, 0.1, 'sine', 0.07);
    setTimeout(() => this.playTone(659.25, 0.16, 'sine', 0.08), 90);
  }

  public playPodiumFanfare(muted: boolean) {
    if (muted) return;
    this.playTone(523.25, 0.15, 'triangle', 0.09);
    setTimeout(() => this.playTone(659.25, 0.15, 'triangle', 0.09), 150);
    setTimeout(() => this.playTone(783.99, 0.3, 'triangle', 0.11), 300);
  }

  public playPoliceAlert(muted: boolean) {
    if (muted) return;
    this.playTone(880, 0.16, 'sawtooth', 0.07);
    setTimeout(() => this.playTone(660, 0.16, 'sawtooth', 0.07), 170);
    setTimeout(() => this.playTone(880, 0.18, 'sawtooth', 0.07), 340);
  }
}

export const soundFX = new SoundController();
