import type { HudSnapshot, SubtitlePayload } from '../types/game';

export interface HudCallbacks {
  onInteract: () => void;
  onToggleFlashlight: () => void;
  onToggleCrouch: () => void;
  onToggleInventory: () => void;
  onTogglePhone: () => void;
  onTogglePause: () => void;
  onSubtitleShown?: () => void;
}

export class HudUI {
  readonly element: HTMLElement;
  readonly lookArea: HTMLElement;
  readonly joystickZone: HTMLElement;

  private joyKnob: HTMLElement;
  private staminaFill: HTMLElement;
  private batteryFill: HTMLElement;
  private fpsEl: HTMLElement;
  private clockEl: HTMLElement;
  private chapterEl: HTMLElement;
  private objectiveEl: HTMLElement;
  private reticleDot: HTMLElement;
  private targetPrompt: HTMLElement;
  private targetTitle: HTMLElement;
  private targetHint: HTMLElement;
  private interactBtn: HTMLButtonElement;
  private flashlightBtn: HTMLButtonElement;
  private crouchBtn: HTMLButtonElement;
  private phoneBadgeEl: HTMLElement;
  private pcKeyHint: HTMLElement;
  private subtitleBox: HTMLElement;
  private subtitleSpeaker: HTMLElement;
  private subtitleText: HTMLElement;
  private subtitleTimer: number | null = null;

  private bridgeBanner: HTMLElement;
  private bridgeTimeEl: HTMLElement;
  private bridgeFlashEl: HTMLElement;
  private bridgePostureEl: HTMLElement;

  private stealthPill: HTMLElement;
  private chaseVignette: HTMLElement;

  private climaxBanner: HTMLElement;
  private climaxTimeEl: HTMLElement;
  private climaxRelicEl: HTMLElement;
  private climaxHammerEl: HTMLElement;
  private whiteFlashOverlay: HTMLElement;
  private blackoutOverlay: HTMLElement;

  private transitionOverlay: HTMLElement;
  private transKicker: HTMLElement;
  private transTitle: HTMLElement;
  private transSub: HTMLElement;

  private jumpscareOverlay: HTMLElement;
  private chapterCompleteModal: HTMLElement;
  private completeTitleEl: HTMLElement;
  private completeSummaryEl: HTMLElement;

