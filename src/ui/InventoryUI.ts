import { ITEM_CATALOG } from '../story/StoryData';
import type { InventoryItem } from '../types/game';

export class InventoryUI {
  readonly element: HTMLElement;
  private activeTab: 'items' | 'notes' = 'items';
  private listEl: HTMLElement;
  private relicCountEl: HTMLElement;
  private collectedIds: string[] = [];

  constructor(
    private onClose: () => void,
    private onInspectItem: (item: InventoryItem) => void
  ) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
    this.element.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <div>
            <h2>Túi đồ &amp; Nhật ký</h2>
            <div class="inv-relic-counter" data-relics>Di vật đã thu thập: 0 / 5</div>
          </div>
          <button class="modal-close" data-close aria-label="Đóng">✕</button>
        </div>
        <div class="inv-tabs">
          <button class="inv-tab active" data-tab="items">Vật phẩm / Di vật</button>
          <button class="inv-tab" data-tab="notes">Nhật ký / Ghi chú</button>
        </div>
        <div class="inv-list" data-list></div>
      </div>
    `;

    this.listEl = this.element.querySelector('[data-list]') as HTMLElement;
    this.relicCountEl = this.element.querySelector('[data-relics]') as HTMLElement;

    this.element.querySelector('[data-close]')?.addEventListener('click', () => this.onClose());
    this.element.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab === 'notes' ? 'notes' : 'items';
        this.render();
      });
    });
  }

  open(collectedIds: string[]): void {
    this.collectedIds = [...collectedIds];
    this.render();
    this.element.classList.remove('hidden');
  }

  close(): void {
    this.element.classList.add('hidden');
  }

  private render(): void {
    this.element.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    });

    const itemsAll = this.collectedIds
      .map((id) => ITEM_CATALOG[id])
      .filter((item): item is InventoryItem => Boolean(item));

    const relicsCount = itemsAll.filter((it) => it.category === 'relic').length;
    this.relicCountEl.textContent = `Di vật đã thu thập: ${relicsCount} / 5 • Nhấn vào từng món để xem kỹ`;

    const filtered = itemsAll.filter((item) =>
      this.activeTab === 'notes' ? item.category === 'note' : item.category !== 'note'
    );

    if (filtered.length === 0) {
      this.listEl.innerHTML = `<div class="inv-empty">${
        this.activeTab === 'notes'
          ? 'Chưa có ghi chú hay manh mối nào được thu thập.'
          : 'Túi đồ trống. Hãy khám phá khoang xe để tìm vé, thẻ và di vật.'
      }</div>`;
      return;
    }

    this.listEl.innerHTML = '';
    for (const item of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `inv-card inv-card-btn ${item.category === 'relic' ? 'is-relic' : ''}`;
      card.innerHTML = `
        <div class="inv-card-title">${item.category === 'relic' ? '★ ' : ''}${item.name}</div>
        <div class="inv-card-sub">${item.subtitle} • Chương ${item.chapter}</div>
        <div class="inv-card-desc">${item.description}</div>
      `;
      card.addEventListener('click', () => {
        this.close();
        this.onInspectItem(item);
      });
      this.listEl.appendChild(card);
    }
  }
}
