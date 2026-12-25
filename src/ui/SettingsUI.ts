import type { GameSettings, GraphicsQuality } from '../types/game';

export interface SettingsCallbacks {
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onSaveAndQuitToMenu: () => void;
}

export class SettingsUI {
  readonly element: HTMLElement;
  private controlsModal: HTMLElement;
  private current: GameSettings;
  private footerEl: HTMLElement;
  private isPauseMode = false;

  constructor(initial: GameSettings, private callbacks: SettingsCallbacks) {
    this.current = { ...initial };

    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
    this.element.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <h2 data-settings-title>Cài đặt trò chơi</h2>
          <button class="modal-close" data-action="close" aria-label="Đóng">✕</button>
        </div>

        <div class="setting-group">
          <div class="setting-label">
            Chất lượng đồ họa (FPS Mobile)
            <span data-quality-label>Trung bình</span>
          </div>
          <div class="segmented-row">
            <button class="seg-btn" data-quality="low">Thấp<br/><small>1.0x • Không bóng</small></button>
            <button class="seg-btn" data-quality="medium">Trung bình<br/><small>1.35x • Bloom</small></button>
            <button class="seg-btn" data-quality="high">Cao<br/><small>2.0x • Grain + Shadow</small></button>
          </div>
        </div>

        <div class="setting-group">
          <div class="setting-label">
            Độ nhạy xoay camera (Cảm ứng &amp; Chuột)
            <span data-sens-label>1.00x</span>
          </div>
          <input class="range-input" type="range" min="0.4" max="2.4" step="0.05" data-input="sens" />
        </div>

        <div class="setting-group">
          <div class="setting-label">
            Âm lượng tổng (Web Audio 3D)
            <span data-vol-label>85%</span>
          </div>
          <input class="range-input" type="range" min="0" max="1" step="0.05" data-input="vol" />
        </div>

        <div class="toggle-row">
          <span>Trạng thái xe (Test đèn đường &amp; mưa động)</span>
          <button class="seg-btn" data-toggle="busMoving" style="min-width: 132px;">Đang chạy</button>
        </div>

        <div class="toggle-row">
          <span>Hiện bộ đếm FPS</span>
          <button class="seg-btn" data-toggle="showFps" style="min-width: 132px;">Tắt</button>
        </div>

        <div class="modal-footer" data-settings-footer>
          <button class="btn hidden" data-action="menu">Lưu &amp; Về Menu</button>
          <button class="btn btn-primary" data-action="close-footer">Xong</button>
        </div>
      </div>
    `;

    this.footerEl = this.element.querySelector('[data-settings-footer]') as HTMLElement;

    // Controls help modal
    this.controlsModal = document.createElement('div');
    this.controlsModal.className = 'modal-backdrop hidden';
    this.controlsModal.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <h2>Hướng dẫn điều khiển</h2>
          <button class="modal-close" data-close-controls aria-label="Đóng">✕</button>
        </div>
        <div class="controls-grid">
          <div class="controls-card">
            <h3>Cảm ứng Mobile</h3>
            • Nửa trái: Joystick di chuyển<br/>
            • Kéo sát viền ngoài joystick: Chạy nhanh (Sprint)<br/>
            • Nửa phải: Vuốt xoay góc nhìn camera<br/>
            • Nút Tay cầm: Sáng lên khi nhìn trúng vật thể<br/>
            • Đèn pin / Ngồi núp / Túi đồ ở cụm nút phải
          </div>
          <div class="controls-card">
            <h3>Thử nghiệm trên PC</h3>
            • Click vào màn hình để khóa chuột xoay góc nhìn<br/>
            • WASD / Mũi tên: Di chuyển<br/>
            • Shift: Chạy nhanh (tốn thể lực)<br/>
            • E: Tương tác / Nhặt đồ / Vén rèm<br/>
            • F: Bật/Tắt đèn điện thoại<br/>
            • C: Ngồi xuống / Đứng lên<br/>
            • Tab / I: Túi đồ &amp; Nhật ký • Esc: Tạm dừng
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary" data-close-controls>Đã hiểu</button>
        </div>
      </div>
    `;

    this.bindEvents();
    this.syncUI();
  }

  getControlsModal(): HTMLElement {
    return this.controlsModal;
  }