  constructor(private callbacks: HudCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'hud-layer hidden';
    this.element.innerHTML = `
      <div class="look-capture" data-look-area></div>

      <div class="hud-top-bar">
        <div class="hud-objective-card">
          <div class="hud-chapter-line">
            <span class="hud-clock-pill" data-clock>23:30</span>
            <span data-chapter>CHƯƠNG 1 • BẾN XE 23:30</span>
          </div>
          <div class="hud-objective-text" data-objective></div>
        </div>

        <div class="hud-status-right">
          <div class="hud-fps hidden" data-fps>60 FPS</div>
          <div class="hud-meter-box">
            <div class="meter-row">
              <span>⚡</span>
              <div class="meter-track"><div class="meter-fill meter-stamina" data-stamina style="width:100%"></div></div>
            </div>
            <div class="meter-row">
              <span>🔦</span>
              <div class="meter-track"><div class="meter-fill meter-battery" data-battery style="width:100%"></div></div>
            </div>
          </div>
          <button class="hud-top-btn" data-btn="pause" aria-label="Tạm dừng">II</button>
        </div>
      </div>

      <div class="bridge-alert hidden" data-bridge-alert>
        <div class="bridge-title">⚠ ĐANG QUA CẦU SẮT — <span data-bridge-time>10.0s</span></div>
        <div class="bridge-checks">
          <span class="bridge-chip" data-bridge-flash>Đèn pin: TẮT</span>
          <span class="bridge-chip" data-bridge-posture>Tư thế: NGỒI IM</span>
        </div>
      </div>

      <div class="stealth-pill hidden" data-stealth-pill></div>
      <div class="chase-vignette hidden" data-chase-vignette></div>

      <div class="climax-banner hidden" data-climax-timer>
        <div class="climax-time-row">⏱ <span data-climax-time>01:30</span> • TỚI 02:47</div>
        <div class="climax-chips">
          <span class="bridge-chip" data-climax-relics>Di vật: 0/5</span>
          <span class="bridge-chip" data-climax-hammer>Búa đỏ: Cột đầu xe</span>
        </div>
      </div>

      <div class="white-flash-overlay hidden" data-white-flash></div>
      <div class="blackout-overlay hidden" data-blackout></div>

      <div class="hud-reticle-wrap">
        <div class="reticle-dot" data-reticle></div>
        <div class="target-prompt hidden" data-target-prompt>
          <div class="target-prompt-title" data-target-title></div>
          <div class="target-prompt-hint" data-target-hint></div>
        </div>
      </div>

      <div class="subtitle-box hidden" data-subtitle>
        <div class="subtitle-speaker" data-sub-speaker></div>
        <div class="subtitle-text" data-sub-text></div>
      </div>

      <div class="joystick-zone" data-joystick>
        <div class="joystick-knob" data-joy-knob></div>
        <span class="joystick-ring-hint">Chạy nhanh</span>
      </div>

      <div class="hud-actions-cluster">
        <button class="hud-action-btn interact-btn" data-btn="interact" aria-label="Tương tác">
          <span class="btn-ico">✋</span>
          <span>Tương tác</span>
        </button>
        <button class="hud-action-btn phone-hud-btn" data-btn="phone" aria-label="Điện thoại">
          <span class="phone-unread-dot hidden" data-phone-badge>1</span>
          <span class="btn-ico">📱</span>
          <span>Điện thoại</span>
        </button>
        <button class="hud-action-btn" data-btn="flashlight" aria-label="Đèn pin">
          <span class="btn-ico">🔦</span>
          <span>Đèn pin</span>
        </button>
        <button class="hud-action-btn" data-btn="crouch" aria-label="Ngồi núp">
          <span class="btn-ico">🧎</span>
          <span>Ngồi/Núp</span>
        </button>
        <button class="hud-action-btn hud-btn-wide" data-btn="inventory" aria-label="Túi đồ">
          <span class="btn-ico">🎒</span>
          <span>Túi đồ &amp; Nhật ký</span>
        </button>
      </div>

      <div class="pc-key-hint hidden" data-pc-hint>
        WASD đi • Shift chạy • E tương tác • P điện thoại • F đèn pin • C ngồi • Tab túi đồ • Esc dừng
      </div>

      <div class="transition-overlay hidden" data-transition>
        <div class="trans-kicker" data-trans-kicker></div>
        <div class="trans-title" data-trans-title></div>
        <div class="trans-sub" data-trans-sub></div>
      </div>

      <div class="jumpscare-overlay hidden" data-jumpscare>
        <div class="scare-face">
          <span class="scare-eye left"></span>
          <span class="scare-eye right"></span>
          <span class="scare-mouth"></span>
        </div>
      </div>

      <div class="modal-backdrop hidden" data-complete-modal>
        <div class="modal-panel">
          <div class="modal-header">
            <h2 data-complete-title>Hoàn thành Chương</h2>
          </div>
          <div class="inspect-desc" data-complete-summary></div>
          <div class="modal-footer">
            <button class="btn" data-complete-secondary>Về Menu chính</button>
            <button class="btn btn-primary" data-complete-primary>Tiếp tục</button>
          </div>
        </div>
      </div>
    `;

    this.lookArea = this.element.querySelector('[data-look-area]') as HTMLElement;
    this.joystickZone = this.element.querySelector('[data-joystick]') as HTMLElement;
    this.joyKnob = this.element.querySelector('[data-joy-knob]') as HTMLElement;
    this.staminaFill = this.element.querySelector('[data-stamina]') as HTMLElement;
    this.batteryFill = this.element.querySelector('[data-battery]') as HTMLElement;
    this.fpsEl = this.element.querySelector('[data-fps]') as HTMLElement;
    this.clockEl = this.element.querySelector('[data-clock]') as HTMLElement;
    this.chapterEl = this.element.querySelector('[data-chapter]') as HTMLElement;
    this.objectiveEl = this.element.querySelector('[data-objective]') as HTMLElement;
    this.reticleDot = this.element.querySelector('[data-reticle]') as HTMLElement;
    this.targetPrompt = this.element.querySelector('[data-target-prompt]') as HTMLElement;
    this.targetTitle = this.element.querySelector('[data-target-title]') as HTMLElement;
    this.targetHint = this.element.querySelector('[data-target-hint]') as HTMLElement;
    this.interactBtn = this.element.querySelector('[data-btn="interact"]') as HTMLButtonElement;
    this.flashlightBtn = this.element.querySelector('[data-btn="flashlight"]') as HTMLButtonElement;
    this.crouchBtn = this.element.querySelector('[data-btn="crouch"]') as HTMLButtonElement;
    this.phoneBadgeEl = this.element.querySelector('[data-phone-badge]') as HTMLElement;
    this.pcKeyHint = this.element.querySelector('[data-pc-hint]') as HTMLElement;
    this.subtitleBox = this.element.querySelector('[data-subtitle]') as HTMLElement;
    this.subtitleSpeaker = this.element.querySelector('[data-sub-speaker]') as HTMLElement;
    this.subtitleText = this.element.querySelector('[data-sub-text]') as HTMLElement;

    this.bridgeBanner = this.element.querySelector('[data-bridge-alert]') as HTMLElement;
    this.bridgeTimeEl = this.element.querySelector('[data-bridge-time]') as HTMLElement;
    this.bridgeFlashEl = this.element.querySelector('[data-bridge-flash]') as HTMLElement;
    this.bridgePostureEl = this.element.querySelector('[data-bridge-posture]') as HTMLElement;

    this.stealthPill = this.element.querySelector('[data-stealth-pill]') as HTMLElement;
    this.chaseVignette = this.element.querySelector('[data-chase-vignette]') as HTMLElement;

    this.climaxBanner = this.element.querySelector('[data-climax-timer]') as HTMLElement;
    this.climaxTimeEl = this.element.querySelector('[data-climax-time]') as HTMLElement;
    this.climaxRelicEl = this.element.querySelector('[data-climax-relics]') as HTMLElement;
    this.climaxHammerEl = this.element.querySelector('[data-climax-hammer]') as HTMLElement;
    this.whiteFlashOverlay = this.element.querySelector('[data-white-flash]') as HTMLElement;
    this.blackoutOverlay = this.element.querySelector('[data-blackout]') as HTMLElement;

    this.transitionOverlay = this.element.querySelector('[data-transition]') as HTMLElement;
    this.transKicker = this.element.querySelector('[data-trans-kicker]') as HTMLElement;
    this.transTitle = this.element.querySelector('[data-trans-title]') as HTMLElement;
    this.transSub = this.element.querySelector('[data-trans-sub]') as HTMLElement;

    this.jumpscareOverlay = this.element.querySelector('[data-jumpscare]') as HTMLElement;
    this.chapterCompleteModal = this.element.querySelector('[data-complete-modal]') as HTMLElement;
    this.completeTitleEl = this.element.querySelector('[data-complete-title]') as HTMLElement;
    this.completeSummaryEl = this.element.querySelector('[data-complete-summary]') as HTMLElement;

    this.bindButton('[data-btn="interact"]', () => this.callbacks.onInteract());
    this.bindButton('[data-btn="phone"]', () => this.callbacks.onTogglePhone());
    this.bindButton('[data-btn="flashlight"]', () => this.callbacks.onToggleFlashlight());
    this.bindButton('[data-btn="crouch"]', () => this.callbacks.onToggleCrouch());
    this.bindButton('[data-btn="inventory"]', () => this.callbacks.onToggleInventory());
    this.bindButton('[data-btn="pause"]', () => this.callbacks.onTogglePause());
  }

