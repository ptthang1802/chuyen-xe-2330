import * as THREE from 'three';
import { RendererManager } from './RendererManager';
import { AssetManager } from './AssetManager';
import { createVolumetricCone } from './VolumetricLightShader';
import { SleeperBusScene } from '../scenes/SleeperBusScene';
import { RestStopScene } from '../scenes/RestStopScene';
import { ConductorAI } from '../systems/ConductorAI';
import { AudioManager } from '../audio/AudioManager';
import { CollisionSystem } from '../systems/CollisionSystem';
import { InteractionSystem } from '../systems/InteractionSystem';
import { InputController } from '../systems/InputController';
import { SaveSystem } from '../systems/SaveSystem';
import { MobileBridge } from '../systems/MobileBridge';
import { MainMenuUI } from '../ui/MainMenuUI';
import { SettingsUI } from '../ui/SettingsUI';
import { InventoryUI } from '../ui/InventoryUI';
import { InspectUI } from '../ui/InspectUI';
import { PhoneUI } from '../ui/PhoneUI';
import { PadlockUI } from '../ui/PadlockUI';
import { KeypadUI } from '../ui/KeypadUI';
import { EndingUI } from '../ui/EndingUI';
import { HudUI } from '../ui/HudUI';
import { StoryManager } from '../story/StoryManager';
import type { ActiveSceneId, AppMode, EndingId, GameSettings, InventoryItem, StealthSnapshot } from '../types/game';

export class GameApp {
  private rendererManager: RendererManager;
  private assetManager: AssetManager;
  private audioManager: AudioManager;
  private collision: CollisionSystem;
  private interaction: InteractionSystem;
  private busScene: SleeperBusScene;
  private restStopScene: RestStopScene | null = null;
  private conductorAI: ConductorAI | null = null;
  private activeScene: ActiveSceneId = 'bus';
  private aiTension = 0;
  private storyManager: StoryManager;
  private input: InputController;

  private mainMenu: MainMenuUI;
  private settingsUI: SettingsUI;
  private inventoryUI: InventoryUI;
  private inspectUI: InspectUI;
  private phoneUI: PhoneUI;
  private padlockUI: PadlockUI;
  private keypadUI: KeypadUI;
  private endingUI: EndingUI;
  private hud: HudUI;
  private portraitBanner: HTMLElement;

  private settings: GameSettings;
  private mode: AppMode = 'menu';
  private pendingInspectChain: Array<{ item: InventoryItem; onClosed?: () => void }> = [];

  // Play time & Ending cutscene choreography state
  private playTimeSec = 0;
  private playTimeSaveTimer = 0;
  private activeCutscene: {
    ending: EndingId;
    elapsed: number;
    duration: number;
    phaseFlag: number;
    onDone: () => void;
  } | null = null;

  // Player kinematic & horror-camera state
  private playerPos = new THREE.Vector3(0, 1.56, -1.6);
  private yaw = 0; // 0 looks toward +Z (front cockpit & digital clock 23:30)
  private pitch = 0;
  private crouching = false;
  private eyeHeight = 1.56;
  private stamina = 100;
  private battery = 100;
  private flashlightOn = false;
  private bobTimer = 0;
  private prevBobSin = 0;
  private shakeIntensity = 0;
  private tensionTint = 0;

  // Handheld phone/flashlight SpotLight + Volumetric Beam Cone
  private flashlight: THREE.SpotLight;
  private flashlightTarget = new THREE.Object3D();
  private flashlightCone: THREE.Mesh;
  private flashlightConeMat: THREE.ShaderMaterial;

