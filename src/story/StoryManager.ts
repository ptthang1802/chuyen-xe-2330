import * as THREE from 'three';
import {
  CH1_INITIAL_MESSAGES,
  CH2_RULES_MESSAGE,
  CHAPTER_TITLES,
  COCKPIT_PASSCODE,
  ITEM_CATALOG,
  STEP_OBJECTIVES,
  SUITCASE_PASSCODE
} from './StoryData';
import { SaveSystem } from '../systems/SaveSystem';
import type {
  ActiveSceneId,
  BridgeAlertSnapshot,
  ChapterId,
  ClimaxCountdownSnapshot,
  EndingId,
  InventoryItem,
  PhoneMessage,
  StoryStepId,
  SubtitlePayload
} from '../types/game';
import type { SleeperBusScene } from '../scenes/SleeperBusScene';
import type { RestStopScene } from '../scenes/RestStopScene';
import type { ConductorAI } from '../systems/ConductorAI';
import type { AudioManager } from '../audio/AudioManager';

export interface StoryHost {
  showSubtitle: (payload: SubtitlePayload) => void;
  openInspect: (item: InventoryItem, onClosed?: () => void) => void;
  openPadlock: (code: string, clueCount: number) => void;
  openKeypad: (code: string, hasNewspaper: boolean) => void;
  disposeRestStop: () => void;
  setFlashlightOn: (on: boolean) => void;
  setCrouching: (crouching: boolean) => void;
  teleportPlayer: (x: number, z: number, yaw: number, pitch?: number) => void;
  getPlayerPosition: () => THREE.Vector3;
  triggerShake: (amount: number, tint: number) => void;
  triggerJumpscareFlash: (variant: 'bridge' | 'berth13' | 'conductor') => void;
  triggerWhiteFlash: (durationMs?: number) => void;
  setBlackoutOverlay: (visible: boolean) => void;
  showTransition: (kicker: string, title: string, subtitle: string) => void;
  hideTransition: () => void;
  setCutsceneMode: (active: boolean) => void;
  startEndingCutscene: (ending: EndingId, onDone: () => void) => void;
  showEndingSummary: (
    ending: EndingId,
    playTimeSec: number,
    relicCount: number,
    unlockedEndings: EndingId[]
  ) => void;
  showChapterComplete: (
    title: string,
    summary: string,
    primaryLabel: string,
    onPrimary: () => void,
    secondaryLabel: string,
    onSecondary: () => void
  ) => void;
  returnToMenu: () => void;
  switchActiveScene: (scene: ActiveSceneId) => void;
  getRestStopScene: () => RestStopScene;
  getConductorAI: () => ConductorAI;
  syncBusMovingSetting: (moving: boolean) => void;
}

const BRIDGE_DURATION_SEC = 10.0;
const BRIDGE_GRACE_SEC = 2.4;

export class StoryManager {
  private chapter: ChapterId = 1;
  private step: StoryStepId = 'ch1_talk_conductor';
  private clockText = '23:30';
  private caughtCount = 0;
  private messages: PhoneMessage[] = [];
  private activeScene: ActiveSceneId = 'bus';

  private knockTimer = 3.2;
  private slipperPlayed = false;
  private bridgeTimeLeft = 0;
  private bridgeGraceLeft = 0;
  private bridgeActive = false;
  private bridgeTriggerDelay = -1;
  private berth13WhisperPlayed = false;
  private arrivalTriggered = false;
  private climaxTimerActive = false;
  private climaxTimeLeft = 90.0;
  private climaxLastTickSec = 91;
  private climaxClockStage = '02:45';
  private endingTriggered = false;
  private pendingTimers: number[] = [];

  constructor(
    private busScene: SleeperBusScene,
    private audio: AudioManager,
    private host: StoryHost
  ) {}

  clearTimers(): void {
    for (const id of this.pendingTimers) window.clearTimeout(id);
    this.pendingTimers = [];
  }

