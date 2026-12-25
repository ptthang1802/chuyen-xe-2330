export interface PadlockCallbacks {
  onDigitChange: () => void;
  onUnlock: () => void;
  onWrongCode: () => void;
  onClose: () => void;
}

export class PadlockUI {
  readonly element: HTMLElement;
  private digits = [0, 0, 0];
  private targetCode = '472';
  private digitEls: HTMLElement[] = [];
  private hintEl: HTMLElement;
  private errEl: HTMLElement;
  private panelEl: HTMLElement;

  constructor(private callbacks: PadlockCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
    this.element.innerHTML = `
      <div class="modal-panel padlock-panel" data-panel>
        <div class="modal-header">
          <h2>Ổ khóa mã số 3 chữ số</h2>
          <button class="modal-close" data-close aria-label="Đóng">✕</button>
        </div>
        <div class="padlock-hint" data-hint>Manh mối đã thu thập: 0/3</div>
        <div class="padlock-dials">
          ${[0, 1, 2]
            .map(
              (idx) => `
              <div class="padlock-col">
                <button class="dial-btn" data-step="1" data-idx="${idx}" aria-label="Tăng số ${idx + 1}">▲</button>
                <div class="dial-digit" data-digit="${idx}">0</div>
                <button class="dial-btn" data-step="-1" data-idx="${idx}" aria-label="Giảm số ${idx + 1}">▼</button>
              </div>`
            )
            .join('')}
        </div>
        <div class="padlock-error hidden" data-err>Sai mật mã! Hãy kiểm tra lại manh mối trên xe.</div>
        <div class="modal-footer">
          <button class="btn" data-close>Đóng</button>
          <button class="btn btn-primary" data-submit>Mở khóa vali</button>
        </div>
      </div>
    `;

    this.panelEl = this.element.querySelector('[data-panel]') as HTMLElement;
    this.hintEl = this.element.querySelector('[data-hint]') as HTMLElement;
    this.errEl = this.element.querySelector('[data-err]') as HTMLElement;
    this.digitEls = [0, 1, 2].map(
      (idx) => this.element.querySelector(`[data-digit="${idx}"]`) as HTMLElement
    );

    this.element.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const step = Number(btn.dataset.step);
        this.digits[idx] = (this.digits[idx] + step + 10) % 10;
        this.digitEls[idx].textContent = String(this.digits[idx]);
        this.errEl.classList.add('hidden');
        this.callbacks.onDigitChange();
      });
    });

    this.element.querySelector('[data-submit]')?.addEventListener('click', () => {
      const code = this.digits.join('');
      if (code === this.targetCode) {
        this.callbacks.onUnlock();
      } else {
        this.errEl.classList.remove('hidden');
        this.panelEl.classList.remove('shake');
        void this.panelEl.offsetWidth;
        this.panelEl.classList.add('shake');
        this.callbacks.onWrongCode();
      }
    });

    this.element.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onClose());
    });
  }

  open(targetCode: string, clueCount: number): void {
    this.targetCode = targetCode;
    this.errEl.classList.add('hidden');
    this.hintEl.textContent =
      clueCount >= 3
        ? 'Đã đủ 3/3 manh mối! Mở Túi đồ [Tab] để xem lại nếu cần.'
        : `Manh mối đã tìm: ${clueCount}/3 • Kiểm tra giường A04, tờ Nội quy / B07 và túi xách giường A03.`;
    this.digits.forEach((d, idx) => {
      this.digitEls[idx].textContent = String(d);
    });
    this.element.classList.remove('hidden');
  }

  close(): void {
    this.element.classList.add('hidden');
  }
}
