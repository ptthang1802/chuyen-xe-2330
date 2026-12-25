import type {
  ChapterId,
  EndingId,
  GameSettings,
  MetaProgress,
  PhoneMessage,
  SaveData,
  StoryStepId
} from '../types/game';
import { CH1_INITIAL_MESSAGES, CHAPTER_TITLES } from '../story/StoryData';

const SAVE_KEY = 'chuyen_xe_2330_save_v1';
const SETTINGS_KEY = 'chuyen_xe_2330_settings_v1';
const META_KEY = 'chuyen_xe_2330_meta_v1';

const VALID_ENDINGS: EndingId[] = ['true', 'normal', 'bad'];
const CH4_CH5_ITEM_IDS = [
  'relic_letter',
  'relic_pocket_watch',
  'note_old_newspaper',
  'item_emergency_hammer'
];

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'medium',
  sensitivity: 1.0,
  masterVolume: 0.85,
  showFps: false,
  busMoving: false
};

const VALID_STEPS: StoryStepId[] = [
  'ch1_talk_conductor',
  'ch1_find_b08',
  'ch1_stow_bag',
  'ch1_sleep_b08',
  'ch2_read_phone',
  'ch2_find_knock',
  'ch2_solve_suitcase',
  'ch2_bridge_blackout',
  'ch2_berth13_event',
  'ch3_arrival',
  'ch3_find_driver',
  'ch3_flip_breaker',
  'ch3_search_restroom',
  'ch3_unlock_staff',
  'ch3_escape_bus',
  'ch4_ready',
  'ch4_search_relics',
  'ch4_unlock_cockpit',
  'ch5_climax',
  'ending_complete'
];

export function createEmptySave(): SaveData {
  return {
    chapter: 1,
    storyStep: 'ch1_talk_conductor',
    checkpointId: 'ch1_boarding',
    chapterTitle: CHAPTER_TITLES[1],
    clockText: '23:30',
    caughtCount: 0,
    collectedItemIds: ['item_ticket'],
    phoneMessages: CH1_INITIAL_MESSAGES.map((m) => ({ ...m })),
    flags: {},
    playTimeSec: 0,
    updatedAt: Date.now()
  };
}

class SaveSystemImpl {
  private cachedSave: SaveData | null = null;

  loadSettings(): GameSettings {
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      const quality =
        parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
          ? parsed.quality
          : DEFAULT_SETTINGS.quality;
      const sensitivity =
        typeof parsed.sensitivity === 'number' && Number.isFinite(parsed.sensitivity)
          ? Math.min(2.5, Math.max(0.35, parsed.sensitivity))
          : DEFAULT_SETTINGS.sensitivity;
      const masterVolume =
        typeof parsed.masterVolume === 'number' && Number.isFinite(parsed.masterVolume)
          ? Math.min(1.0, Math.max(0, parsed.masterVolume))
          : DEFAULT_SETTINGS.masterVolume;
      return {
        quality,
        sensitivity,
        masterVolume,
        showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : DEFAULT_SETTINGS.showFps,
        busMoving: typeof parsed.busMoving === 'boolean' ? parsed.busMoving : DEFAULT_SETTINGS.busMoving
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings(settings: GameSettings): void {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  hasSave(): boolean {
    return this.loadSave() !== null;
  }

  loadSave(): SaveData | null {
    if (this.cachedSave) return this.cachedSave;
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (!parsed || typeof parsed.chapter !== 'number') return null;
      const validChapter = Math.min(5, Math.max(1, Math.round(parsed.chapter))) as ChapterId;
      const storyStep: StoryStepId =
        parsed.storyStep && VALID_STEPS.includes(parsed.storyStep)
          ? parsed.storyStep
          : validChapter >= 3
            ? 'ch3_arrival'
            : validChapter === 2
              ? 'ch2_read_phone'
              : 'ch1_talk_conductor';

      const collected = Array.isArray(parsed.collectedItemIds)
        ? parsed.collectedItemIds.filter((id): id is string => typeof id === 'string')
        : ['item_ticket'];

      const messages: PhoneMessage[] = Array.isArray(parsed.phoneMessages)
        ? parsed.phoneMessages
            .filter((m): m is PhoneMessage => Boolean(m && typeof m.id === 'string' && typeof m.body === 'string'))
            .map((m) => ({ ...m }))
        : CH1_INITIAL_MESSAGES.map((m) => ({ ...m }));

      this.cachedSave = {
        chapter: validChapter,
        storyStep,
        checkpointId: typeof parsed.checkpointId === 'string' ? parsed.checkpointId : 'ch1_boarding',
        chapterTitle:
          typeof parsed.chapterTitle === 'string' ? parsed.chapterTitle : CHAPTER_TITLES[validChapter],
        clockText:
          typeof parsed.clockText === 'string'
            ? parsed.clockText
            : validChapter >= 4
              ? '02:47'
              : validChapter === 3
                ? '02:15'
                : validChapter === 2
                  ? '01:12'
                  : '23:30',
        caughtCount:
          typeof parsed.caughtCount === 'number' && Number.isFinite(parsed.caughtCount)
            ? Math.max(0, Math.round(parsed.caughtCount))
            : 0,
        collectedItemIds: Array.from(new Set(collected)),
        phoneMessages: messages,
        flags:
          parsed.flags && typeof parsed.flags === 'object' ? { ...(parsed.flags as Record<string, boolean>) } : {},
        playTimeSec:
          typeof parsed.playTimeSec === 'number' && Number.isFinite(parsed.playTimeSec)
            ? Math.max(0, parsed.playTimeSec)
            : 0,
        ch4BaselineItemIds: Array.isArray(parsed.ch4BaselineItemIds)
          ? parsed.ch4BaselineItemIds.filter((id): id is string => typeof id === 'string')
          : undefined,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now()
      };
      return this.cachedSave;
    } catch {
      return null;
    }
  }

  saveCheckpoint(partial: Partial<SaveData> = {}): SaveData {
    const base = this.cachedSave ?? this.loadSave() ?? createEmptySave();
    const updated: SaveData = {
      ...base,
      ...partial,
      collectedItemIds: partial.collectedItemIds
        ? Array.from(new Set(partial.collectedItemIds))
        : Array.from(new Set(base.collectedItemIds)),
      phoneMessages: partial.phoneMessages
        ? partial.phoneMessages.map((m) => ({ ...m }))
        : base.phoneMessages.map((m) => ({ ...m })),
      flags: partial.flags ? { ...base.flags, ...partial.flags } : { ...base.flags },
      playTimeSec:
        typeof partial.playTimeSec === 'number' && Number.isFinite(partial.playTimeSec)
          ? Math.max(0, partial.playTimeSec)
          : base.playTimeSec,
      ch4BaselineItemIds: partial.ch4BaselineItemIds
        ? Array.from(new Set(partial.ch4BaselineItemIds))
        : base.ch4BaselineItemIds
          ? [...base.ch4BaselineItemIds]
          : undefined,
      updatedAt: Date.now()
    };
    this.cachedSave = updated;
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage failures
    }
    return updated;
  }

  createNewGameSave(): SaveData {
    const fresh = createEmptySave();
    this.cachedSave = fresh;
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore storage failures
    }
    return fresh;
  }

