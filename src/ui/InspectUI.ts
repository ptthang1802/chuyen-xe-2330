import type { InventoryItem } from '../types/game';

function renderItemArtwork(item: InventoryItem): string {
  switch (item.icon) {
    case 'ticket':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="6" y="6" width="208" height="98" rx="8" fill="#c9bca0" stroke="#47362a" stroke-width="3"/>
        <rect x="16" y="16" width="188" height="78" rx="4" fill="none" stroke="#8b1e24" stroke-width="1.5" stroke-dasharray="5 4"/>
        <text x="26" y="39" font-size="13" font-weight="700" fill="#7a181e" font-family="sans-serif">VÉ XE GIƯỜNG NẰM</text>
        <text x="26" y="60" font-size="12" font-weight="700" fill="#181c24" font-family="monospace">23:30 • GIƯỜNG B08</text>
        <text x="26" y="82" font-size="11" font-style="italic" font-weight="700" fill="#1f3b6e" font-family="sans-serif">${
          item.id === 'item_ticket_smudged' ? 'ĐẾN: 21°04\'13"N ???' : 'ĐẾN: BẾN XE QUÊ NHÀ'
        }</text>
        <circle cx="176" cy="72" r="18" fill="rgba(130,18,26,0.34)" stroke="rgba(130,18,26,0.65)" stroke-width="1.5"/>
      </svg>`;
    case 'keycard':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="10" y="10" width="200" height="90" rx="10" fill="#dcd7c9" stroke="#3c4452" stroke-width="3"/>
        <rect x="10" y="26" width="200" height="18" fill="#1b2230"/>
        <rect x="28" y="56" width="32" height="24" rx="4" fill="#c9a24b" stroke="#6d521a" stroke-width="1.5"/>
        <text x="74" y="68" font-size="12" font-weight="700" fill="#1e2430" font-family="sans-serif">NHÂN VIÊN KM 47</text>
        <text x="74" y="84" font-size="10" fill="#6b1d23" font-family="monospace">ACCESS • NIGHT SHIFT</text>
      </svg>`;
    case 'comb':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="16" y="34" width="84" height="14" rx="5" fill="#2c7a7b" stroke="#184748" stroke-width="2" transform="rotate(-6 58 41)"/>
        <path d="M22 48 v24 M34 47 v24 M46 46 v22 M58 45 v24 M70 44 v20 M82 43 v24 M94 42 v18" stroke="#2c7a7b" stroke-width="4" stroke-linecap="round"/>
        <rect x="116" y="42" width="84" height="14" rx="5" fill="#2c7a7b" stroke="#184748" stroke-width="2" transform="rotate(14 158 49)"/>
        <path d="M126 52 v20 M140 56 v22 M154 60 v20 M168 63 v22 M182 67 v18" stroke="#2c7a7b" stroke-width="4" stroke-linecap="round"/>
        <path d="M60 66 Q95 92 135 72" fill="none" stroke="#101216" stroke-width="1.6"/>
      </svg>`;
    case 'photo':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="38" y="6" width="144" height="98" rx="4" fill="#d0c6b2" stroke="#4a4035" stroke-width="2"/>
        <rect x="46" y="14" width="128" height="72" fill="#242c36"/>
        <circle cx="80" cy="44" r="10" fill="#7d8691"/>
        <rect x="66" y="56" width="28" height="28" rx="6" fill="#525a63"/>
        <circle cx="110" cy="40" r="12" fill="#0c0f14"/>
        <rect x="94" y="54" width="32" height="30" rx="6" fill="#0a0c10"/>
        <circle cx="140" cy="48" r="8" fill="#7d8691"/>
        <rect x="128" y="58" width="24" height="26" rx="5" fill="#525a63"/>
        <ellipse cx="110" cy="42" rx="18" ry="16" fill="rgba(5,6,8,0.82)"/>
        <text x="110" y="98" text-anchor="middle" font-size="9" fill="#4f3e2e" font-family="monospace">02:47 — ??? </text>
      </svg>`;
    case 'cap':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <path d="M52 68 Q62 24 114 26 Q156 28 164 68 Z" fill="#233146" stroke="#0d141f" stroke-width="2.5"/>
        <path d="M138 66 L194 74 Q190 88 148 80 Z" fill="#182233" stroke="#0d141f" stroke-width="2"/>
        <path d="M62 64 Q112 72 162 64" fill="none" stroke="#c89e47" stroke-width="2.2" stroke-dasharray="4 3"/>
        <rect x="100" y="42" width="28" height="14" rx="3" fill="#c89e47" opacity="0.85"/>
        <text x="114" y="52" text-anchor="middle" font-size="8" font-weight="800" fill="#101520" font-family="monospace">23:30</text>
        <path d="M40 88 Q82 78 124 92 Q152 80 190 92" fill="none" stroke="#3b6891" stroke-width="2.5" opacity="0.55"/>
      </svg>`;
    case 'key':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <circle cx="64" cy="55" r="22" fill="none" stroke="#b59449" stroke-width="7"/>
        <circle cx="64" cy="55" r="10" fill="none" stroke="#614c21" stroke-width="2"/>
        <rect x="86" y="50" width="96" height="10" rx="3" fill="#b59449" stroke="#614c21" stroke-width="1.5"/>
        <rect x="148" y="60" width="10" height="18" rx="1.5" fill="#9c7e3b"/>
        <rect x="166" y="60" width="10" height="14" rx="1.5" fill="#9c7e3b"/>
        <rect x="28" y="18" width="54" height="18" rx="4" fill="#8f242c" stroke="#471015" stroke-width="1.5" transform="rotate(-12 55 27)"/>
        <text x="55" y="30" text-anchor="middle" font-size="8" font-weight="800" fill="#f7e8d4" font-family="monospace" transform="rotate(-12 55 27)">KM 47</text>
      </svg>`;
    case 'ring':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <ellipse cx="110" cy="56" rx="40" ry="30" fill="none" stroke="#cfd8e3" stroke-width="11"/>
        <ellipse cx="110" cy="56" rx="40" ry="30" fill="none" stroke="#6d7888" stroke-width="2"/>
        <ellipse cx="110" cy="40" rx="18" ry="8" fill="#8d99a8" opacity="0.5"/>
        <text x="110" y="96" text-anchor="middle" font-size="10" font-weight="700" fill="#d8b989" font-family="monospace">17/11 — 02:47</text>
        <path d="M102 22 L110 10 L118 22" fill="none" stroke="#e2ecf7" stroke-width="2" opacity="0.8"/>
      </svg>`;
    case 'book':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="44" y="12" width="132" height="86" rx="6" fill="#2e2420" stroke="#15100e" stroke-width="3"/>
        <rect x="52" y="18" width="116" height="74" rx="2" fill="#c9be9e"/>
        <line x1="110" y1="18" x2="110" y2="92" stroke="#6b5e46" stroke-width="2"/>
        <line x1="60" y1="34" x2="100" y2="34" stroke="#42362a" stroke-width="2"/>
        <line x1="60" y1="48" x2="96" y2="48" stroke="#7d1f26" stroke-width="2.2"/>
        <line x1="60" y1="62" x2="102" y2="62" stroke="#42362a" stroke-width="1.8"/>
        <line x1="120" y1="34" x2="160" y2="34" stroke="#42362a" stroke-width="2"/>
        <line x1="120" y1="48" x2="154" y2="48" stroke="#7d1f26" stroke-width="2.2"/>
        <text x="140" y="76" text-anchor="middle" font-size="9" font-weight="800" fill="#6b181f" font-family="monospace">02:47</text>
      </svg>`;
    case 'letter':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="34" y="12" width="152" height="86" rx="5" fill="#d9cca8" stroke="#614e35" stroke-width="2.5"/>
        <path d="M36 14 L110 62 L184 14" fill="none" stroke="#856b48" stroke-width="2"/>
        <line x1="52" y1="68" x2="148" y2="68" stroke="#4d3d2c" stroke-width="1.8"/>
        <line x1="52" y1="80" x2="164" y2="80" stroke="#7d2228" stroke-width="2"/>
        <circle cx="158" cy="36" r="11" fill="rgba(72,112,158,0.38)"/>
        <text x="52" y="54" font-size="10" font-style="italic" font-weight="700" fill="#4f3d2b" font-family="serif">Gửi mẹ nơi quê...</text>
      </svg>`;
    case 'watch':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="103" y="4" width="14" height="10" rx="2" fill="#b89242" stroke="#5e471a" stroke-width="1.5"/>
        <circle cx="110" cy="58" r="42" fill="#c29b4a" stroke="#5a4318" stroke-width="3"/>
        <circle cx="110" cy="58" r="34" fill="#dfd5bc" stroke="#6e5420" stroke-width="2"/>
        <line x1="110" y1="58" x2="122" y2="42" stroke="#181b22" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="110" y1="58" x2="98" y2="78" stroke="#7a1620" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="110" cy="58" r="3.5" fill="#181b22"/>
        <path d="M84 36 L112 58 L138 78 M112 58 L92 84" fill="none" stroke="rgba(45,62,82,0.75)" stroke-width="1.6"/>
        <text x="110" y="106" text-anchor="middle" font-size="9" font-weight="800" fill="#d8b989" font-family="monospace">02:47</text>
      </svg>`;
    case 'newspaper':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="24" y="8" width="172" height="94" rx="3" fill="#cfc7b4" stroke="#474239" stroke-width="2"/>
        <rect x="34" y="16" width="152" height="16" fill="#23262e"/>
        <text x="110" y="28" text-anchor="middle" font-size="10" font-weight="800" fill="#e8e2d5" font-family="serif">TIN TAI NẠN ĐÈO ĐÊM</text>
        <line x1="34" y1="42" x2="112" y2="42" stroke="#4a463d" stroke-width="2"/>
        <line x1="34" y1="52" x2="108" y2="52" stroke="#4a463d" stroke-width="1.8"/>
        <line x1="34" y1="62" x2="112" y2="62" stroke="#4a463d" stroke-width="1.8"/>
        <rect x="122" y="38" width="64" height="52" fill="#2e3138"/>
        <circle cx="154" cy="64" r="24" fill="none" stroke="#c92a2a" stroke-width="3"/>
        <text x="154" y="68" text-anchor="middle" font-size="13" font-weight="800" fill="#ff7675" font-family="monospace">14/07</text>
        <text x="72" y="86" text-anchor="middle" font-size="13" font-weight="800" fill="#8f181f" font-family="monospace">[1407]</text>
      </svg>`;
    case 'hammer':
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="52" y="50" width="118" height="14" rx="5" fill="#c92a35" stroke="#590d14" stroke-width="2.5" transform="rotate(-18 110 58)"/>
        <path d="M138 22 L176 14 L182 32 L144 42 L134 32 Z" fill="#9ea8b6" stroke="#2c323b" stroke-width="2"/>
        <polygon points="176,14 196,12 182,32" fill="#dbe3ed"/>
        <polygon points="138,22 118,22 134,32" fill="#dbe3ed"/>
        <text x="110" y="96" text-anchor="middle" font-size="10" font-weight="800" fill="#ff8787" font-family="sans-serif">ĐẬP KÍNH THOÁT HIỂM</text>
      </svg>`;
    default:
      return `<svg viewBox="0 0 220 110" class="inspect-svg">
        <rect x="48" y="8" width="124" height="94" rx="4" fill="#cfc3a6" stroke="#493b2e" stroke-width="2"/>
        <line x1="64" y1="28" x2="156" y2="28" stroke="#614e3d" stroke-width="2"/>
        <line x1="64" y1="44" x2="148" y2="44" stroke="#614e3d" stroke-width="2"/>
        <line x1="64" y1="60" x2="152" y2="60" stroke="#7a1c1c" stroke-width="2.5"/>
        <line x1="64" y1="76" x2="132" y2="76" stroke="#614e3d" stroke-width="2"/>
      </svg>`;
  }
}