  // Loop metrics
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  private tmpForward = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpUp = new THREE.Vector3(0, 1, 0);
  private tmpCamDir = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, private uiRoot: HTMLElement) {
    this.settings = SaveSystem.loadSettings();
    MobileBridge.init();

    this.rendererManager = new RendererManager(canvas, this.settings.quality);
    this.assetManager = new AssetManager();
    this.audioManager = new AudioManager();
    this.audioManager.setVolume(this.settings.masterVolume);
    this.audioManager.setBusMoving(this.settings.busMoving);

    this.collision = new CollisionSystem();
    this.interaction = new InteractionSystem();

    // Handheld phone/flashlight beam with soft shadow + volumetric mist cone
    this.flashlight = new THREE.SpotLight(0xf2f4f8, 0, 13.5, Math.PI / 5.4, 0.72, 1.55);
    this.flashlight.castShadow = this.settings.quality !== 'low';
    this.flashlight.shadow.mapSize.set(
      Math.min(this.rendererManager.getShadowMapSize(), 1024),
      Math.min(this.rendererManager.getShadowMapSize(), 1024)
    );
    this.flashlight.shadow.bias = -0.0006;
    this.flashlight.shadow.normalBias = 0.02;
    this.flashlight.shadow.radius = 2.6;
    this.flashlight.shadow.camera.near = 0.12;
    this.flashlight.shadow.camera.far = 14;
    this.flashlight.target = this.flashlightTarget;
    this.rendererManager.scene.add(this.flashlight);
    this.rendererManager.scene.add(this.flashlightTarget);

    const flashVol = createVolumetricCone(0.045, 1.35, 4.95, 0xe8eef8, 0.0, 2.0, 2.1, 20);
    this.flashlightCone = flashVol.mesh;
    this.flashlightConeMat = flashVol.material;
    this.flashlightCone.frustumCulled = false;
    this.flashlightCone.visible = false;
    this.rendererManager.scene.add(this.flashlightCone);

    this.busScene = new SleeperBusScene(
      this.assetManager,
      this.collision,
      this.interaction,
      this.audioManager,
      {
        onSubtitle: (payload) => this.hud.showSubtitle(payload),
        onItemCollected: (itemId) => {
          SaveSystem.addCollectedItem(itemId);
        },
        onObjectiveChange: () => {
          // StoryManager owns dynamic objective tracking
        },
        onCameraShake: (amount, tint = 0.7) => {
          this.shakeIntensity = Math.max(this.shakeIntensity, amount);
          this.tensionTint = Math.max(this.tensionTint, tint);
        },
        onStoryInteract: (id) => {
          this.storyManager.handleStoryInteract(id);
        }
      }
    );
    this.rendererManager.scene.add(this.busScene.root);

    this.storyManager = new StoryManager(this.busScene, this.audioManager, {
      showSubtitle: (payload) => this.hud.showSubtitle(payload),
      openInspect: (item, onClosed) => this.enqueueInspect(item, onClosed),
      openPadlock: (code, clueCount) => this.openPadlock(code, clueCount),
      openKeypad: (code, hasNewspaper) => this.openKeypad(code, hasNewspaper),
      disposeRestStop: () => this.disposeRestStopResources(),
      setFlashlightOn: (on) => {
        this.flashlightOn = on;
        this.audioManager.playSwitchClick(on);
      },
      setCrouching: (crouching) => {
        this.crouching = crouching;
      },
      teleportPlayer: (x, z, yaw, pitch = 0) => {
        const clamped = this.collision.clampPosition(new THREE.Vector3(x, this.eyeHeight, z), this.activeScene);
        this.playerPos.set(clamped.x, this.eyeHeight, clamped.z);
        this.yaw = yaw;
        this.pitch = pitch;
      },
      getPlayerPosition: () => this.playerPos.clone(),
      triggerShake: (amount, tint) => {
        this.shakeIntensity = Math.max(this.shakeIntensity, amount);
        this.tensionTint = Math.max(this.tensionTint, tint);
      },
      triggerJumpscareFlash: (variant) => this.hud.triggerJumpscareFlash(variant),
      triggerWhiteFlash: (durationMs) => this.hud.triggerWhiteFlash(durationMs),
      setBlackoutOverlay: (visible) => this.hud.setBlackoutOverlay(visible),
      showTransition: (kicker, title, subtitle) => this.hud.showTransitionCard(kicker, title, subtitle),
      hideTransition: () => this.hud.hideTransitionCard(),
      setCutsceneMode: (active) => {
        if (active) {
          this.mode = 'cutscene';
          this.input.setActive(false);
        } else {
          this.mode = 'playing';
          this.input.setActive(true);
        }
      },
      startEndingCutscene: (ending, onDone) => this.beginEndingCutscene(ending, onDone),
      showEndingSummary: (ending, playTimeSec, relicCount, unlockedEndings) => {
        this.mode = 'ending';
        this.input.setActive(false);
        this.hud.setVisible(false);
        this.endingUI.open(ending, playTimeSec, relicCount, unlockedEndings);
      },
      showChapterComplete: (title, summary, primaryLabel, onPrimary, secondaryLabel, onSecondary) => {
        this.input.setActive(false);
        this.mode = 'paused';
        this.hud.showChapterComplete(
          title,
          summary,
          primaryLabel,
          () => {
            this.mode = 'playing';
            this.input.setActive(true);
            onPrimary();
          },
          secondaryLabel,
          onSecondary
        );
      },
      returnToMenu: () => this.returnToMenu(),
      switchActiveScene: (scene) => this.switchActiveScene(scene),
      getRestStopScene: () => this.ensureRestStopScene(),
      getConductorAI: () => this.ensureConductorAI(),
      syncBusMovingSetting: (moving) => {
        this.settings = { ...this.settings, busMoving: moving };
        this.busScene.setBusMoving(moving);
      }
    });

    // Build UI components
    this.hud = new HudUI({
      onInteract: () => this.interaction.triggerActive(),
      onToggleFlashlight: () => this.toggleFlashlight(),
      onToggleCrouch: () => this.toggleCrouch(),
      onToggleInventory: () => this.toggleInventory(),
      onTogglePhone: () => this.togglePhone(),
      onTogglePause: () => this.togglePause(),
      onSubtitleShown: () => this.audioManager.playSubtitleBlip()
    });

    this.mainMenu = new MainMenuUI({
      onNewGame: () => void this.startGame(true),
      onContinue: () => void this.startGame(false),
      onOpenSettings: () => this.settingsUI.open(false, this.settings),
      onOpenControls: () => this.settingsUI.openControls()
    });

    this.settingsUI = new SettingsUI(this.settings, {
      onChange: (next) => this.applySettings(next),
      onClose: () => this.closeSettings(),
      onSaveAndQuitToMenu: () => this.returnToMenu()
    });

    this.inspectUI = new InspectUI(() => this.handleInspectClosed());

    this.inventoryUI = new InventoryUI(
      () => this.closeInventory(),
      (item) => this.enqueueInspect(item)
    );

    this.phoneUI = new PhoneUI({
      onToggleFlashlight: () => {
        this.toggleFlashlight();
        this.phoneUI.updateStatus(
          this.storyManager.getClockText(),
          this.storyManager.getCarrierText(),
          this.battery,
          this.flashlightOn
        );
      },
      onClose: () => this.closePhone(),
      onMessagesRead: () => this.storyManager.onPhoneMessagesRead()
    });

    this.padlockUI = new PadlockUI({
      onDigitChange: () => this.audioManager.playPadlockClick(false),
      onUnlock: () => {
        this.padlockUI.close();
        this.mode = 'playing';
        this.input.setActive(true);
        this.storyManager.onSuitcaseUnlocked();
      },
      onWrongCode: () => this.audioManager.playLockedRattle(),
      onClose: () => this.closePadlock()
    });

    this.keypadUI = new KeypadUI({
      onKeyBeep: (kind) => this.audioManager.playKeypadBeep(kind),
      onUnlock: () => {
        this.keypadUI.close();
        this.mode = 'playing';
        this.input.setActive(true);
        this.storyManager.onCockpitUnlocked();
      },
      onClose: () => this.closeKeypad()
    });

    this.endingUI = new EndingUI({
      onReplayCh4: () => {
        this.endingUI.close();
        this.activeCutscene = null;
        this.hud.setBlackoutOverlay(false);
        this.rendererManager.setDawnAtmosphere(0, false);
        this.hud.setVisible(true);
        this.storyManager.replayFromChapter4();
      },
      onReturnMenu: () => this.returnToMenu()
    });

    this.portraitBanner = document.createElement('div');
    this.portraitBanner.className = 'portrait-banner hidden';
    this.portraitBanner.innerHTML = `
      <div class="portrait-icon">📱</div>
      <h2>Hãy xoay ngang điện thoại</h2>
      <p>Chuyến Xe 23:30 được tối ưu cho màn hình ngang (Landscape) để có góc nhìn kinh dị và điều khiển tốt nhất.</p>
    `;

    this.uiRoot.appendChild(this.hud.element);
    this.uiRoot.appendChild(this.mainMenu.element);
    this.uiRoot.appendChild(this.settingsUI.element);
    this.uiRoot.appendChild(this.settingsUI.getControlsModal());
    this.uiRoot.appendChild(this.inventoryUI.element);
    this.uiRoot.appendChild(this.inspectUI.element);
    this.uiRoot.appendChild(this.phoneUI.element);
    this.uiRoot.appendChild(this.padlockUI.element);
    this.uiRoot.appendChild(this.keypadUI.element);
    this.uiRoot.appendChild(this.endingUI.element);
    this.uiRoot.appendChild(this.portraitBanner);

    MobileBridge.onPortraitChange((isPortrait) => {
      this.portraitBanner.classList.toggle('hidden', !isPortrait);
    });

    this.input = new InputController(this.hud.lookArea, this.hud.joystickZone, {
      onInteract: () => {
        if (this.mode === 'playing') this.interaction.triggerActive();
      },
      onToggleFlashlight: () => {
        if (this.mode === 'playing') this.toggleFlashlight();
      },
      onToggleCrouch: () => {
        if (this.mode === 'playing') this.toggleCrouch();
      },
      onToggleInventory: () => this.toggleInventory(),
      onTogglePhone: () => this.togglePhone(),
      onTogglePause: () => this.togglePause(),
      onJoystickVisual: (active, kx, ky, sprinting) => {
        this.hud.updateJoystickVisual(active, kx, ky, sprinting);
      }
    });
    this.input.setSensitivity(this.settings.sensitivity);

    this.mainMenu.refreshSave(SaveSystem.loadSave(), SaveSystem.getUnlockedEndings());
    // Live menu preview keeps highway cruising rain/streetlights animated
    this.busScene.setBusMoving(true);

    void this.busScene.build(this.rendererManager.getShadowMapSize()).then(() => {
      this.busScene.syncCollectedItems();
    });

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private applySettings(next: GameSettings): void {
    this.settings = { ...next };
    SaveSystem.saveSettings(this.settings);
    this.rendererManager.applyQuality(this.settings.quality);
    this.flashlight.castShadow = this.settings.quality !== 'low';
    this.busScene.updateShadowQuality(this.rendererManager.getShadowMapSize());
    this.busScene.setBusMoving(this.settings.busMoving);
    this.audioManager.setVolume(this.settings.masterVolume);
    this.input.setSensitivity(this.settings.sensitivity);
  }

  private async startGame(isNewGame: boolean): Promise<void> {
    await this.audioManager.unlock();
    const reg = await this.assetManager.init();
    void this.audioManager.preloadExternalAudio(reg.audio);
    void MobileBridge.enterImmersiveLandscape();

    this.pendingInspectChain = [];
    this.inspectUI.close();
    this.phoneUI.close();
    this.padlockUI.close();
    this.keypadUI.close();
    this.endingUI.close();
    this.inventoryUI.close();
    this.settingsUI.close();
    this.activeCutscene = null;
    this.hud.setBlackoutOverlay(false);
    this.rendererManager.setDawnAtmosphere(0, false);

    this.mode = 'playing';
    this.mainMenu.setVisible(false);
    this.hud.setVisible(true);
    this.input.setActive(true);
    this.stamina = 100;
    this.battery = 100;
    this.flashlightOn = false;
    this.crouching = false;

    if (isNewGame) {
      this.playTimeSec = 0;
      this.storyManager.startNewGame();
    } else {
      const save = SaveSystem.loadSave();
      this.playTimeSec = save?.playTimeSec ?? 0;
      this.storyManager.resumeFromSave();
    }
  }

  private toggleFlashlight(): void {
    if (!this.flashlightOn && this.battery <= 4) {
      this.hud.showSubtitle({
        speaker: 'Điện thoại',
        text: 'Pin quá yếu — cần tắt một lúc để tự hồi chậm.',
        durationMs: 2400,
        tone: 'warning'
      });
      return;
    }
    this.flashlightOn = !this.flashlightOn;
    this.audioManager.playSwitchClick(this.flashlightOn);
  }

  private toggleCrouch(): void {
    this.crouching = !this.crouching;
    this.audioManager.playFootstep('plastic', false);
  }

  private toggleInventory(): void {
    if (this.mode === 'playing') {
      this.mode = 'inventory';
      this.input.setActive(false);
      const save = SaveSystem.loadSave();
      this.inventoryUI.open(save?.collectedItemIds ?? []);
    } else if (this.mode === 'inventory') {
      this.closeInventory();
    }
  }

  private closeInventory(): void {
    this.inventoryUI.close();
    if (this.mode === 'inventory') {
      this.mode = 'playing';
      this.input.setActive(true);
    }
  }

  private enqueueInspect(item: InventoryItem, onClosed?: () => void): void {
    if (this.mode === 'inspect') {
      this.pendingInspectChain.push({ item, onClosed });
      return;
    }
    this.pendingInspectChain = [];
    this.mode = 'inspect';
    this.input.setActive(false);
    this.inspectUI.open(item, onClosed);
  }

  private handleInspectClosed(): void {
    const next = this.pendingInspectChain.shift();
    if (next) {
      this.mode = 'inspect';
      this.input.setActive(false);
      this.inspectUI.open(next.item, next.onClosed);
      return;
    }
    if (this.mode === 'inspect') {
      this.mode = 'playing';
      this.input.setActive(true);
    }
  }

  private togglePhone(): void {
    if (this.mode === 'playing') {
      this.mode = 'phone';
      this.input.setActive(false);
      this.phoneUI.open({
        clockText: this.storyManager.getClockText(),
        carrierText: this.storyManager.getCarrierText(),
        battery: this.battery,
        flashlightOn: this.flashlightOn,
        messages: this.storyManager.getPhoneMessages()
      });
    } else if (this.mode === 'phone') {
      this.closePhone();
    }
  }

  private closePhone(): void {
    this.phoneUI.close();
    if (this.mode === 'phone') {
      this.mode = 'playing';
      this.input.setActive(true);
    }
  }

  private openPadlock(code: string, clueCount: number): void {
    this.mode = 'keypad';
    this.input.setActive(false);
    this.padlockUI.open(code, clueCount);
  }

  private closePadlock(): void {
    this.padlockUI.close();
    if (this.mode === 'keypad') {
      this.mode = 'playing';
      this.input.setActive(true);
    }
  }

  private openKeypad(code: string, hasNewspaper: boolean): void {
    this.mode = 'keypad';
    this.input.setActive(false);
    this.keypadUI.open(code, hasNewspaper);
  }

  private closeKeypad(): void {
    this.keypadUI.close();
    if (this.mode === 'keypad') {
      this.mode = 'playing';
      this.input.setActive(true);
    }
  }

  private disposeRestStopResources(): void {
    if (this.conductorAI) {
      this.conductorAI.dispose();
      this.conductorAI = null;
    }
    if (this.restStopScene) {
      this.restStopScene.dispose();
      this.restStopScene = null;
    }
    this.aiTension = 0;
  }

  private beginEndingCutscene(ending: EndingId, onDone: () => void): void {
    this.flashlightOn = false;
    this.flashlight.intensity = 0;
    this.flashlightCone.visible = false;
    this.activeCutscene = {
      ending,
      elapsed: 0,
      duration: ending === 'true' ? 8.8 : ending === 'normal' ? 7.6 : 8.6,
      phaseFlag: 0,
      onDone
    };

    if (ending === 'true') {
      this.audioManager.playDawnChord();
      this.hud.showSubtitle({
        speaker: 'Bến Về Thật Sự',
        text: 'Ánh bình minh vàng ấm tràn qua kính chắn gió... Cơn mưa đêm lặng dần.',
        durationMs: 4800,
        tone: 'system'
      });
    } else if (ending === 'normal') {
      this.audioManager.playGlassShatter();
      this.hud.triggerWhiteFlash(1250);
      this.shakeIntensity = 0.22;
      this.hud.showSubtitle({
        speaker: 'Phá kính thoát thân',
        text: 'Mặt kính vỡ tan! Bạn lao ra màn sương trước khúc cua tử thần...',
        durationMs: 2800,
        tone: 'warning'
      });
    } else {
      this.audioManager.playCrashImpact();
      this.shakeIntensity = 0.26;
      this.tensionTint = 1.0;
      this.hud.showSubtitle({
        speaker: '02:47',
        text: 'TIẾNG PHANH RÍT DÀI — TẤT CẢ SỤP TỐI...',
        durationMs: 2100,
        tone: 'creepy'
      });
    }
  }

  private togglePause(): void {
    if (this.mode === 'inspect') {
      this.inspectUI.close();
      return;
    }
    if (this.mode === 'phone') {
      this.closePhone();
      return;
    }
    if (this.mode === 'keypad') {
      this.closePadlock();
      this.closeKeypad();
      return;
    }
    if (this.mode === 'inventory') {
      this.closeInventory();
      return;
    }
    if (this.mode === 'paused') {
      this.closeSettings();
      return;
    }
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.input.setActive(false);
      this.settingsUI.open(true, this.settings);
    }
  }

  private closeSettings(): void {
    this.settingsUI.close();
    if (this.mode === 'paused') {
      this.mode = 'playing';
      this.input.setActive(true);
    }
  }

  private ensureRestStopScene(): RestStopScene {
    if (this.restStopScene) return this.restStopScene;
    this.restStopScene = new RestStopScene(this.collision, this.interaction, this.assetManager, {
      onStoryInteract: (id) => this.storyManager.handleStoryInteract(id),
      onDoorSound: (open) => this.audioManager.playDoorCreak(open)
    });
    this.restStopScene.root.visible = this.activeScene === 'rest_stop';
    this.rendererManager.scene.add(this.restStopScene.root);
    return this.restStopScene;
  }

  private ensureConductorAI(): ConductorAI {
    if (this.conductorAI) return this.conductorAI;
    this.conductorAI = new ConductorAI(this.assetManager, {
      onStateChange: (state, pos) => {
        if (this.activeScene !== 'rest_stop') return;
        if (state === 'chase') {
          this.audioManager.setChaseMusicActive(true);
          this.audioManager.playEntityGrowl(pos, true);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.08);
          this.tensionTint = Math.max(this.tensionTint, 0.8);
        } else {
          this.audioManager.setChaseMusicActive(false);
          if (state === 'investigate') {
            this.audioManager.playEntityGrowl(pos, false);
          }
        }
      },
      onPlayerCaught: () => this.storyManager.onPlayerCaughtInRestStop()
    });
    this.rendererManager.scene.add(this.conductorAI.root);
    return this.conductorAI;
  }

  private switchActiveScene(scene: ActiveSceneId): void {
    this.activeScene = scene;
    this.collision.setActiveScene(scene);
    this.interaction.setActiveScene(scene);

    if (scene === 'rest_stop') {
      const rest = this.ensureRestStopScene();
      const ai = this.ensureConductorAI();
      this.busScene.root.visible = false;
      rest.root.visible = true;
      ai.root.visible = true;
      this.rendererManager.setFogDensity(0.042);
      this.audioManager.setBusMoving(false);
    } else {
      this.busScene.root.visible = true;
      if (this.restStopScene) this.restStopScene.root.visible = false;
      if (this.conductorAI) {
        this.conductorAI.setActive(false);
        this.conductorAI.root.visible = false;
      }
      this.aiTension = 0;
      this.audioManager.setChaseMusicActive(false);
      this.audioManager.setRestroomBuzzActive(false);
      this.rendererManager.setFogDensity(0.048);
    }
  }

  private returnToMenu(): void {
    this.storyManager.clearTimers();
    this.activeCutscene = null;
    SaveSystem.saveCheckpoint({ playTimeSec: this.playTimeSec });
    this.settingsUI.close();
    this.inventoryUI.close();
    this.inspectUI.close();
    this.phoneUI.close();
    this.padlockUI.close();
    this.keypadUI.close();
    this.endingUI.close();
    this.hud.setBlackoutOverlay(false);
    this.hud.hideTransitionCard();
    this.hud.setVisible(false);
    this.input.setActive(false);
    this.mode = 'menu';
    this.switchActiveScene('bus');
    this.busScene.setRoadsideCutsceneMode(false);
    this.busScene.setDawnProgress(0);
    this.busScene.setBadEndingLoopState(false, 0);
    this.busScene.setWindowShattered(false);
    this.busScene.setDashboardWatchPlaced(false);
    this.busScene.setClimaxMode(false);
    this.busScene.setChapter4PropsVisible(false);
    this.busScene.setCockpitDoorUnlocked(false);
    this.busScene.setBusMoving(true);
    this.rendererManager.setDawnAtmosphere(0, false);
    this.audioManager.setClimaxStormActive(false);
    this.audioManager.setBoleroMode('normal');
    this.mainMenu.refreshSave(SaveSystem.loadSave(), SaveSystem.getUnlockedEndings());
    this.mainMenu.setVisible(true);
  }

  private loop = (now: number): void => {
    this.rafId = window.requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // FPS tracking
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.activeScene === 'bus') {
      this.busScene.update(dt);
    } else if (this.restStopScene) {
      this.restStopScene.update(dt, this.elapsed, this.playerPos);
    }
    this.audioManager.tick(dt, Math.max(this.tensionTint * 0.6, this.aiTension));

    if (this.mode === 'menu') {
      this.updateMenuCamera();
    } else if (this.mode === 'cutscene' && this.activeCutscene) {
      this.updateEndingCutscene(dt);
    } else if (this.mode === 'playing') {
      this.playTimeSec += dt;
      this.playTimeSaveTimer += dt;
      if (this.playTimeSaveTimer >= 5.0) {
        this.playTimeSaveTimer = 0;
        SaveSystem.saveCheckpoint({ playTimeSec: this.playTimeSec });
      }
      this.updatePlayer(dt);
    }

    // Update spatial audio listener from active camera transform
    this.rendererManager.camera.getWorldDirection(this.tmpCamDir);
    this.audioManager.updateListener(
      this.rendererManager.camera.position,
      this.tmpCamDir,
      this.tmpUp
    );

    // Decay hit/horror shake & vignette tint
    this.shakeIntensity = THREE.MathUtils.lerp(this.shakeIntensity, 0, Math.min(1, dt * 4.5));
    this.tensionTint = THREE.MathUtils.lerp(this.tensionTint, 0, Math.min(1, dt * 1.4));
    this.rendererManager.setTensionTint(this.tensionTint);

    this.rendererManager.render(this.elapsed);
  };

  private updateEndingCutscene(dt: number): void {
    const cs = this.activeCutscene;
    if (!cs) return;
    cs.elapsed += dt;
    const cam = this.rendererManager.camera;

    if (cs.ending === 'true') {
      const targetPos = new THREE.Vector3(0.0, 1.48, 4.72);
      cam.position.lerp(targetPos, Math.min(1, dt * 1.6));
      cam.lookAt(0.0, 1.56, 18.0);
      const dawn = THREE.MathUtils.clamp((cs.elapsed - 0.8) / 6.0, 0, 1);
      this.busScene.setDawnProgress(dawn);
      this.rendererManager.setDawnAtmosphere(dawn, false);
      if (dawn > 0.65 && cs.phaseFlag === 0) {
        cs.phaseFlag = 1;
        this.busScene.setBusMoving(false);
        this.busScene.setBusClock('05:42', 'BẾN QUÊ • BÌNH MINH');
        this.hud.showSubtitle({
          speaker: 'Bến Về Thật Sự',
          text: 'Chuyến xe cuối cùng đã dừng trước bến quê yên bình. Mọi linh hồn đã được trở về nhà.',
          durationMs: 4200,
          tone: 'system'
        });
      }
    } else if (cs.ending === 'normal') {
      if (cs.elapsed < 1.35) {
        cam.position.set(0.65, 1.45, 3.05);
        cam.lookAt(2.2, 1.32, 3.15);
        cam.rotation.z = Math.sin(cs.elapsed * 22.0) * 0.14;
      } else {
        if (cs.phaseFlag === 0) {
          cs.phaseFlag = 1;
          this.busScene.setRoadsideCutsceneMode(true);
          this.rendererManager.setDawnAtmosphere(0.85, true);
          this.audioManager.playMorningBreeze();
          this.hud.showSubtitle({
            speaker: '05:00 sáng • Quốc lộ 1A',
            text: 'Bạn tỉnh dậy một mình bên vệ đường mờ sương. Chiếc xe khách 23:30 đã biến mất không dấu vết...',
            durationMs: 5400,
            tone: 'system'
          });
        }
        const pan = (cs.elapsed - 1.35) / 6.0;
        cam.position.set(Math.sin(pan * 1.1) * 0.45, 1.38 + Math.min(0.18, pan * 0.18), 0.2 + pan * 0.5);
        cam.lookAt(Math.sin(pan * 0.8) * 1.6, 1.15, 18.0);
      }
    } else {
      // Bad ending: crash -> pitch black -> wake up trapped behind Berth 13 curtain at 23:30
      if (cs.elapsed < 2.2) {
        const sx = (Math.random() - 0.5) * 0.22;
        const sy = (Math.random() - 0.5) * 0.16;
        cam.position.set(this.playerPos.x + sx, this.eyeHeight + sy, this.playerPos.z);
        cam.rotation.z = Math.sin(cs.elapsed * 18.0) * 0.22;
      } else if (cs.elapsed < 3.6) {
        if (cs.phaseFlag === 0) {
          cs.phaseFlag = 1;
          this.hud.setBlackoutOverlay(true);
        }
      } else {
        if (cs.phaseFlag === 1) {
          cs.phaseFlag = 2;
          this.hud.setBlackoutOverlay(false);
          this.rendererManager.setDawnAtmosphere(0, false);
          this.busScene.setBadEndingLoopState(true, 0);
          this.audioManager.setBoleroMode('normal');
          this.hud.showSubtitle({
            speaker: 'Lơ xe (Vọng lại từ đầu xe)',
            text: '"Vé giường B08 tầng trên... Nửa đêm có ai gọi cũng đừng vén rèm giường người khác."',
            durationMs: 4800,
            tone: 'creepy'
          });
        }
        const p = THREE.MathUtils.clamp((cs.elapsed - 3.6) / 4.8, 0, 1);
        this.busScene.setBadEndingLoopState(true, p);
        cam.position.set(-0.46, 1.18, -4.16);
        cam.lookAt(0.08, 1.34, 3.6);
      }
    }

    if (cs.elapsed >= cs.duration) {
      const done = cs.onDone;
      this.activeCutscene = null;
      this.hud.setBlackoutOverlay(false);
      done();
    }
  }

  private updateMenuCamera(): void {
    const cam = this.rendererManager.camera;
    // Slow cinematic horror camera drift down the neon-lit sleeper bus aisle
    const z = -1.6 + Math.sin(this.elapsed * 0.16) * 2.1;
    const x = Math.sin(this.elapsed * 0.33) * 0.08;
    const y = 1.42 + Math.cos(this.elapsed * 0.4) * 0.04;
    cam.position.set(x, y, z);
    cam.lookAt(Math.sin(this.elapsed * 0.22) * 0.25, 1.45, 5.2);
    this.flashlight.intensity = 0;
    this.flashlightCone.visible = false;
    this.flashlightConeMat.uniforms.uIntensity.value = 0.0;
  }

  private updatePlayer(dt: number): void {
    const input = this.input.consumeState();

    // Rotate camera with clamped pitch
    this.yaw += input.lookDeltaX;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.lookDeltaY, -1.18, 1.18);

    // Stamina logic
    const moving = Math.hypot(input.moveX, input.moveZ) > 0.1;
    const sprinting = moving && input.sprint && !this.crouching && this.stamina > 3;
    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 24);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * (moving ? 9 : 16));
    }

    const baseSpeed = this.crouching ? 1.05 : sprinting ? 2.85 : 1.78;

    // Derive horizontal movement vectors from yaw (Euler YXZ)
    this.tmpForward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.tmpRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const dx = (this.tmpForward.x * input.moveZ + this.tmpRight.x * input.moveX) * baseSpeed * dt;
    const dz = (this.tmpForward.z * input.moveZ + this.tmpRight.z * input.moveX) * baseSpeed * dt;

    const resolved = this.collision.resolveMovement(this.playerPos, dx, dz);
    this.playerPos.x = resolved.x;
    this.playerPos.z = resolved.z;

    // Smooth crouch height transition
    const targetEye = this.crouching ? 0.94 : 1.56;
    this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, Math.min(1, dt * 8.5));

    // Head bobbing & synced footsteps
    let bobY = 0;
    let bobX = 0;
    if (moving) {
      const freq = sprinting ? 11.5 : this.crouching ? 5.2 : 7.8;
      this.bobTimer += dt * freq;
      const sinWave = Math.sin(this.bobTimer);
      bobY = sinWave * (sprinting ? 0.05 : 0.028);
      bobX = Math.cos(this.bobTimer * 0.5) * 0.015;
      if (this.prevBobSin < -0.82 && sinWave >= -0.82) {
        this.audioManager.playFootstep(this.activeScene === 'rest_stop' ? 'wet_tile' : 'plastic', sprinting);
      }
      this.prevBobSin = sinWave;
    } else {
      this.prevBobSin = 0;
    }

    // Bus vibration sway when cruising down the wet highway (stronger in Ch4/Ch5 climax, zero outdoors)
    const busAmp =
      this.activeScene === 'bus'
        ? this.busScene.isClimaxMode()
          ? 2.1
          : this.busScene.isBusMoving()
            ? 1.0
            : 0.08
        : 0.0;
    const busRoll = Math.sin(this.elapsed * 2.15) * 0.012 * busAmp;
    const busBump = (Math.sin(this.elapsed * 8.4) * 0.004 + Math.cos(this.elapsed * 13.7) * 0.0025) * busAmp;

    // Horror shake offset
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;

    // Clamp horizontal head-bob + horror shake offset so camera never clips into berths/curtains
    const safeOffsetX = THREE.MathUtils.clamp(bobX + shakeX, -0.035, 0.035);
    const safeOffsetY = THREE.MathUtils.clamp(bobY + busBump + shakeY, -0.08, 0.08);

    const cam = this.rendererManager.camera;
    cam.position.set(
      this.playerPos.x + safeOffsetX,
      this.eyeHeight + safeOffsetY,
      this.playerPos.z
    );
    cam.rotation.order = 'YXZ';
    cam.rotation.set(this.pitch, this.yaw, busRoll);

    // Handheld flashlight battery drain / recharge + low-battery flicker
    if (this.flashlightOn) {
      this.battery = Math.max(0, this.battery - dt * 2.8);
      if (this.battery <= 0.1) {
        this.flashlightOn = false;
        this.audioManager.playSwitchClick(false);
      }
    } else {
      this.battery = Math.min(100, this.battery + dt * 3.8);
    }

    const flickerFactor =
      this.flashlightOn && this.battery < 18
        ? Math.sin(this.elapsed * 32) > 0.25
          ? 0.12
          : 0.92
        : 1.0;
    this.flashlight.intensity = this.flashlightOn ? 4.6 * flickerFactor : 0;

    cam.getWorldDirection(this.tmpCamDir);
    const handPos = cam.position
      .clone()
      .addScaledVector(this.tmpRight, 0.14)
      .add(new THREE.Vector3(0, -0.1, 0));
    this.flashlight.position.lerp(handPos, Math.min(1, dt * 16));
    const targetPt = cam.position.clone().addScaledVector(this.tmpCamDir, 6.0);
    this.flashlightTarget.position.lerp(targetPt, Math.min(1, dt * 14));

    // Align faint smoky Volumetric Light Cone forward by 0.26m so apex never clips camera near plane
    this.flashlightCone.visible = this.flashlightOn;
    this.flashlightConeMat.uniforms.uTime.value = this.elapsed;
    this.flashlightConeMat.uniforms.uIntensity.value = this.flashlightOn ? 0.095 * flickerFactor : 0.0;
    if (this.flashlightOn) {
      this.flashlightCone.position
        .copy(this.flashlight.position)
        .addScaledVector(this.tmpCamDir, 0.26);
      this.flashlightCone.lookAt(this.flashlightTarget.position);
      // Cone points along local -Y; after lookAt (+Z faces target), rotate X by -PI/2
      this.flashlightCone.rotateX(-Math.PI * 0.5);
    }

    // Raycast interactable target
    const target = this.interaction.update(cam);

    const playerSpeed = moving ? baseSpeed * Math.min(1, Math.hypot(input.moveX, input.moveZ)) : 0;
    this.storyManager.update(dt, this.playerPos, playerSpeed, this.flashlightOn, this.crouching);

    let stealth: StealthSnapshot | null = null;
    if (this.activeScene === 'rest_stop' && this.restStopScene && this.conductorAI) {
      const hideState = this.restStopScene.getHideState(this.playerPos, this.crouching, this.flashlightOn);
      this.aiTension = this.conductorAI.update({
        dt,
        elapsed: this.elapsed,
        playerPos: this.playerPos,
        playerCrouching: this.crouching,
        playerSprinting: sprinting,
        playerFlashlightOn: this.flashlightOn,
        hideState,
        collision: this.collision
      });
      stealth = {
        hidden: hideState.hidden,
        hideLabel: hideState.label,
        aiState: this.conductorAI.getState()
      };
      if (this.conductorAI.getState() === 'chase') {
        this.tensionTint = Math.max(this.tensionTint, 0.52);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.012);
      }
    } else {
      this.aiTension = 0;
    }

    this.hud.update({
      stamina: this.stamina,
      battery: this.battery,
      flashlightOn: this.flashlightOn,
      crouching: this.crouching,
      sprinting,
      fps: this.currentFps,
      showFps: this.settings.showFps,
      busMoving: this.activeScene === 'bus' && this.busScene.isBusMoving(),
      clockText: this.storyManager.getClockText(),
      chapterLabel: this.storyManager.getChapterLabel(),
      objectiveText: this.storyManager.getObjectiveText(),
      activeTargetLabel: target?.label ?? null,
      activeTargetHint: target?.actionHint ?? null,
      isTouchDevice: MobileBridge.isTouchDevice(),
      unreadPhoneCount: this.storyManager.getUnreadCount(),
      relicCount: this.storyManager.getRelicCount(),
      bridgeAlert: this.storyManager.getBridgeAlert(this.flashlightOn, this.crouching),
      stealth,
      climaxTimer: this.storyManager.getClimaxCountdown()
    });
  }

  dispose(): void {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    this.storyManager.clearTimers();
    this.disposeRestStopResources();
    this.keypadUI.dispose();
    this.input.dispose();
    this.rendererManager.dispose();
  }
}