  private bindButton(selector: string, fn: () => void): void {
    const el = this.element.querySelector(selector);
    if (!el) return;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      fn();
    });
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle('hidden', !visible);
  }

  updateJoystickVisual(active: boolean, knobX: number, knobY: number, sprinting: boolean): void {
    this.joystickZone.classList.toggle('active', active);
    this.joystickZone.classList.toggle('sprinting', active && sprinting);
    this.joyKnob.style.transform = `translate(${knobX}px, ${knobY}px)`;
  }

  update(snapshot: HudSnapshot): void {
    this.staminaFill.style.width = `${Math.max(0, Math.min(100, snapshot.stamina))}%`;
    this.batteryFill.style.width = `${Math.max(0, Math.min(100, snapshot.battery))}%`;
    this.batteryFill.classList.toggle('low', snapshot.battery < 22);

    this.fpsEl.classList.toggle('hidden', !snapshot.showFps);
    if (snapshot.showFps) {
      this.fpsEl.textContent = `${Math.round(snapshot.fps)} FPS`;
    }

    this.clockEl.textContent = snapshot.clockText;
    this.chapterEl.textContent = snapshot.chapterLabel;
    this.objectiveEl.textContent = snapshot.objectiveText;

    const hasTarget = snapshot.activeTargetLabel !== null;
    this.reticleDot.classList.toggle('active', hasTarget);
    this.targetPrompt.classList.toggle('hidden', !hasTarget);
    this.interactBtn.classList.toggle('available', hasTarget);
    if (hasTarget) {
      this.targetTitle.textContent = snapshot.activeTargetLabel ?? '';
      this.targetHint.textContent = snapshot.isTouchDevice
        ? snapshot.activeTargetHint ?? 'Nhấn nút Tay cầm'
        : `[E] ${snapshot.activeTargetHint ?? 'Tương tác'}`;
    }

    this.flashlightBtn.classList.toggle('toggled', snapshot.flashlightOn);
    this.crouchBtn.classList.toggle('toggled', snapshot.crouching);

    this.phoneBadgeEl.classList.toggle('hidden', snapshot.unreadPhoneCount <= 0);
    if (snapshot.unreadPhoneCount > 0) {
      this.phoneBadgeEl.textContent = String(snapshot.unreadPhoneCount);
    }

    if (snapshot.bridgeAlert && snapshot.bridgeAlert.active) {
      this.bridgeBanner.classList.remove('hidden');
      this.bridgeTimeEl.textContent = `${Math.max(0, snapshot.bridgeAlert.secondsLeft).toFixed(1)}s`;
      this.bridgeFlashEl.textContent = snapshot.bridgeAlert.flashlightSafe
        ? 'Đèn pin: TẮT ✓'
        : 'Đèn pin: BẬT ✕';
      this.bridgeFlashEl.classList.toggle('safe', snapshot.bridgeAlert.flashlightSafe);
      this.bridgeFlashEl.classList.toggle('danger', !snapshot.bridgeAlert.flashlightSafe);

      this.bridgePostureEl.textContent = snapshot.bridgeAlert.postureSafe
        ? 'Tư thế: NGỒI IM ✓'
        : 'Tư thế: HÃY NGỒI [C] ✕';
      this.bridgePostureEl.classList.toggle('safe', snapshot.bridgeAlert.postureSafe);
      this.bridgePostureEl.classList.toggle('danger', !snapshot.bridgeAlert.postureSafe);
    } else {
      this.bridgeBanner.classList.add('hidden');
    }

    if (snapshot.stealth) {
      const { hidden, hideLabel, aiState } = snapshot.stealth;
      this.chaseVignette.classList.toggle('hidden', aiState !== 'chase');
      this.stealthPill.classList.remove('state-hidden', 'state-investigate', 'state-chase');

      if (aiState === 'chase') {
        this.stealthPill.classList.remove('hidden');
        this.stealthPill.classList.add('state-chase');
        this.stealthPill.textContent = '⚠ BỊ PHÁT HIỆN! CHẠY HOẶC ẨN NẤP!';
      } else if (hidden) {
        this.stealthPill.classList.remove('hidden');
        this.stealthPill.classList.add('state-hidden');
        this.stealthPill.textContent = `● Đang ẩn nấp${hideLabel ? ` • ${hideLabel}` : ''}`;
      } else if (aiState === 'investigate') {
        this.stealthPill.classList.remove('hidden');
        this.stealthPill.classList.add('state-investigate');
        this.stealthPill.textContent = '◎ Nó nghe thấy động tĩnh...';
      } else {
        this.stealthPill.classList.add('hidden');
      }
    } else {
      this.stealthPill.classList.add('hidden');
      this.chaseVignette.classList.add('hidden');
    }

    if (snapshot.climaxTimer && snapshot.climaxTimer.active) {
      const { secondsLeft, relicCount, hasHammer } = snapshot.climaxTimer;
      const clamped = Math.max(0, Math.ceil(secondsLeft));
      const mm = Math.floor(clamped / 60);
      const ss = clamped % 60;
      this.climaxBanner.classList.remove('hidden');
      this.climaxBanner.classList.toggle('urgent', secondsLeft <= 20);
      this.climaxTimeEl.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
      this.climaxRelicEl.textContent = `Di vật: ${relicCount}/5`;
      this.climaxRelicEl.classList.toggle('safe', relicCount >= 5);
      this.climaxHammerEl.textContent = hasHammer ? 'Búa đỏ: ĐÃ CÓ ✓' : 'Búa đỏ: Cột đầu xe';
      this.climaxHammerEl.classList.toggle('safe', hasHammer);
    } else {
      this.climaxBanner.classList.add('hidden');
    }

    this.pcKeyHint.classList.toggle('hidden', snapshot.isTouchDevice);
    this.joystickZone.classList.toggle('hidden', !snapshot.isTouchDevice);
  }

  showSubtitle(payload: SubtitlePayload): void {
    if (this.subtitleTimer !== null) {
      window.clearTimeout(this.subtitleTimer);
      this.subtitleTimer = null;
    }

    this.subtitleBox.classList.remove('hidden', 'tone-warning', 'tone-creepy', 'tone-system');
    if (payload.tone && payload.tone !== 'normal') {
      this.subtitleBox.classList.add(`tone-${payload.tone}`);
    }

    this.subtitleSpeaker.textContent = payload.speaker ?? '';
    this.subtitleSpeaker.classList.toggle('hidden', !payload.speaker);
    this.subtitleText.textContent = payload.text;
    this.callbacks.onSubtitleShown?.();

    const duration = payload.durationMs ?? 4200;
    this.subtitleTimer = window.setTimeout(() => {
      this.subtitleBox.classList.add('hidden');
      this.subtitleTimer = null;
    }, duration);
  }

  showTransitionCard(kicker: string, title: string, subtitle: string): void {
    this.transKicker.textContent = kicker;
    this.transTitle.textContent = title;
    this.transSub.textContent = subtitle;
    this.transitionOverlay.classList.remove('hidden');
  }

  hideTransitionCard(): void {
    this.transitionOverlay.classList.add('hidden');
  }

  triggerWhiteFlash(durationMs = 1200): void {
    this.whiteFlashOverlay.classList.remove('hidden');
    window.setTimeout(() => {
      this.whiteFlashOverlay.classList.add('hidden');
    }, durationMs);
  }

  setBlackoutOverlay(visible: boolean): void {
    this.blackoutOverlay.classList.toggle('hidden', !visible);
  }

  triggerJumpscareFlash(variant: 'bridge' | 'berth13' | 'conductor'): void {
    this.jumpscareOverlay.classList.remove('hidden', 'variant-bridge', 'variant-berth13', 'variant-conductor');
    this.jumpscareOverlay.classList.add(`variant-${variant}`);
    window.setTimeout(() => {
      this.jumpscareOverlay.classList.add('hidden');
    }, variant === 'conductor' ? 820 : 680);
  }

  showChapterComplete(
    title: string,
    summary: string,
    primaryLabel: string,
    onPrimary: () => void,
    secondaryLabel: string,
    onSecondary: () => void
  ): void {
    this.completeTitleEl.textContent = title;
    this.completeSummaryEl.textContent = summary;
    this.chapterCompleteModal.classList.remove('hidden');

    const primaryBtn = this.chapterCompleteModal.querySelector('[data-complete-primary]') as HTMLButtonElement;
    const secondaryBtn = this.chapterCompleteModal.querySelector('[data-complete-secondary]') as HTMLButtonElement;
    primaryBtn.textContent = primaryLabel;
    secondaryBtn.textContent = secondaryLabel;
    primaryBtn.onclick = () => {
      this.chapterCompleteModal.classList.add('hidden');
      onPrimary();
    };
    secondaryBtn.onclick = () => {
      this.chapterCompleteModal.classList.add('hidden');
      onSecondary();
    };
  }
}
