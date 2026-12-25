import type { EndingId, SaveData } from '../types/game';

export interface MainMenuCallbacks {
  onNewGame: () => void;
  onContinue: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
}

export class MainMenuUI {
  readonly element: HTMLElement;
  private continueBtn: HTMLButtonElement;
  private saveMetaEl: HTMLElement;
  private endingsMetaEl: HTMLElement;

  constructor(private callbacks: MainMenuCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'menu-screen';
    this.element.innerHTML = `
      <div class="menu-left">
        <div class="menu-kicker">
          <span class="kicker-dot"></span>
          Tuyến đêm 23:30 • Đèo sương mù
        </div>
        <h1 class="menu-title">
          CHUYẾN XE 23:30
          <span>BẾN VỀ KHÔNG SỐ</span>
        </h1>
        <p class="menu-subtitle">
          Tựa game kinh dị 3D góc nhìn thứ nhất lấy bối cảnh chuyến xe giường nằm đêm mưa Việt Nam.
          Hãy đeo tai nghe để cảm nhận rõ tiếng mưa và từng bước chân sau tấm rèm.
        </p>
        <div class="menu-buttons">
          <button class="btn btn-primary" data-action="new">
            <span>CHUYẾN MỚI</span>
            <span>→</span>
          </button>
          <button class="btn" data-action="continue">
            <span>TIẾP TỤC</span>
            <span class="menu-save-tag" data-save-meta>Chưa có bản lưu</span>
          </button>
          <button class="btn" data-action="settings">
            <span>CÀI ĐẶT ĐỒ HỌA</span>
            <span>⚙</span>
          </button>
          <button class="btn" data-action="controls">
            <span>HƯỚNG DẪN ĐIỀU KHIỂN</span>
            <span>?</span>
          </button>
        </div>
      </div>
      <div class="menu-right">
        <span class="menu-badge">FINAL v1.0 • FULL 5 CHƯƠNG</span>
        <div class="menu-endings-tag" data-endings-meta>Ending đã mở khóa: 0 / 3</div>
        <div>Cảnh 3D thời gian thực • PBR • 3 Kết thúc</div>
        <div>Hỗ trợ cảm ứng Mobile &amp; Chuột/WASD trên PC</div>
      </div>
    `;

    this.continueBtn = this.element.querySelector('[data-action="continue"]') as HTMLButtonElement;
    this.saveMetaEl = this.element.querySelector('[data-save-meta]') as HTMLElement;
    this.endingsMetaEl = this.element.querySelector('[data-endings-meta]') as HTMLElement;

    this.element.querySelector('[data-action="new"]')?.addEventListener('click', () => {
      this.callbacks.onNewGame();
    });
    this.continueBtn.addEventListener('click', () => {
      if (!this.continueBtn.disabled) this.callbacks.onContinue();
    });
    this.element.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
      this.callbacks.onOpenSettings();
    });
    this.element.querySelector('[data-action="controls"]')?.addEventListener('click', () => {
      this.callbacks.onOpenControls();
    });
  }

  refreshSave(save: SaveData | null, unlockedEndings: EndingId[] = []): void {
    if (save) {
      this.continueBtn.disabled = false;
      this.saveMetaEl.textContent = `Chương ${save.chapter} • ${save.clockText}`;
    } else {
      this.continueBtn.disabled = true;
      this.saveMetaEl.textContent = 'Trống';
    }
    this.endingsMetaEl.textContent = `Ending đã mở khóa: ${unlockedEndings.length} / 3`;
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle('hidden', !visible);
  }
}
