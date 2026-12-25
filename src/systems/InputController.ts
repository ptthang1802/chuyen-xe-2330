export interface InputState {
  moveX: number; // -1..1 (right positive)
  moveZ: number; // -1..1 (forward positive)
  sprint: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
}

export interface InputCallbacks {
  onInteract: () => void;
  onToggleFlashlight: () => void;
  onToggleCrouch: () => void;
  onToggleInventory: () => void;
  onTogglePhone: () => void;
  onTogglePause: () => void;
  onJoystickVisual?: (active: boolean, knobX: number, knobY: number, sprinting: boolean) => void;
}

/**
 * Unified Touch-First (Virtual Joystick + Right-half Swipe Look) + PC Test Controls
 * (Pointer Lock mouse look, WASD/Arrows, Shift sprint, E interact, F flashlight, C crouch, Tab/I inventory, Esc pause).
 */
export class InputController {
  private keys = new Set<string>();
  private joyTouchId: number | null = null;
  private lookTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyVecX = 0;
  private joyVecY = 0;
  private joySprint = false;
  private lastLookX = 0;
  private lastLookY = 0;

  private pendingLookX = 0;
  private pendingLookY = 0;
  private sensitivity = 1.0;
  private active = false;

  private readonly maxJoyRadius = 62;
  private readonly sprintThreshold = 0.78;
  private readonly deadzone = 0.14;

  constructor(
    private lookArea: HTMLElement,
    private joystickZone: HTMLElement,
    private callbacks: InputCallbacks
  ) {
    this.bindEvents();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.keys.clear();
      this.resetJoystick();
      this.lookTouchId = null;
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore exit failures
        }
      }
    }
  }

  setSensitivity(value: number): void {
    this.sensitivity = value;
  }

  requestPointerLockIfDesktop(isTouchDevice: boolean): void {
    if (isTouchDevice || !this.active) return;
    if (!document.pointerLockElement && this.lookArea.requestPointerLock) {
      try {
        this.lookArea.requestPointerLock();
      } catch {
        // Ignore denied pointer lock
      }
    }
  }

  consumeState(): InputState {
    let moveX = this.joyVecX;
    let moveZ = this.joyVecY;
    let sprint = this.joySprint;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) sprint = true;

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    const state: InputState = {
      moveX,
      moveZ,
      sprint: sprint && mag > 0.25,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY
    };

    this.pendingLookX = 0;
    this.pendingLookY = 0;
    return state;
  }

  private resetJoystick(): void {
    this.joyTouchId = null;
    this.joyVecX = 0;
    this.joyVecY = 0;
    this.joySprint = false;
    this.callbacks.onJoystickVisual?.(false, 0, 0, false);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);

    this.joystickZone.addEventListener('touchstart', this.handleJoyStart, { passive: false });
    this.joystickZone.addEventListener('touchmove', this.handleJoyMove, { passive: false });
    this.joystickZone.addEventListener('touchend', this.handleJoyEnd);
    this.joystickZone.addEventListener('touchcancel', this.handleJoyEnd);

    this.lookArea.addEventListener('touchstart', this.handleLookStart, { passive: false });
    this.lookArea.addEventListener('touchmove', this.handleLookMove, { passive: false });
    this.lookArea.addEventListener('touchend', this.handleLookEnd);
    this.lookArea.addEventListener('touchcancel', this.handleLookEnd);

    // Desktop click-to-lock pointer for smooth FPS camera test
    this.lookArea.addEventListener('mousedown', (e) => {
      if (!this.active || e.button !== 0) return;
      if (document.pointerLockElement !== this.lookArea && this.lookArea.requestPointerLock) {
        try {
          this.lookArea.requestPointerLock();
        } catch {
          // Ignore
        }
      }
    });
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      this.callbacks.onTogglePause();
      return;
    }
    if (e.code === 'Tab' || e.code === 'KeyI') {
      e.preventDefault();
      this.callbacks.onToggleInventory();
      return;
    }
    if (e.code === 'KeyP') {
      e.preventDefault();
      this.callbacks.onTogglePhone();
      return;
    }
    if (!this.active) return;

    if (!e.repeat) {
      if (e.code === 'KeyE') this.callbacks.onInteract();
      if (e.code === 'KeyF') this.callbacks.onToggleFlashlight();
      if (e.code === 'KeyC') this.callbacks.onToggleCrouch();
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active || document.pointerLockElement !== this.lookArea) return;
    const scale = 0.0022 * this.sensitivity;
    this.pendingLookX -= e.movementX * scale;
    this.pendingLookY -= e.movementY * scale;
  };

  private handleJoyStart = (e: TouchEvent): void => {
    if (!this.active || this.joyTouchId !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    e.preventDefault();
    this.joyTouchId = touch.identifier;
    const rect = this.joystickZone.getBoundingClientRect();
    this.joyOriginX = rect.left + rect.width * 0.5;
    this.joyOriginY = rect.top + rect.height * 0.5;
    this.updateJoystick(touch.clientX, touch.clientY);
  };

  private handleJoyMove = (e: TouchEvent): void => {
    if (!this.active || this.joyTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joyTouchId) {
        e.preventDefault();
        this.updateJoystick(t.clientX, t.clientY);
        break;
      }
    }
  };

  private handleJoyEnd = (e: TouchEvent): void => {
    if (this.joyTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.joyTouchId) {
        this.resetJoystick();
        break;
      }
    }
  };

  private updateJoystick(clientX: number, clientY: number): void {
    const dx = clientX - this.joyOriginX;
    const dy = clientY - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.maxJoyRadius);
    const angle = Math.atan2(dy, dx);
    const knobX = Math.cos(angle) * clamped;
    const knobY = Math.sin(angle) * clamped;
    const normDist = clamped / this.maxJoyRadius;

    if (normDist < this.deadzone) {
      this.joyVecX = 0;
      this.joyVecY = 0;
      this.joySprint = false;
    } else {
      const rescaled = (normDist - this.deadzone) / (1 - this.deadzone);
      this.joyVecX = Math.cos(angle) * rescaled;
      this.joyVecY = -Math.sin(angle) * rescaled;
      this.joySprint = normDist >= this.sprintThreshold;
    }

    this.callbacks.onJoystickVisual?.(true, knobX, knobY, this.joySprint);
  }

  private handleLookStart = (e: TouchEvent): void => {
    if (!this.active || this.lookTouchId !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    // Only capture touches in right 62% of viewport (or outside interactive buttons)
    const target = touch.target as HTMLElement | null;
    if (target && target.closest('.hud-action-btn, .hud-top-btn, .modal-panel')) return;
    if (touch.clientX < window.innerWidth * 0.38) return;

    e.preventDefault();
    this.lookTouchId = touch.identifier;
    this.lastLookX = touch.clientX;
    this.lastLookY = touch.clientY;
  };

  private handleLookMove = (e: TouchEvent): void => {
    if (!this.active || this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        e.preventDefault();
        const dx = t.clientX - this.lastLookX;
        const dy = t.clientY - this.lastLookY;
        this.lastLookX = t.clientX;
        this.lastLookY = t.clientY;
        const scale = 0.0052 * this.sensitivity;
        this.pendingLookX -= dx * scale;
        this.pendingLookY -= dy * scale;
        break;
      }
    }
  };

  private handleLookEnd = (e: TouchEvent): void => {
    if (this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.lookTouchId) {
        this.lookTouchId = null;
        break;
      }
    }
  };

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
  }
}
