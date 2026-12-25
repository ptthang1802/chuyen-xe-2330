export interface KeypadCallbacks {
  onKeyBeep: (kind: 'digit' | 'error' | 'ok') => void;
  onUnlock: () => void;
  onClose: () => void;
}

/** Touch-first 4-digit security keypad for unlocking the cockpit partition door in Chapter 4. */
export class KeypadUI {
  readonly element: HTMLElement;
  private panelEl: HTMLElement;
  private hintEl: HTMLElement;
  private errEl: HTMLElement;
  private slotEls: HTMLElement[] = [];
  private targetCode = '1407';
  private entered = '';
  private openState = false;

  constructor(private callbacks: KeypadCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
    this.element.innerHTML = `
      <div class="modal-panel keypad-panel" data-keypad-panel>
        <div class="modal-header">
          <h2>Khóa mật mã Buồng Lái (4 số)</h2>
          <button class="modal-close" data-close aria-label="Đóng">✕</button>
        </div>
        <div class="padlock-hint" data-hint></div>
        <div class="keypad-slots">
          ${[0, 1, 2, 3].map((i) => `<div class="keypad-slot" data-slot="${i}">_</div>`).join('')}
        </div>
        <div class="padlock-error hidden" data-err>Mật mã sai! Hãy xem lại Tờ báo cũ dưới ghế đầu xe A01.</div>
        <div class="keypad-grid">
          <button type="button" class="keypad-key" data-digit="1">1</button>
          <button type="button" class="keypad-key" data-digit="2">2</button>
          <button type="button" class="keypad-key" data-digit="3">3</button>
          <button type="button" class="keypad-key" data-digit="4">4</button>
          <button type="button" class="keypad-key" data-digit="5">5</button>
          <button type="button" class="keypad-key" data-digit="6">6</button>
          <button type="button" class="keypad-key" data-digit="7">7</button>
          <button type="button" class="keypad-key" data-digit="8">8</button>
          <button type="button" class="keypad-key" data-digit="9">9</button>
          <button type="button" class="keypad-key key-util" data-action="back" aria-label="Xóa">⌫</button>
          <button type="button" class="keypad-key" data-digit="0">0</button>
          <button type="button" class="keypad-key key-ok" data-action="submit" aria-label="Xác nhận">✓</button>
        </div>
      </div>
    `;

    this.panelEl = this.element.querySelector('[data-keypad-panel]') as HTMLElement;
    this.hintEl = this.element.querySelector('[data-hint]') as HTMLElement;
    this.errEl = this.element.querySelector('[data-err]') as HTMLElement;
    this.slotEls = [0, 1, 2, 3].map(
      (i) => this.element.querySelector(`[data-slot="${i}"]`) as HTMLElement
    );

    this.element.querySelectorAll<HTMLButtonElement>('[data-digit]').forEach((btn) => {
      btn.addEventListener('click', () => this.pressDigit(btn.dataset.digit ?? ''));
    });
    this.element.querySelector('[data-action="back"]')?.addEventListener('click', () => this.backspace());
    this.element.querySelector('[data-action="submit"]')?.addEventListener('click', () => this.submit());
    this.element.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onClose());
    });

    window.addEventListener('keydown', this.handleKeyDown);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState) return;
    if (e.key >= '0' && e.key <= '9') {
      e.preventDefault();
      this.pressDigit(e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      this.backspace();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.submit();
    }
  };

  private renderSlots(): void {
    for (let i = 0; i < 4; i++) {
      const ch = this.entered[i];
      this.slotEls[i].textContent = ch ?? '_';
      this.slotEls[i].classList.toggle('filled', Boolean(ch));
    }
  }

  private pressDigit(digit: string): void {
    if (!digit || this.entered.length >= 4) return;
    this.entered += digit;
    this.errEl.classList.add('hidden');
    this.renderSlots();
    this.callbacks.onKeyBeep('digit');
  }

  private backspace(): void {
    if (this.entered.length === 0) return;
    this.entered = this.entered.slice(0, -1);
    this.errEl.classList.add('hidden');
    this.renderSlots();
    this.callbacks.onKeyBeep('digit');
  }

  private submit(): void {
    if (this.entered === this.targetCode) {
      this.callbacks.onKeyBeep('ok');
      this.callbacks.onUnlock();
      return;
    }
    this.errEl.classList.remove('hidden');
    this.panelEl.classList.remove('shake');
    void this.panelEl.offsetWidth;
    this.panelEl.classList.add('shake');
    this.entered = '';
    this.renderSlots();
    this.callbacks.onKeyBeep('error');
  }

  open(targetCode: string, hasNewspaper: boolean): void {
    this.targetCode = targetCode;
    this.entered = '';
    this.openState = true;
    this.errEl.classList.add('hidden');
    this.hintEl.textContent = hasNewspaper
      ? 'Đã tìm thấy Tờ báo cũ! Ngày tai nạn 14/07 (4 số) — nhập vào bảng khóa.'
      : 'Gợi ý: Tìm Tờ báo cũ kẹt dưới gầm ghế đầu xe A01 để biết ngày tai nạn.';
    this.renderSlots();
    this.element.classList.remove('hidden');
  }

  close(): void {
    this.openState = false;
    this.element.classList.add('hidden');
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }
}