  private bindEvents(): void {
    this.element.querySelector('[data-action="close"]')?.addEventListener('click', () => this.callbacks.onClose());
    this.element.querySelector('[data-action="close-footer"]')?.addEventListener('click', () => this.callbacks.onClose());
    this.element.querySelector('[data-action="menu"]')?.addEventListener('click', () => this.callbacks.onSaveAndQuitToMenu());

    this.element.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quality as GraphicsQuality;
        this.current = { ...this.current, quality: q };
        this.syncUI();
        this.callbacks.onChange({ ...this.current });
      });
    });

    const sensInput = this.element.querySelector('[data-input="sens"]') as HTMLInputElement;
    sensInput.addEventListener('input', () => {
      this.current = { ...this.current, sensitivity: parseFloat(sensInput.value) };
      this.syncUI();
      this.callbacks.onChange({ ...this.current });
    });

    const volInput = this.element.querySelector('[data-input="vol"]') as HTMLInputElement;
    volInput.addEventListener('input', () => {
      this.current = { ...this.current, masterVolume: parseFloat(volInput.value) };
      this.syncUI();
      this.callbacks.onChange({ ...this.current });
    });

    this.element.querySelector('[data-toggle="busMoving"]')?.addEventListener('click', () => {
      this.current = { ...this.current, busMoving: !this.current.busMoving };
      this.syncUI();
      this.callbacks.onChange({ ...this.current });
    });

    this.element.querySelector('[data-toggle="showFps"]')?.addEventListener('click', () => {
      this.current = { ...this.current, showFps: !this.current.showFps };
      this.syncUI();
      this.callbacks.onChange({ ...this.current });
    });

    this.controlsModal.querySelectorAll('[data-close-controls]').forEach((el) => {
      el.addEventListener('click', () => this.controlsModal.classList.add('hidden'));
    });
  }

  private syncUI(): void {
    const qNames: Record<GraphicsQuality, string> = {
      low: 'Thấp',
      medium: 'Trung bình',
      high: 'Cao'
    };
    const qLabel = this.element.querySelector('[data-quality-label]');
    if (qLabel) qLabel.textContent = qNames[this.current.quality];

    this.element.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.quality === this.current.quality);
    });

    const sensInput = this.element.querySelector('[data-input="sens"]') as HTMLInputElement;
    sensInput.value = String(this.current.sensitivity);
    const sensLabel = this.element.querySelector('[data-sens-label]');
    if (sensLabel) sensLabel.textContent = `${this.current.sensitivity.toFixed(2)}x`;

    const volInput = this.element.querySelector('[data-input="vol"]') as HTMLInputElement;
    volInput.value = String(this.current.masterVolume);
    const volLabel = this.element.querySelector('[data-vol-label]');
    if (volLabel) volLabel.textContent = `${Math.round(this.current.masterVolume * 100)}%`;

    const moveBtn = this.element.querySelector('[data-toggle="busMoving"]') as HTMLButtonElement;
    moveBtn.textContent = this.current.busMoving ? 'Xe đang chạy' : 'Xe dừng trạm';
    moveBtn.classList.toggle('active', this.current.busMoving);

    const fpsBtn = this.element.querySelector('[data-toggle="showFps"]') as HTMLButtonElement;
    fpsBtn.textContent = this.current.showFps ? 'Bật' : 'Tắt';
    fpsBtn.classList.toggle('active', this.current.showFps);

    const titleEl = this.element.querySelector('[data-settings-title]');
    if (titleEl) titleEl.textContent = this.isPauseMode ? 'Tạm dừng & Cài đặt' : 'Cài đặt đồ họa & âm thanh';
    const menuBtn = this.footerEl.querySelector('[data-action="menu"]');
    menuBtn?.classList.toggle('hidden', !this.isPauseMode);
    const doneBtn = this.footerEl.querySelector('[data-action="close-footer"]');
    if (doneBtn) doneBtn.textContent = this.isPauseMode ? 'Tiếp tục chơi' : 'Xong';
  }

  open(pauseMode: boolean, settings: GameSettings): void {
    this.isPauseMode = pauseMode;
    this.current = { ...settings };
    this.syncUI();
    this.element.classList.remove('hidden');
  }

  close(): void {
    this.element.classList.add('hidden');
  }

  openControls(): void {
    this.controlsModal.classList.remove('hidden');
  }
}
