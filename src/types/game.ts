import type * as THREE from 'three';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type ChapterId = 1 | 2 | 3 | 4 | 5;

export type EndingId = 'true' | 'normal' | 'bad';

export type ActiveSceneId = 'bus' | 'rest_stop';

export type AIAlertState = 'idle' | 'patrol' | 'investigate' | 'chase';

export type AppMode =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'inventory'
  | 'phone'
  | 'inspect'
  | 'keypad'
  | 'cutscene'
  | 'ending';

export type StoryStepId =
  | 'ch1_talk_conductor'
  | 'ch1_find_b08'
  | 'ch1_stow_bag'
  | 'ch1_sleep_b08'
  | 'ch2_read_phone'
  | 'ch2_find_knock'
  | 'ch2_solve_suitcase'
  | 'ch2_bridge_blackout'
  | 'ch2_berth13_event'
  | 'ch3_arrival'
  | 'ch3_find_driver'
  | 'ch3_flip_breaker'
  | 'ch3_search_restroom'
  | 'ch3_unlock_staff'
  | 'ch3_escape_bus'
  | 'ch4_ready'
  | 'ch4_search_relics'
  | 'ch4_unlock_cockpit'
  | 'ch5_climax'
  | 'ending_complete';

export interface PhoneMessage {
  id: string;
  sender: string;
  time: string;
  title: string;
  body: string;
  unread: boolean;
}

export interface StealthSnapshot {
  hidden: boolean;
  hideLabel: string | null;
  aiState: AIAlertState;
}

export interface ClimaxCountdownSnapshot {
  active: boolean;
  secondsLeft: number;
  relicCount: number;
  hasHammer: boolean;
}

export interface MetaProgress {
  unlockedEndings: EndingId[];
}

export interface BridgeAlertSnapshot {
  active: boolean;
  secondsLeft: number;
  flashlightSafe: boolean;
  postureSafe: boolean;
}

export interface GameSettings {
  quality: GraphicsQuality;
  sensitivity: number;
  masterVolume: number;
  showFps: boolean;
  busMoving: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: 'item' | 'relic' | 'note';
  subtitle: string;
  description: string;
  chapter: ChapterId;
  icon:
    | 'ticket'
    | 'note'
    | 'keycard'
    | 'comb'
    | 'photo'
    | 'bag'
    | 'cap'
    | 'key'
    | 'ring'
    | 'book'
    | 'letter'
    | 'watch'
    | 'newspaper'
    | 'hammer';
  relicIndex?: number;
}

export interface SaveData {
  chapter: ChapterId;
  storyStep: StoryStepId;
  checkpointId: string;
  chapterTitle: string;
  clockText: string;
  caughtCount: number;
  collectedItemIds: string[];
  phoneMessages: PhoneMessage[];
  flags: Record<string, boolean>;
  playTimeSec: number;
  ch4BaselineItemIds?: string[];
  updatedAt: number;
}

export interface Interactable {
  id: string;
  mesh: THREE.Object3D;
  label: string;
  actionHint?: string;
  maxDistance?: number;
  enabled?: boolean;
  scene?: ActiveSceneId;
  onInteract: () => void;
}

export interface AssetRegistry {
  models: Record<string, string>;
  textures: Record<string, string>;
  audio: Record<string, string>;
}

export interface SubtitlePayload {
  speaker?: string;
  text: string;
  durationMs?: number;
  tone?: 'normal' | 'warning' | 'creepy' | 'system';
}

export interface HudSnapshot {
  stamina: number;
  battery: number;
  flashlightOn: boolean;
  crouching: boolean;
  sprinting: boolean;
  fps: number;
  showFps: boolean;
  busMoving: boolean;
  clockText: string;
  chapterLabel: string;
  objectiveText: string;
  activeTargetLabel: string | null;
  activeTargetHint: string | null;
  isTouchDevice: boolean;
  unreadPhoneCount: number;
  relicCount: number;
  bridgeAlert: BridgeAlertSnapshot | null;
  stealth: StealthSnapshot | null;
  climaxTimer: ClimaxCountdownSnapshot | null;
}