export class InspectUI {
  readonly element: HTMLElement;
  private badgeEl: HTMLElement;
  private titleEl: HTMLElement;
  private subEl: HTMLElement;
  private artEl: HTMLElement;
  private descEl: HTMLElement;
  private onClosedCallback: (() => void) | null = null;

  constructor(private onDismiss: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
    this.element.innerHTML = `
      <div class="modal-panel inspect-panel">
        <div class="modal-header">
          <div>
            <div class="inspect-badge" data-badge>VẬT PHẨM</div>
            <h2 data-title>Tên vật phẩm</h2>
          </div>
          <button class="modal-close" data-close aria-label="Đóng">✕</button>
        </div>
        <div class="inspect-sub" data-sub></div>
        <div class="inspect-art" data-art></div>
        <div class="inspect-desc" data-desc></div>
        <div class="modal-footer">
          <button class="btn btn-primary" data-close>Cất vào túi đồ</button>
        </div>
      </div>
    `;

    this.badgeEl = this.element.querySelector('[data-badge]') as HTMLElement;
    this.titleEl = this.element.querySelector('[data-title]') as HTMLElement;
    this.subEl = this.element.querySelector('[data-sub]') as HTMLElement;
    this.artEl = this.element.querySelector('[data-art]') as HTMLElement;
    this.descEl = this.element.querySelector('[data-desc]') as HTMLElement;

    this.element.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });
  }

  open(item: InventoryItem, onClosed?: () => void): void {
    this.onClosedCallback = onClosed ?? null;
    this.badgeEl.textContent =
      item.category === 'relic'
        ? `DI VẬT ${item.relicIndex ?? ''}/5`
        : item.category === 'note'
          ? 'GHI CHÚ / MANH MỐI'
          : 'VẬT PHẨM';
    this.badgeEl.classList.toggle('is-relic', item.category === 'relic');
    this.titleEl.textContent = item.name;
    this.subEl.textContent = `${item.subtitle} • Chương ${item.chapter}`;
    this.artEl.innerHTML = renderItemArtwork(item);
    this.descEl.textContent = item.description;
    this.element.classList.remove('hidden');
  }

  close(): void {
    if (this.element.classList.contains('hidden')) return;
    this.element.classList.add('hidden');
    const cb = this.onClosedCallback;
    this.onClosedCallback = null;
    this.onDismiss();
    cb?.();
  }
}