  private schedule(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.pendingTimers = this.pendingTimers.filter((t) => t !== id);
      fn();
    }, ms);
    this.pendingTimers.push(id);
  }

  getActiveScene(): ActiveSceneId {
    return this.activeScene;
  }

  getChapter(): ChapterId {
    return this.chapter;
  }

  getChapterLabel(): string {
    return CHAPTER_TITLES[this.chapter];
  }

  getStep(): StoryStepId {
    return this.step;
  }

  getObjectiveText(): string {
    return STEP_OBJECTIVES[this.step];
  }

  getClockText(): string {
    return this.clockText;
  }

  getCarrierText(): string {
    return this.chapter >= 2 ? 'Không có dịch vụ' : '1 vạch yếu';
  }

  getCaughtCount(): number {
    return this.caughtCount;
  }

  getPhoneMessages(): PhoneMessage[] {
    return this.messages;
  }

  getUnreadCount(): number {
    return this.messages.filter((m) => m.unread).length;
  }

  getRelicCount(): number {
    const save = SaveSystem.loadSave();
    if (!save) return 0;
    return save.collectedItemIds.filter((id) => ITEM_CATALOG[id]?.category === 'relic').length;
  }

  getSuitcaseClueCount(): number {
    let n = 0;
    if (SaveSystem.hasCollectedItem('note_clue_a04')) n += 1;
    if (SaveSystem.hasCollectedItem('note_clue_rules')) n += 1;
    if (SaveSystem.hasCollectedItem('note_manifest_hint')) n += 1;
    return n;
  }

  getBridgeAlert(flashlightOn: boolean, crouching: boolean): BridgeAlertSnapshot | null {
    if (!this.bridgeActive) return null;
    return {
      active: true,
      secondsLeft: this.bridgeTimeLeft,
      flashlightSafe: !flashlightOn,
      postureSafe: crouching
    };
  }

  getClimaxCountdown(): ClimaxCountdownSnapshot | null {
    if (!this.climaxTimerActive) return null;
    return {
      active: true,
      secondsLeft: this.climaxTimeLeft,
      relicCount: this.getRelicCount(),
      hasHammer: SaveSystem.hasCollectedItem('item_emergency_hammer')
    };
  }

  startNewGame(): void {
    this.clearTimers();
    this.audio.setChaseMusicActive(false);
    this.audio.setRestroomBuzzActive(false);
    this.audio.setClimaxStormActive(false);
    const save = SaveSystem.createNewGameSave();
    this.chapter = 1;
    this.step = save.storyStep;
    this.clockText = '23:30';
    this.caughtCount = 0;
    this.messages = CH1_INITIAL_MESSAGES.map((m) => ({ ...m }));
    this.bridgeActive = false;
    this.bridgeTriggerDelay = -1;
    this.berth13WhisperPlayed = false;
    this.slipperPlayed = false;
    this.arrivalTriggered = false;
    this.climaxTimerActive = false;
    this.climaxTimeLeft = 90.0;
    this.endingTriggered = false;

    this.activeScene = 'bus';
    this.host.switchActiveScene('bus');
    this.busScene.setRoadsideCutsceneMode(false);
    this.busScene.setDawnProgress(0);
    this.busScene.setBadEndingLoopState(false, 0);
    this.busScene.setWindowShattered(false);
    this.busScene.setDashboardWatchPlaced(false);
    this.busScene.setClimaxMode(false);
    this.busScene.setChapter4PropsVisible(false);
    this.busScene.setCockpitDoorUnlocked(false);
    this.applySceneForCurrentState();
    this.host.teleportPlayer(0.18, 3.65, 0.35, -0.02);
    this.host.setCrouching(false);
    this.host.setFlashlightOn(false);

    this.host.showSubtitle({
      speaker: 'Bạn',
      text: 'Mưa lạnh quá... Lơ xe đang đứng phía trước chờ soát vé. Mau đưa vé rồi lên giường B08.',
      durationMs: 4800,
      tone: 'normal'
    });
  }

  resumeFromSave(): void {
    this.clearTimers();
    this.audio.setChaseMusicActive(false);
    this.audio.setRestroomBuzzActive(false);
    this.audio.setClimaxStormActive(false);
    const save = SaveSystem.loadSave();
    if (!save) {
      this.startNewGame();
      return;
    }

    this.chapter = save.chapter;
    this.step = save.storyStep;
    this.clockText = save.clockText;
    this.caughtCount = save.caughtCount;
    this.messages = save.phoneMessages.map((m) => ({ ...m }));
    this.bridgeActive = false;
    this.bridgeTriggerDelay = -1;
    this.berth13WhisperPlayed = this.step === 'ch2_berth13_event' || this.chapter >= 3;
    this.arrivalTriggered = this.chapter >= 3;
    this.slipperPlayed = this.chapter >= 3;
    this.climaxTimerActive = false;
    this.endingTriggered = false;

    this.busScene.setRoadsideCutsceneMode(false);
    this.busScene.setDawnProgress(0);
    this.busScene.setBadEndingLoopState(false, 0);
    this.busScene.setWindowShattered(false);
    this.busScene.setDashboardWatchPlaced(false);

    if (this.chapter === 1 || this.chapter === 2) {
      this.activeScene = 'bus';
      this.host.switchActiveScene('bus');
      this.busScene.setClimaxMode(false);
      this.busScene.setChapter4PropsVisible(false);
      this.busScene.setCockpitDoorUnlocked(false);
      this.applySceneForCurrentState();

      if (this.chapter === 1) {
        this.host.teleportPlayer(0.18, 3.65, 0.35, -0.02);
        this.host.showSubtitle({
          speaker: 'Hệ thống',
          text: 'Tiếp tục Chương 1 – Bến Xe 23:30.',
          durationMs: 3200,
          tone: 'system'
        });
      } else {
        this.host.teleportPlayer(0.05, 1.85, 0.0, 0.02);
        if (this.step === 'ch2_bridge_blackout') {
          this.step = 'ch2_berth13_event';
          this.saveState();
        }
        this.host.showSubtitle({
          speaker: 'Hệ thống',
          text: 'Tiếp tục Chương 2 – Khoang giường nằm 01:12 AM.',
          durationMs: 3200,
          tone: 'system'
        });
      }
    } else if (this.chapter === 3) {
      this.enterRestStopScene(false);
    } else if (this.chapter === 4 || this.chapter === 5) {
      if (this.step === 'ending_complete') {
        this.replayFromChapter4();
        return;
      }
      this.enterChapter4(false, this.chapter === 5 || SaveSystem.getFlag('ch4_cockpit_unlocked'));
    }
  }

  private applySceneForCurrentState(): void {
    this.busScene.syncCollectedItems();
    this.busScene.setCabinBlackout(false);

    if (this.chapter === 1) {
      this.host.syncBusMovingSetting(false);
      this.busScene.setBusClock('23:30', 'BẾN XE • CHỜ XUẤT BẾN');
      this.busScene.setConductorVisible(true);
      this.busScene.setB08Beacon(this.step === 'ch1_find_b08' || this.step === 'ch1_stow_bag');
      this.busScene.setBackpackStowed(this.step === 'ch1_sleep_b08');
      this.busScene.setSuitcaseVisible(false);
      this.busScene.setChapter2CluesVisible(false);
      this.busScene.setEntryDoorOpen(false);
      this.audio.setBoleroMode('normal');
    } else if (this.chapter === 2) {
      this.host.syncBusMovingSetting(true);
      this.busScene.setBusClock('01:12', 'QUỐC LỘ ĐÊM • ---');
      this.busScene.setConductorVisible(false);
      this.busScene.setB08Beacon(false);
      this.busScene.setBackpackStowed(true);
      this.busScene.setCurtainOpen('curtain_b08', true);
      this.busScene.setSuitcaseVisible(true);
      this.busScene.setSuitcaseUnlocked(SaveSystem.hasCollectedItem('item_staff_keycard'));
      this.busScene.setChapter2CluesVisible(true);
      this.busScene.setEntryDoorOpen(false);
      this.audio.setBoleroMode('eerie');
    } else {
      this.host.syncBusMovingSetting(false);
      this.busScene.setBusClock(this.clockText, this.chapter >= 4 ? 'ĐÈO SƯƠNG MÙ' : 'TRẠM DỪNG CHÂN KM 47');
      this.busScene.setConductorVisible(false);
      this.busScene.setB08Beacon(false);
      this.busScene.setBackpackStowed(true);
      this.busScene.setSuitcaseVisible(true);
      this.busScene.setSuitcaseUnlocked(true);
      this.busScene.setChapter2CluesVisible(false);
      this.busScene.setEntryDoorOpen(this.chapter === 3);
      this.audio.setBoleroMode('off');
    }
  }

  private enterRestStopScene(withTransition: boolean): void {
    const setup = () => {
      this.chapter = 3;
      this.clockText = '02:15';
      this.activeScene = 'rest_stop';
      this.host.switchActiveScene('rest_stop');
      this.host.syncBusMovingSetting(false);
      this.audio.setBoleroMode('off');

      const restStop = this.host.getRestStopScene();
      const ai = this.host.getConductorAI();

      // Sync collected items & doors from save
      if (SaveSystem.hasCollectedItem('note_breaker_hint')) restStop.setQuestItemCollected('ch3_driver_cap');
      if (SaveSystem.hasCollectedItem('item_staff_room_key')) restStop.setQuestItemCollected('ch3_staff_key');
      if (SaveSystem.hasCollectedItem('relic_silver_ring')) restStop.setQuestItemCollected('ch3_silver_ring');
      if (SaveSystem.hasCollectedItem('note_night_logbook')) restStop.setQuestItemCollected('ch3_night_logbook');
      if (SaveSystem.hasCollectedItem('item_engine_key')) restStop.setQuestItemCollected('ch3_engine_key');

      const powerOn = SaveSystem.getFlag('ch3_power_restored');
      restStop.setPowerRestored(powerOn);
      this.audio.setRestroomBuzzActive(powerOn, { x: 5.5, y: 2.5, z: -5.5 });

      if (SaveSystem.getFlag('ch3_staff_unlocked')) {
        restStop.unlockStaffDoor();
      }

      if (this.step === 'ch3_arrival' || !this.step.startsWith('ch3_')) {
        this.step = 'ch3_find_driver';
      }
      this.saveState(this.step);

      // Spawn directly outside the front passenger door looking straight north into the misty lot
      this.host.teleportPlayer(3.2, 9.1, 0.0, 0.02);
      this.host.setCrouching(false);
      this.host.setFlashlightOn(false);

      ai.setActive(true);
      ai.resetForRestStop(true);

      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Mưa lạnh quá... Bác tài đâu rồi? Cẩn thận có ánh đèn đỏ đang quét phía sau quầy nước!',
        durationMs: 5200,
        tone: 'creepy'
      });
    };

    if (!withTransition) {
      setup();
      return;
    }

    this.host.setCutsceneMode(true);
    this.host.showTransition(
      'CHƯƠNG 3',
      'TRẠM DỪNG CHÂN 02:15 AM',
      'Bước xuống khỏi bậc xe. Mưa lạnh quất vào mặt giữa bãi đậu xe bỏ hoang...'
    );
    this.audio.playFootstep('wet_tile', false);
    this.schedule(1800, () => {
      setup();
      this.host.hideTransition();
      this.host.setCutsceneMode(false);
    });
  }

  private saveState(checkpointId?: string): void {
    SaveSystem.saveCheckpoint({
      chapter: this.chapter,
      storyStep: this.step,
      checkpointId: checkpointId ?? this.step,
      chapterTitle: CHAPTER_TITLES[this.chapter],
      clockText: this.clockText,
      caughtCount: this.caughtCount,
      phoneMessages: this.messages
    });
  }

  onPhoneMessagesRead(): void {
    let changed = false;
    for (const m of this.messages) {
      if (m.unread) {
        m.unread = false;
        changed = true;
      }
    }
    if (changed) {
      SaveSystem.savePhoneMessages(this.messages);
    }
    if (this.step === 'ch2_read_phone') {
      this.step = 'ch2_find_knock';
      this.knockTimer = 1.4;
      this.saveState();
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Không có sóng mà vẫn nhận được tin nhắn ẩn danh... Khoan đã, có tiếng gõ phát ra từ cuối xe!',
        durationMs: 4600,
        tone: 'warning'
      });
    }
  }

  handleStoryInteract(id: string): void {
    switch (id) {
      // Chapter 1 & 2 (bus interior)
      case 'npc_conductor':
        this.interactConductor();
        break;
      case 'berth_b08':
        this.interactBerthB08();
        break;
      case 'curtain_b08':
        this.interactCurtainB08();
        break;
      case 'note_bus_leaflet':
        this.audio.playPickup();
        SaveSystem.addCollectedItem('note_bus_leaflet');
        this.host.openInspect(ITEM_CATALOG.note_bus_leaflet);
        break;
      case 'clue_ticket_a04':
        this.audio.playPickup();
        SaveSystem.addCollectedItem('note_clue_a04');
        this.busScene.hideClueMesh('clue_ticket_a04');
        this.host.openInspect(ITEM_CATALOG.note_clue_a04);
        break;
      case 'rules_sign_front':
      case 'clue_note_b07':
        this.audio.playPickup();
        SaveSystem.addCollectedItem('note_clue_rules');
        this.busScene.hideClueMesh('clue_note_b07');
        this.host.openInspect(ITEM_CATALOG.note_clue_rules);
        break;
      case 'prop_bag_a03':
        this.audio.playPickup();
        if (!SaveSystem.hasCollectedItem('note_manifest_hint')) {
          SaveSystem.addCollectedItem('note_manifest_hint');
          this.busScene.hideClueMesh('note_manifest_hint');
          this.host.openInspect(ITEM_CATALOG.note_manifest_hint);
        } else {
          this.host.showSubtitle({
            speaker: 'Bạn',
            text: 'Chiếc túi chỉ còn mùi ẩm mốc. Manh mối số cuối [2] đã lưu trong Nhật ký.',
            durationMs: 3600,
            tone: 'normal'
          });
        }
        break;
      case 'ch2_suitcase':
        this.interactSuitcase();
        break;
      case 'curtain_13':
        this.interactCurtain13();
        break;
      case 'bus_exit_to_reststop':
        this.enterRestStopScene(true);
        break;

      // Chapter 3 (outdoor rest stop)
      case 'ch3_driver_cap':
        this.interactDriverCap();
        break;
      case 'ch3_breaker_box':
        this.interactBreakerBox();
        break;
      case 'ch3_staff_key':
        this.interactStaffKey();
        break;
      case 'ch3_silver_ring':
        this.interactSilverRing();
        break;
      case 'ch3_staff_door':
        this.interactStaffDoor();
        break;
      case 'ch3_night_logbook':
        this.interactNightLogbook();
        break;
      case 'ch3_engine_key':
        this.interactEngineKey();
        break;
      case 'rest_bus_door':
        this.interactRestBusDoor();
        break;

      // Chapter 4 & 5 (climax speeding bus & cockpit)
      case 'ch4_relic_letter':
        this.interactRelicLetter();
        break;
      case 'ch4_relic_watch':
        this.interactRelicWatch();
        break;
      case 'ch4_old_newspaper':
        this.interactOldNewspaper();
        break;
      case 'cockpit_keypad':
      case 'cockpit_door':
        this.interactCockpitDoorOrKeypad();
        break;
      case 'emergency_hammer':
        this.interactEmergencyHammer();
        break;
      case 'emergency_exit_window':
        this.interactEmergencyExitWindow();
        break;
      case 'cockpit_dashboard_slot':
        this.interactDashboardWatchSlot();
        break;
    }
  }

  private interactConductor(): void {
    if (this.chapter !== 1) return;
    if (this.step === 'ch1_talk_conductor') {
      this.step = 'ch1_find_b08';
      this.busScene.setB08Beacon(true);
      this.saveState('ch1_ticket_checked');
      this.audio.playPickup();
      this.host.showSubtitle({
        speaker: 'Lơ xe',
        text: 'Vé giường B08 tầng trên... Lên giường nằm im, nửa đêm có ai gọi cũng đừng vén rèm giường người khác.',
        durationMs: 5600,
        tone: 'creepy'
      });
    } else {
      this.host.showSubtitle({
        speaker: 'Lơ xe',
        text: 'Giường B08 ở tầng trên, có đèn đọc sách đang sáng mờ. Lên cất đồ đi em, sắp chạy rồi.',
        durationMs: 3800,
        tone: 'normal'
      });
    }
  }

  private interactBerthB08(): void {
    if (this.chapter === 1 && this.step === 'ch1_talk_conductor') {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Nên nói chuyện và đưa vé cho lơ xe ở đầu xe trước khi nhận giường.',
        durationMs: 3500,
        tone: 'warning'
      });
      return;
    }

    if (this.chapter === 1 && (this.step === 'ch1_find_b08' || this.step === 'ch1_stow_bag')) {
      this.busScene.setBackpackStowed(true);
      SaveSystem.addCollectedItem('item_ticket_smudged');
      this.audio.playPickup();
      this.step = 'ch1_sleep_b08';
      this.saveState('ch1_bag_stowed');
      this.host.openInspect(ITEM_CATALOG.item_ticket_smudged, () => {
        this.host.showSubtitle({
          speaker: 'Bạn',
          text: 'Lạ thật... tên bến quê trên vé nhòe hết rồi. Thôi kệ, kéo rèm giường B08 nằm nghỉ chút.',
          durationMs: 4600,
          tone: 'creepy'
        });
      });
      return;
    }

    this.host.showSubtitle({
      speaker: 'Bạn',
      text: 'Giường B08 tầng trên của mình. Nệm da lạnh ngắt như vừa có ai ngồi đây trước đó.',
      durationMs: 3800,
      tone: 'normal'
    });
  }

  private interactCurtainB08(): void {
    if (this.chapter !== 1) return;
    if (this.step === 'ch1_sleep_b08') {
      this.beginChapter2Transition();
    } else if (this.step === 'ch1_find_b08' || this.step === 'ch1_stow_bag') {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Cất balo lên giường B08 và xem lại vé xe trước khi kéo rèm đi ngủ.',
        durationMs: 3500,
        tone: 'normal'
      });
    }
  }

  private beginChapter2Transition(): void {
    this.host.setCutsceneMode(true);
    this.host.showTransition(
      'CHƯƠNG 2',
      'NỘI QUY KHOANG GIƯỜNG NẰM',
      'Cửa xe đóng sầm lại. Động cơ rồ ga lao vào màn mưa đêm...'
    );
    this.audio.playDoorSlam();
    this.schedule(700, () => {
      this.audio.playEngineRev();
      this.host.syncBusMovingSetting(true);
    });
    this.schedule(3600, () => {
      this.chapter = 2;
      this.step = 'ch2_read_phone';
      this.clockText = '01:12';
      if (!this.messages.some((m) => m.id === CH2_RULES_MESSAGE.id)) {
        this.messages.push({ ...CH2_RULES_MESSAGE, unread: true });
      }
      this.applySceneForCurrentState();
      this.host.teleportPlayer(0.06, 1.85, 0.0, 0.03);
      this.saveState('ch2_woke_up');
      this.host.hideTransition();
      this.host.setCutsceneMode(false);
      this.audio.playPhoneBuzz();
      this.host.showSubtitle({
        speaker: 'Điện thoại rung (01:12 AM)',
        text: 'Có tin nhắn ẩn danh mới! Nhấn nút Điện thoại [P] để đọc ngay 4 điều Nội quy.',
        durationMs: 5500,
        tone: 'warning'
      });
    });
  }

  private interactSuitcase(): void {
    if (this.chapter < 2) return;
    if (SaveSystem.hasCollectedItem('item_staff_keycard')) {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Chiếc vali rỗng. Thẻ từ nhân viên và 2 di vật đã nằm gọn trong túi đồ.',
        durationMs: 3500,
        tone: 'normal'
      });
      return;
    }

    if (this.step === 'ch2_read_phone') {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Tiếng gõ phát ra từ chiếc vali này! Nên mở Điện thoại [P] đọc tin nhắn nội quy trước.',
        durationMs: 3800,
        tone: 'warning'
      });
      return;
    }

    if (this.step === 'ch2_find_knock') {
      this.step = 'ch2_solve_suitcase';
      this.saveState();
    }

    this.host.openPadlock(SUITCASE_PASSCODE, this.getSuitcaseClueCount());
  }

  onSuitcaseUnlocked(): void {
    this.audio.playPadlockClick(true);
    this.busScene.setSuitcaseUnlocked(true);
    SaveSystem.addCollectedItem('item_staff_keycard');
    SaveSystem.addCollectedItem('relic_comb');
    SaveSystem.addCollectedItem('relic_photo');
    this.bridgeTriggerDelay = 2.6;
    this.saveState('ch2_suitcase_opened');

    this.host.openInspect(ITEM_CATALOG.item_staff_keycard, () => {
      this.host.openInspect(ITEM_CATALOG.relic_comb, () => {
        this.host.openInspect(ITEM_CATALOG.relic_photo, () => {
          this.host.showSubtitle({
            speaker: 'Bạn',
            text: 'Đã lấy Thẻ từ nhân viên và 2 di vật đầu tiên! Khoan... xe sắp đi qua cầu sắt phía trước!',
            durationMs: 4600,
            tone: 'warning'
          });
        });
      });
    });
  }

  private startBridgeBlackout(): void {
    this.step = 'ch2_bridge_blackout';
    this.bridgeActive = true;
    this.bridgeTimeLeft = BRIDGE_DURATION_SEC;
    this.bridgeGraceLeft = BRIDGE_GRACE_SEC;
    this.busScene.setCabinBlackout(true);
    this.audio.setBoleroMode('off');
    this.audio.playPowerClick(false);
    this.audio.playBridgeRumble(BRIDGE_DURATION_SEC);
    this.host.triggerShake(0.06, 0.72);
    this.host.showSubtitle({
      speaker: 'Cảnh báo sinh tồn',
      text: 'ĐÈN TRẦN TẮT PHỤT! Nhớ điều 2: Tắt ngay đèn pin [F] và ngồi im [C] cho đến khi đèn sáng lại!',
      durationMs: 5200,
      tone: 'creepy'
    });
  }

  private finishBridgeBlackout(): void {
    this.bridgeActive = false;
    this.step = 'ch2_berth13_event';
    this.busScene.setCabinBlackout(false);
    this.audio.playPowerClick(true);
    this.audio.setBoleroMode('eerie');
    this.saveState('ch2_after_bridge');
    this.host.showSubtitle({
      speaker: 'Bạn',
      text: 'Qua khỏi cầu rồi... Đèn sáng lại rồi. Mau quay về phía đầu xe, đừng nhìn lại phía giường 13!',
      durationMs: 4800,
      tone: 'normal'
    });
  }

  private triggerRuleViolationJumpscare(variant: 'bridge' | 'berth13', message: string): void {
    this.caughtCount = SaveSystem.incrementCaughtCount();
    this.audio.playJumpscare(0.9);
    this.host.triggerJumpscareFlash(variant);
    this.host.triggerShake(0.14, 1.0);

    if (variant === 'bridge') {
      this.host.setFlashlightOn(false);
      this.host.setCrouching(true);
      this.bridgeGraceLeft = 2.0;
      this.host.showSubtitle({
        speaker: `Bị phát hiện! (${this.caughtCount}/3)`,
        text: message,
        durationMs: 4800,
        tone: 'creepy'
      });
    } else {
      this.busScene.triggerBerth13Apparition(1.8);
      this.host.showSubtitle({
        speaker: `Vi phạm nội quy! (${this.caughtCount}/3)`,
        text: message,
        durationMs: 5000,
        tone: 'creepy'
      });
    }
  }

  private interactCurtain13(): void {
    if (this.chapter === 1) {
      this.audio.playEerieWhisper();
      this.host.triggerShake(0.06, 0.75);
      this.host.showSubtitle({
        speaker: '???',
        text: 'Tấm rèm giường 13 bị khâu chặt từ bên trong... Có ai đó đang nhìn thẳng qua khe vải.',
        durationMs: 4200,
        tone: 'creepy'
      });
      return;
    }

    this.triggerRuleViolationJumpscare(
      'berth13',
      'Một khuôn mặt trắng bệch không mắt lao ra từ khe rèm giường 13! "ĐÃ DẶN ĐỪNG MỞ RỒI MÀ..."'
    );
    if (this.step === 'ch2_berth13_event' && !this.arrivalTriggered) {
      this.schedule(2400, () => this.triggerChapter2Ending());
    }
  }

  private triggerChapter2Ending(): void {
    if (this.arrivalTriggered) return;
    this.arrivalTriggered = true;
    this.bridgeActive = false;

    this.host.setCutsceneMode(true);
    this.audio.setBoleroMode('off');
    this.audio.playBrakeScreech();
    this.host.triggerShake(0.09, 0.65);

    this.schedule(1700, () => {
      this.host.syncBusMovingSetting(false);
      this.busScene.setEntryDoorOpen(true);
      this.clockText = '02:15';
      this.busScene.setBusClock('02:15', 'TRẠM DỪNG CHÂN KM 47');
      this.chapter = 3;
      this.step = 'ch3_arrival';
      this.saveState('ch3_arrival');

      this.host.showTransition(
        'HẾT CHƯƠNG 2',
        '02:15 AM — TRẠM DỪNG CHÂN BỎ HOANG',
        'Tiếng phanh rít dài, cửa xe tự động mở ra đón làn gió mưa lạnh buốt...'
      );

      this.schedule(3200, () => {
        this.host.hideTransition();
        this.host.setCutsceneMode(false);
        this.host.showChapterComplete(
          'Hoàn thành Chương 2 — 02:15 AM',
          `Đã tự động lưu Checkpoint Chương 3 (02:15 AM) vào localStorage.\n\n` +
            `• Di vật đã thu thập: ${this.getRelicCount()} / 5\n` +
            `• Vật phẩm chìa khóa: Thẻ từ khoang nhân viên\n` +
            `• Số lần bị phát hiện / vi phạm: ${this.caughtCount}\n\n` +
            `Cửa trước xe đã mở — Trạm Dừng Chân 02:15 AM đang chờ ngoài trời mưa.`,
          'Bước xuống Trạm Dừng Chân (Chương 3)',
          () => this.enterRestStopScene(true),
          'Về Menu chính',
          () => this.host.returnToMenu()
        );
      });
    });
  }

  // ============ CHAPTER 3 INTERACTABLES ============
  private interactDriverCap(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('note_breaker_hint');
    this.host.getRestStopScene().setQuestItemCollected('ch3_driver_cap');
    if (this.step === 'ch3_find_driver') {
      this.step = 'ch3_flip_breaker';
    }
    this.saveState('ch3_found_cap');
    this.host.openInspect(ITEM_CATALOG.note_breaker_hint, () => {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Hộp cầu dao nằm ở bức tường SAU trạm! Tránh ánh đèn đỏ rồi lách ra sau gạt điện lên.',
        durationMs: 4800,
        tone: 'warning'
      });
    });
  }

  private interactBreakerBox(): void {
    this.audio.playBreakerClack();
    this.host.getRestStopScene().setPowerRestored(true);
    this.audio.setRestroomBuzzActive(true, { x: 5.5, y: 2.5, z: -5.5 });
    SaveSystem.setFlag('ch3_power_restored', true);

    if (this.step === 'ch3_find_driver' || this.step === 'ch3_flip_breaker') {
      this.step = 'ch3_search_restroom';
    }
    this.saveState('ch3_breaker_on');

    // Noise attracts Lơ Xe Không Mặt to inspect rear alley so player can slip into the restroom
    this.host.getConductorAI().attractTo(-1.5, -10.8);
    this.audio.playEntityGrowl({ x: -1.5, y: 1.6, z: -10.8 }, false);

    this.host.showSubtitle({
      speaker: 'Cầu dao đã bật',
      text: 'Đèn tuýp nhà vệ sinh sáng rồi — nhưng tiếng động vừa kéo "nó" lại phía sau trạm! Mau lách vào khu WC!',
      durationMs: 5200,
      tone: 'warning'
    });
  }

  private interactStaffKey(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('item_staff_room_key');
    this.host.getRestStopScene().setQuestItemCollected('ch3_staff_key');
    if (this.step === 'ch3_search_restroom' || this.step === 'ch3_flip_breaker') {
      this.step = 'ch3_unlock_staff';
    }
    this.saveState('ch3_got_staff_key');
    this.host.openInspect(ITEM_CATALOG.item_staff_room_key, () => {
      const hasRing = SaveSystem.hasCollectedItem('relic_silver_ring');
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: hasRing
          ? 'Đã có chìa khóa! Quay lại mở Phòng nhân viên cạnh quầy nước.'
          : 'Lấy được chìa khóa phòng nhân viên! Bên mép bồn rửa còn chiếc nhẫn bạc (Di vật 3/5) đang ánh lên...',
        durationMs: 4600,
        tone: 'normal'
      });
    });
  }

  private interactSilverRing(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('relic_silver_ring');
    this.host.getRestStopScene().setQuestItemCollected('ch3_silver_ring');
    this.saveState();
    this.host.openInspect(ITEM_CATALOG.relic_silver_ring);
  }

  private interactStaffDoor(): void {
    const restStop = this.host.getRestStopScene();
    if (restStop.isStaffDoorUnlocked()) return;

    if (!SaveSystem.hasCollectedItem('item_staff_room_key')) {
      this.audio.playLockedRattle();
      this.host.showSubtitle({
        speaker: 'Cửa phòng nhân viên',
        text: 'Cửa khóa chặt. Cần tìm Chìa khóa phòng nhân viên ở gần bồn rửa mặt trong khu WC.',
        durationMs: 4200,
        tone: 'warning'
      });
      return;
    }

    restStop.unlockStaffDoor();
    SaveSystem.setFlag('ch3_staff_unlocked', true);
    this.host.showSubtitle({
      speaker: 'Bạn',
      text: 'Mở được rồi! Mau vào trong tìm Sổ trực đêm và Chìa khóa dự phòng khoang máy.',
      durationMs: 4200,
      tone: 'normal'
    });
  }

  private interactNightLogbook(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('note_night_logbook');
    this.host.getRestStopScene().setQuestItemCollected('ch3_night_logbook');
    this.saveState();
    this.host.openInspect(ITEM_CATALOG.note_night_logbook);
  }

  private interactEngineKey(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('item_engine_key');
    this.host.getRestStopScene().setQuestItemCollected('ch3_engine_key');
    this.step = 'ch3_escape_bus';
    this.saveState('ch3_escape_bus');

    this.host.openInspect(ITEM_CATALOG.item_engine_key, () => {
      const playerPos = this.host.getPlayerPosition();
      const ai = this.host.getConductorAI();
      this.audio.playEntityGrowl(ai.getPosition(), true);
      this.audio.setChaseMusicActive(true);
      this.host.triggerShake(0.11, 0.9);
      ai.triggerScriptedChase(playerPos);
      this.host.showSubtitle({
        speaker: 'BÁO ĐỘNG!',
        text: 'LƠ XE KHÔNG MẶT ĐANG LAO TỚI! Chạy ngay về cửa xe khách phía bãi đậu (có ánh đèn pha) và đóng cửa!',
        durationMs: 5600,
        tone: 'creepy'
      });
    });
  }

  private interactRestBusDoor(): void {
    if (!SaveSystem.hasCollectedItem('item_engine_key')) {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Không thể khởi động xe nếu chưa lấy Chìa khóa dự phòng khoang máy trong Phòng nhân viên!',
        durationMs: 4200,
        tone: 'warning'
      });
      return;
    }

    // Complete Chapter 3 & save Checkpoint Chapter 4 + dispose RestStop VRAM
    this.host.setCutsceneMode(true);
    this.audio.setChaseMusicActive(false);
    this.audio.setRestroomBuzzActive(false);
    this.audio.playDoorSlam();
    this.host.getConductorAI().setActive(false);

    const saveBefore = SaveSystem.loadSave();
    const baselineIds = saveBefore ? [...saveBefore.collectedItemIds] : [];
    this.chapter = 4;
    this.step = 'ch4_search_relics';
    this.clockText = '02:45';
    SaveSystem.saveCheckpoint({
      chapter: 4,
      storyStep: 'ch4_search_relics',
      checkpointId: 'ch4_start',
      chapterTitle: CHAPTER_TITLES[4],
      clockText: '02:45',
      caughtCount: this.caughtCount,
      ch4BaselineItemIds: baselineIds,
      phoneMessages: this.messages
    });

    this.host.showTransition(
      'HẾT CHƯƠNG 3',
      '02:45 — THOÁT KHỎI TRẠM DỪNG CHÂN',
      'Cánh cửa đóng sập trước bàn tay nhợt nhạt của Lơ Xe Không Mặt! Động cơ xe bỗng tự rồ ga...'
    );

    this.schedule(2400, () => {
      this.host.disposeRestStop();
      this.host.hideTransition();
      this.host.setCutsceneMode(false);

      this.host.showChapterComplete(
        'Hoàn thành Chương 3 — Đã lưu Checkpoint Chương 4',
        `Bạn đã trốn thoát khỏi Trạm Dừng Chân Km 47!\n\n` +
          `• Di vật đã thu thập: ${this.getRelicCount()} / 5\n` +
          `• Số lần bị bắt / phạm nội quy: ${this.caughtCount}\n\n` +
          `Ghế tài xế trống không nhưng xe đang lao đi giữa sương mù hướng về khúc cua 02:47!`,
        'Bước vào Chương 4 – Khúc Cua Tử Thần',
        () => this.enterChapter4(false, false),
        'Về Menu chính',
        () => this.host.returnToMenu()
      );
    });
  }

  // ============ CHAPTER 4 & CHAPTER 5 (3 ENDINGS) ============
  private enterChapter4(withTransition: boolean, cockpitAlreadyUnlocked: boolean): void {
    const setup = () => {
      this.endingTriggered = false;
      this.activeScene = 'bus';
      this.host.disposeRestStop();
      this.host.switchActiveScene('bus');
      this.busScene.setRoadsideCutsceneMode(false);
      this.busScene.setDawnProgress(0);
      this.busScene.setBadEndingLoopState(false, 0);
      this.busScene.setWindowShattered(false);
      this.busScene.setDashboardWatchPlaced(false);
      this.busScene.setEntryDoorOpen(false);
      this.busScene.setConductorVisible(false);
      this.busScene.setB08Beacon(false);
      this.busScene.setBackpackStowed(true);
      this.busScene.setSuitcaseVisible(true);
      this.busScene.setSuitcaseUnlocked(true);
      this.busScene.setChapter2CluesVisible(false);
      this.busScene.setCabinBlackout(false);
      this.busScene.setClimaxMode(true);
      this.busScene.setChapter4PropsVisible(true);
      this.busScene.setEmergencyHammerCollected(SaveSystem.hasCollectedItem('item_emergency_hammer'));
      this.busScene.setCockpitDoorUnlocked(cockpitAlreadyUnlocked);
      this.busScene.syncCollectedItems();

      this.host.syncBusMovingSetting(true);
      this.audio.setBoleroMode('eerie');
      this.audio.setClimaxStormActive(true);
      this.audio.playEngineRev();

      this.clockText = '02:45';
      this.climaxClockStage = '02:45';
      this.busScene.setBusClock('02:45', 'KHÚC CUA ĐÈO SƯƠNG MÙ');

      // Spawn facing back-left into cabin so red ceiling lights & half-open curtains immediately hit
      this.host.teleportPlayer(0.0, 2.2, Math.PI, 0.02);
      this.host.setCrouching(false);

      if (cockpitAlreadyUnlocked) {
        this.chapter = 5;
        this.step = 'ch5_climax';
        this.startClimaxCountdown();
      } else {
        this.chapter = 4;
        if (this.step !== 'ch4_unlock_cockpit') {
          this.step = 'ch4_search_relics';
        }
        this.saveState(this.step);
        this.host.showSubtitle({
          speaker: 'Bạn',
          text: 'Ghế tài xế trống không mà xe đang lao đi điên cuồng! Tìm 2 di vật cuối (A05, B09) và Tờ báo cũ dưới ghế A01 để mở buồng lái!',
          durationMs: 6000,
          tone: 'creepy'
        });
      }
    };

    if (!withTransition) {
      setup();
      return;
    }

    this.host.setCutsceneMode(true);
    this.host.showTransition('CHƯƠNG 4', 'KHÚC CUA TỬ THẦN', 'Đồng hồ nhảy ngược về 02:47...');
    this.schedule(1400, () => {
      setup();
      this.host.hideTransition();
      this.host.setCutsceneMode(false);
    });
  }

  replayFromChapter4(): void {
    this.clearTimers();
    this.audio.setChaseMusicActive(false);
    this.audio.setRestroomBuzzActive(false);
    const restored = SaveSystem.restoreChapter4Checkpoint();
    this.chapter = restored.chapter;
    this.step = restored.storyStep;
    this.clockText = restored.clockText;
    this.caughtCount = 0;
    this.climaxTimerActive = false;
    this.endingTriggered = false;
    this.host.setBlackoutOverlay(false);
    this.enterChapter4(true, false);
  }

  private interactRelicLetter(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('relic_letter');
    this.busScene.syncCollectedItems();
    this.saveState();
    this.host.openInspect(ITEM_CATALOG.relic_letter, () => {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: `Đã nhặt Lá thư viết dở (Di vật ${this.getRelicCount()}/5).`,
        durationMs: 3600,
        tone: 'normal'
      });
    });
  }

  private interactRelicWatch(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('relic_pocket_watch');
    this.busScene.syncCollectedItems();
    this.saveState();
    this.host.openInspect(ITEM_CATALOG.relic_pocket_watch, () => {
      const count = this.getRelicCount();
      this.host.showSubtitle({
        speaker: 'Bạn',
        text:
          count >= 5
            ? 'Đã đủ 5/5 DI VẬT! Mau mở buồng lái đặt đồng hồ lên taplo trước 02:47!'
            : `Đã nhặt Đồng hồ bỏ túi (Di vật ${count}/5). Hãy tìm đủ nếu muốn kết thúc thật sự!`,
        durationMs: 4800,
        tone: 'warning'
      });
    });
  }

  private interactOldNewspaper(): void {
    this.audio.playPickup();
    SaveSystem.addCollectedItem('note_old_newspaper');
    this.busScene.syncCollectedItems();
    if (this.step === 'ch4_search_relics') {
      this.step = 'ch4_unlock_cockpit';
    }
    this.saveState('ch4_found_newspaper');
    this.host.openInspect(ITEM_CATALOG.note_old_newspaper, () => {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Ngày tai nạn là 14/07 — Mật mã mở bảng khóa buồng lái là 1407!',
        durationMs: 4600,
        tone: 'warning'
      });
    });
  }

  private interactCockpitDoorOrKeypad(): void {
    if (this.chapter < 4) {
      this.audio.playLockedRattle();
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Cửa buồng lái đã chốt chặt từ phía trong. Tài xế ngồi bất động, chẳng hề ngoái lại.',
        durationMs: 3900,
        tone: 'warning'
      });
      return;
    }

    if (this.chapter >= 5 || SaveSystem.getFlag('ch4_cockpit_unlocked')) {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Cửa buồng lái đã mở! Tiến vào đặt đồng hồ lên taplo hoặc dùng búa đỏ phá kính thoát hiểm!',
        durationMs: 4000,
        tone: 'normal'
      });
      return;
    }

    this.host.openKeypad(COCKPIT_PASSCODE, SaveSystem.hasCollectedItem('note_old_newspaper'));
  }

  onCockpitUnlocked(): void {
    this.busScene.setCockpitDoorUnlocked(true);
    SaveSystem.setFlag('ch4_cockpit_unlocked', true);
    this.chapter = 5;
    this.step = 'ch5_climax';
    this.saveState('ch5_climax');
    this.audio.playDoorSlam();

    // Bad ending rule: caughtCount > 3 (or >= 3 severe rule violations entering climax? Prompt says "vượt quá 3 lần khi bước vào cao trào" -> strictly > 3!)
    if (this.caughtCount > 3) {
      this.host.showSubtitle({
        speaker: 'Vòng lặp 23:30',
        text: `Bạn đã bị bắt và vi phạm nội quy ${this.caughtCount} lần... Khúc cua 02:47 không còn buông tha bạn nữa!`,
        durationMs: 3200,
        tone: 'creepy'
      });
      this.schedule(2400, () => this.triggerEnding('bad'));
      return;
    }

    this.startClimaxCountdown();
  }

  private startClimaxCountdown(): void {
    this.climaxTimerActive = true;
    this.climaxTimeLeft = 90.0;
    this.climaxLastTickSec = 91;
    const count = this.getRelicCount();
    this.host.showSubtitle({
      speaker: 'CHƯƠNG 5 — BẾN CUỐI (90 GIÂY)',
      text:
        count >= 5
          ? 'ĐÃ MỞ BUỒNG LÁI! Đặt đồng hồ bỏ túi lên taplo để đón Bến Về Thật Sự (hoặc đập kính bằng búa đỏ)!'
          : `ĐÃ MỞ BUỒNG LÁI! Còn ${5 - count} di vật chưa tìm — hãy nhanh chóng nhặt nốt hoặc lấy BÚA ĐỎ đập kính thoát thân!`,
      durationMs: 6000,
      tone: 'warning'
    });
  }

  private interactEmergencyHammer(): void {
    if (this.chapter < 4) {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Chiếc búa thoát hiểm màu đỏ được kẹp khá lỏng. Có lẽ lúc nguy cấp mình có thể dùng nó.',
        durationMs: 3900,
        tone: 'normal'
      });
      return;
    }
    this.audio.playPickup();
    SaveSystem.addCollectedItem('item_emergency_hammer');
    this.busScene.setEmergencyHammerCollected(true);
    this.saveState();
    this.host.openInspect(ITEM_CATALOG.item_emergency_hammer, () => {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Đã cầm Búa đỏ! Hướng tới cửa kính thoát hiểm bên phải phía đầu xe nếu muốn phá kính nhảy ra ngoài.',
        durationMs: 4600,
        tone: 'warning'
      });
    });
  }

  private interactEmergencyExitWindow(): void {
    if (this.chapter < 5) {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Cửa kính thoát hiểm bên phải. Hãy mở khóa buồng lái trước hoặc lấy búa đỏ chuẩn bị sẵn!',
        durationMs: 3800,
        tone: 'warning'
      });
      return;
    }
    if (!SaveSystem.hasCollectedItem('item_emergency_hammer')) {
      this.host.showSubtitle({
        speaker: 'Bạn',
        text: 'Kính cường lực rất dày! Hãy nhặt chiếc BÚA PHÁ KÍNH MÀU ĐỎ treo ở cột gần cửa trước!',
        durationMs: 4200,
        tone: 'warning'
      });
      return;
    }
    this.busScene.setWindowShattered(true);
    this.triggerEnding('normal');
  }

  private interactDashboardWatchSlot(): void {
    if (this.chapter < 5) return;
    const count = this.getRelicCount();
    const hasWatch = SaveSystem.hasCollectedItem('relic_pocket_watch');
    if (count < 5 || !hasWatch) {
      this.host.showSubtitle({
        speaker: 'Taplo buồng lái',
        text: `Cần đủ 5/5 di vật kèm Đồng hồ bỏ túi (hiện có ${count}/5)! Bạn có thể quay lại tìm hoặc dùng Búa đỏ phá kính thoát hiểm.`,
        durationMs: 4800,
        tone: 'warning'
      });
      return;
    }
    this.busScene.setDashboardWatchPlaced(true);
    this.audio.playPadlockClick(true);
    this.triggerEnding('true');
  }

  private triggerEnding(ending: EndingId): void {
    if (this.endingTriggered) return;
    this.endingTriggered = true;
    this.climaxTimerActive = false;
    this.audio.setClimaxStormActive(false);
    this.audio.setChaseMusicActive(false);
    this.audio.setBoleroMode('off');

    this.step = 'ending_complete';
    const unlocked = SaveSystem.unlockEnding(ending);
    this.saveState(`ending_${ending}`);
    const playTimeSec = SaveSystem.loadSave()?.playTimeSec ?? 0;

    this.host.setCutsceneMode(true);
    this.host.startEndingCutscene(ending, () => {
      this.host.showEndingSummary(ending, playTimeSec, this.getRelicCount(), unlocked);
    });
  }

  onPlayerCaughtInRestStop(): void {
    this.caughtCount = SaveSystem.incrementCaughtCount();
    this.audio.setChaseMusicActive(false);
    this.audio.playJumpscare(0.92);
    this.host.triggerJumpscareFlash('conductor');
    this.host.triggerShake(0.16, 1.0);
    this.host.setFlashlightOn(false);
    this.host.setCrouching(false);

    // Fair mobile respawn at parked bus front door preserving ALL collected keys & relics
    this.host.teleportPlayer(3.2, 9.1, 0.0, 0.02);
    this.host.getConductorAI().resetAfterCatch();

    this.host.showSubtitle({
      speaker: `Bị bắt! (${this.caughtCount}/3)`,
      text: 'Bạn vùng thoát được và tỉnh lại trước cửa xe khách! Toàn bộ chìa khóa và di vật đã nhặt vẫn còn nguyên.',
      durationMs: 5200,
      tone: 'creepy'
    });
  }

  update(dt: number, playerPos: THREE.Vector3, playerSpeed: number, flashlightOn: boolean, crouching: boolean): void {
    if (this.activeScene === 'bus') {
      this.busScene.setPlayerLookPos(playerPos);

      if (this.chapter === 2) {
        if (this.step === 'ch2_find_knock' || this.step === 'ch2_solve_suitcase') {
          this.knockTimer -= dt;
          if (this.knockTimer <= 0) {
            this.knockTimer = this.step === 'ch2_find_knock' ? 4.2 : 7.5;
            this.audio.playKnock({ x: -0.21, y: 0.35, z: -3.42 });
            this.busScene.pulseSuitcaseKnock();
          }
        }

        if (this.bridgeTriggerDelay > 0 && this.step === 'ch2_solve_suitcase') {
          this.bridgeTriggerDelay -= dt;
          if (this.bridgeTriggerDelay <= 0) {
            this.startBridgeBlackout();
          }
        }

        if (this.bridgeActive) {
          this.bridgeTimeLeft -= dt;
          if (this.bridgeGraceLeft > 0) {
            this.bridgeGraceLeft -= dt;
          } else {
            const movingTooFast = playerSpeed > 0.45;
            if (flashlightOn || !crouching || movingTooFast) {
              this.triggerRuleViolationJumpscare(
                'bridge',
                'Cái gì đó lướt vụt qua sát mặt bạn trong bóng tối! Phải TẮT ĐÈN PIN [F] và NGỒI IM [C]!'
              );
            }
          }
          if (this.bridgeTimeLeft <= 0) {
            this.finishBridgeBlackout();
          }
        }

        if (this.step === 'ch2_berth13_event' && !this.arrivalTriggered) {
          if (!this.berth13WhisperPlayed && playerPos.z < -1.8) {
            this.berth13WhisperPlayed = true;
            this.audio.playEerieWhisper();
            this.host.showSubtitle({
              speaker: 'Giường số 13',
              text: '"Về đây... mở rèm giúp tôi..." — Đừng nghe! Đi thẳng về phía đầu xe để thoát!',
              durationMs: 4800,
              tone: 'creepy'
            });
          }
          if (!this.slipperPlayed && playerPos.z > 0.2) {
            this.slipperPlayed = true;
            this.audio.playSlipperDrag();
            this.host.showSubtitle({
              speaker: 'Bạn',
              text: 'Tiếng dép lê lệt xệt ngay sau lưng... Đừng quay đầu lại, chạy thẳng lên đầu xe!',
              durationMs: 3800,
              tone: 'warning'
            });
          }
          if (playerPos.z > 2.35) {
            this.triggerChapter2Ending();
          }
        }
      }

      // Chapter 5 climax 90-second countdown to 02:47 crash
      if (this.climaxTimerActive && !this.endingTriggered) {
        this.climaxTimeLeft -= dt;
        const secCeil = Math.ceil(this.climaxTimeLeft);
        if (secCeil < this.climaxLastTickSec && secCeil >= 0) {
          this.climaxLastTickSec = secCeil;
          if (secCeil <= 30 || secCeil % 5 === 0) {
            this.audio.playCountdownTick(secCeil <= 20);
          }
        }

        const nextClock = this.climaxTimeLeft > 60 ? '02:45' : this.climaxTimeLeft > 20 ? '02:46' : '02:47';
        if (nextClock !== this.climaxClockStage) {
          this.climaxClockStage = nextClock;
          this.clockText = nextClock;
          this.busScene.setBusClock(nextClock, nextClock === '02:47' ? 'ĐIỂM TAI NẠN!' : 'KHÚC CUA ĐÈO');
        }

        if (this.climaxTimeLeft <= 0) {
          this.triggerEnding('bad');
        }
      }
    }
  }
}