  addCollectedItem(itemId: string): SaveData {
    const current = this.cachedSave ?? this.loadSave() ?? createEmptySave();
    const nextItems = Array.from(new Set([...current.collectedItemIds, itemId]));
    return this.saveCheckpoint({ collectedItemIds: nextItems });
  }

  hasCollectedItem(itemId: string): boolean {
    const current = this.cachedSave ?? this.loadSave();
    return current ? current.collectedItemIds.includes(itemId) : false;
  }

  incrementCaughtCount(): number {
    const current = this.cachedSave ?? this.loadSave() ?? createEmptySave();
    const next = current.caughtCount + 1;
    this.saveCheckpoint({ caughtCount: next });
    return next;
  }

  savePhoneMessages(messages: PhoneMessage[]): SaveData {
    return this.saveCheckpoint({ phoneMessages: messages });
  }

  setFlag(key: string, value: boolean): SaveData {
    const current = this.cachedSave ?? this.loadSave() ?? createEmptySave();
    return this.saveCheckpoint({ flags: { ...current.flags, [key]: value } });
  }

  getFlag(key: string): boolean {
    const current = this.cachedSave ?? this.loadSave();
    return current ? Boolean(current.flags[key]) : false;
  }

  /** Persistent meta-progress stored separately so New Game keeps unlocked Endings. */
  loadMeta(): MetaProgress {
    try {
      const raw = window.localStorage.getItem(META_KEY);
      if (!raw) return { unlockedEndings: [] };
      const parsed = JSON.parse(raw) as Partial<MetaProgress>;
      const list = Array.isArray(parsed.unlockedEndings)
        ? parsed.unlockedEndings.filter((e): e is EndingId => VALID_ENDINGS.includes(e as EndingId))
        : [];
      return { unlockedEndings: Array.from(new Set(list)) };
    } catch {
      return { unlockedEndings: [] };
    }
  }

  getUnlockedEndings(): EndingId[] {
    return this.loadMeta().unlockedEndings;
  }

  unlockEnding(ending: EndingId): EndingId[] {
    const meta = this.loadMeta();
    const next = Array.from(new Set([...meta.unlockedEndings, ending]));
    try {
      window.localStorage.setItem(META_KEY, JSON.stringify({ unlockedEndings: next }));
    } catch {
      // Ignore storage quota errors
    }
    return next;
  }

  /** Rewinds cleanly to Chapter 4 start to hunt other endings while preserving earlier relics. */
  restoreChapter4Checkpoint(): SaveData {
    const current = this.cachedSave ?? this.loadSave() ?? createEmptySave();
    const baseline =
      current.ch4BaselineItemIds && current.ch4BaselineItemIds.length > 0
        ? current.ch4BaselineItemIds
        : current.collectedItemIds.filter((id) => !CH4_CH5_ITEM_IDS.includes(id));

    const nextFlags = { ...current.flags };
    delete nextFlags.ch4_cockpit_unlocked;
    delete nextFlags.ch5_watch_placed;
    delete nextFlags.ch5_window_shattered;

    return this.saveCheckpoint({
      chapter: 4,
      storyStep: 'ch4_search_relics',
      checkpointId: 'ch4_start',
      chapterTitle: CHAPTER_TITLES[4],
      clockText: '02:45',
      caughtCount: 0,
      collectedItemIds: Array.from(new Set(baseline)),
      flags: nextFlags,
      ch4BaselineItemIds: Array.from(new Set(baseline))
    });
  }
}

export const SaveSystem = new SaveSystemImpl();
