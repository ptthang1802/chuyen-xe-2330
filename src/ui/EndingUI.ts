import { ENDING_METADATA } from '../story/StoryData';
import type { EndingId } from '../types/game';

export interface EndingCallbacks {
  onReplayCh4: () => void;
  onReturnMenu: () => void;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class EndingUI {
  readonly element: HTMLElement;
  private cardEl: HTMLElement;
  private badgeEl: HTMLElement;
  private titleEl: HTMLElement;
  private epilogueEl: HTMLElement;
  private timeEl: HTMLElement;
  private relicsEl: HTMLElement;
  private unlockedCountEl: HTMLElement;
  private pillsEl: HTMLElement;

  constructor(private callbacks: EndingCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'ending-screen hidden';
    this.element.innerHTML = `
      <div class="ending-card" data-card>
        <div class="ending-badge" data-badge>ENDING</div>
        <h1 class="ending-title" data-title></h1>
        <p class="ending-epilogue" data-epilogue></p>

        <div class="ending-stats">
          <div class="ending-stat">
            <span>Thời gian hoàn thành</span>
            <strong data-time>00:00</strong>
          </div>
          <div class="ending-stat">
            <span>Di vật đã tìm</span>
            <strong data-relics>0 / 5</strong>
          </div>
          <div class="ending-stat">
            <span>Ending đã mở khóa</span>
            <strong data-unlocked-count>0 / 3</strong>
          </div>
        </div>

        <div class="ending-pills" data-pills></div>

        <div class="ending-credits">
          <strong>CHUYẾN XE 23:30: BẾN VỀ KHÔNG SỐ</strong>
          <span>Cảm ơn bạn đã đi cùng chuyến xe đêm cuối cùng.</span>
        </div>

        <div class="ending-actions">
          <button type="button" class="btn btn-primary" data-replay>Chơi lại từ Chương 4 (Săn Ending khác)</button>
          <button type="button" class="btn" data-menu>Về Menu Chính</button>
        </div>
      </div>
    `;

    this.cardEl = this.element.querySelector('[data-card]') as HTMLElement;
    this.badgeEl = this.element.querySelector('[data-badge]') as HTMLElement;
    this.titleEl = this.element.querySelector('[data-title]') as HTMLElement;
    this.epilogueEl = this.element.querySelector('[data-epilogue]') as HTMLElement;
    this.timeEl = this.element.querySelector('[data-time]') as HTMLElement;
    this.relicsEl = this.element.querySelector('[data-relics]') as HTMLElement;
    this.unlockedCountEl = this.element.querySelector('[data-unlocked-count]') as HTMLElement;
    this.pillsEl = this.element.querySelector('[data-pills]') as HTMLElement;

    this.element.querySelector('[data-replay]')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onReplayCh4();
    });
    this.element.querySelector('[data-menu]')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onReturnMenu();
    });
  }

  open(ending: EndingId, playTimeSec: number, relicCount: number, unlockedEndings: EndingId[]): void {
    const meta = ENDING_METADATA[ending];
    this.cardEl.classList.remove('ending-true', 'ending-normal', 'ending-bad');
    this.cardEl.classList.add(`ending-${ending}`);

    this.badgeEl.textContent = meta.badge;
    this.titleEl.textContent = meta.title;
    this.epilogueEl.textContent = meta.epilogue;
    this.timeEl.textContent = formatDuration(playTimeSec);
    this.relicsEl.textContent = `${relicCount} / 5`;
    this.unlockedCountEl.textContent = `${unlockedEndings.length} / 3`;

    const order: EndingId[] = ['true', 'normal', 'bad'];
    this.pillsEl.innerHTML = order
      .map((id) => {
        const isOpen = unlockedEndings.includes(id);
        return `<span class="ending-pill ${isOpen ? 'unlocked' : ''}">${isOpen ? '✓ ' : '🔒 '}${ENDING_METADATA[id].title}</span>`;
      })
      .join('');

    this.element.classList.remove('hidden');
  }

  close(): void {
    this.element.classList.add('hidden');
  }
}
