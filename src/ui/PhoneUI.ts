import type { PhoneMessage } from '../types/game';

export interface PhoneCallbacks {
  onToggleFlashlight: () => void;
  onClose: () => void;
  onMessagesRead: () => void;
}

export class PhoneUI {
  readonly element: HTMLElement;
  private carrierEl: HTMLElement;
  private clockEl: HTMLElement;
  private batteryEl: HTMLElement;
  private flashBtn: HTMLButtonElement;
  private listEl: HTMLElement;

  constructor(private callbacks: PhoneCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
    this.element.innerHTML = `
      <div class="phone-device">
        <div class="phone-notch"></div>
        <div class="phone-status">
          <span data-carrier>1 vạch yếu</span>
          <span data-clock>23:30</span>
          <span data-battery>100%</span>
        </div>

        <div class="phone-header">
          <div>
            <div class="phone-title">Điện thoại</div>
            <div class="phone-sub">Đèn pin &amp; Tin nhắn</div>
          </div>
          <button class="modal-close" data-close aria-label="Đóng điện thoại">✕</button>
        </div>

        <button class="phone-flash-btn" data-flash>
          <span>🔦 Đèn pin điện thoại</span>
          <strong data-flash-state>TẮT</strong>
        </button>

        <div class="phone-section-label">Hộp thư tin nhắn</div>
        <div class="phone-messages" data-messages></div>
      </div>
    `;

    this.carrierEl = this.element.querySelector('[data-carrier]') as HTMLElement;
    this.clockEl = this.element.querySelector('[data-clock]') as HTMLElement;
    this.batteryEl = this.element.querySelector('[data-battery]') as HTMLElement;
    this.flashBtn = this.element.querySelector('[data-flash]') as HTMLButtonElement;
    this.listEl = this.element.querySelector('[data-messages]') as HTMLElement;

    this.flashBtn.addEventListener('click', () => this.callbacks.onToggleFlashlight());
    this.element.querySelector('[data-close]')?.addEventListener('click', () => this.callbacks.onClose());
  }

  open(params: {
    clockText: string;
    carrierText: string;
    battery: number;
    flashlightOn: boolean;
    messages: PhoneMessage[];
  }): void {
    this.updateStatus(params.clockText, params.carrierText, params.battery, params.flashlightOn);

    if (params.messages.length === 0) {
      this.listEl.innerHTML = `<div class="inv-empty">Không có tin nhắn nào.</div>`;
    } else {
      // Display newest message first
      const sorted = [...params.messages].reverse();
      this.listEl.innerHTML = sorted
        .map(
          (m) => `
          <div class="phone-msg ${m.unread ? 'unread' : ''}">
            <div class="phone-msg-head">
              <strong>${m.sender}</strong>
              <span>${m.time}${m.unread ? ' • MỚI' : ''}</span>
            </div>
            <div class="phone-msg-title">${m.title}</div>
            <div class="phone-msg-body">${m.body}</div>
          </div>`
        )
        .join('');
    }

    this.element.classList.remove('hidden');
    if (params.messages.some((m) => m.unread)) {
      this.callbacks.onMessagesRead();
    }
  }

  updateStatus(clockText: string, carrierText: string, battery: number, flashlightOn: boolean): void {
    this.clockEl.textContent = clockText;
    this.carrierEl.textContent = carrierText;
    this.batteryEl.textContent = `🔋 ${Math.round(battery)}%`;
    this.flashBtn.classList.toggle('on', flashlightOn);
    const stateEl = this.flashBtn.querySelector('[data-flash-state]');
    if (stateEl) stateEl.textContent = flashlightOn ? 'ĐANG BẬT' : 'TẮT';
  }

  close(): void {
    this.element.classList.add('hidden');
  }
}
