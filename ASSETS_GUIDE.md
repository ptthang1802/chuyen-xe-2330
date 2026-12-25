# Hướng Dẫn Nâng Cấp Asset 3D & Đóng Gói APK — Chuyến Xe 23:30 (Bản Hoàn Chỉnh v1.0)

Tựa game **"CHUYẾN XE 23:30: BẾN VỀ KHÔNG SỐ"** đi kèm đầy đủ **Procedural PBR Texture 512×512**, **Procedural 3D Mesh** và **Web Audio API Synthesizer** để chạy mượt ngay không cần tải thêm file ngoài.  
Nếu muốn nâng cấp đồ họa và âm thanh lên chuẩn tả thực hơn nữa, chỉ cần chép file đúng tên vào `public/assets/` — game sẽ tự động ưu tiên nạp và fallback an toàn nếu thiếu file.

---

## 1. Cấu trúc thư mục `public/assets/`

```text
public/
  assets/
    draco/                <-- (Tùy chọn) draco_decoder.wasm & .js nếu dùng nén Draco
    textures/             <-- Bộ texture PBR chụp thật 1K JPG (AmbientCG / Poly Haven)
    models/
      registry.json       <-- Khai báo ánh xạ assetKey -> tên file .glb
      *.glb
    audio/
      *.mp3 / *.ogg
```

> Hệ thống `AssetManager.ts` luôn kiểm tra `Content-Type` trước khi nạp để tránh lỗi SPA HTML fallback của Vite.

---

## 2. Bộ Texture PBR thật (1K JPG từ AmbientCG) → `public/assets/textures/`

Tải bộ **1K-JPG** (Color + NormalGL + Roughness, dạng *seamless*) miễn phí bản quyền CC0 tại **ambientCG** hoặc **Poly Haven**, đổi tên và đặt vào `public/assets/textures/`:

| Bề mặt (`surfaceId`) | Tên file đặt trong `public/assets/textures/` | Gợi ý AmbientCG |
| :--- | :--- | :--- |
| Da ghế giường nằm (`leather`) | `leather_color.jpg`, `leather_normal.jpg`, `leather_roughness.jpg` | `Leather026` / `Leather034` (tông tối) |
| Vải rèm (`curtain`) | `curtain_color.jpg`, `curtain_normal.jpg`, `curtain_roughness.jpg` | `Fabric030` / `Fabric061` (đỏ sẫm) |
| Sàn nhựa chống trượt (`floor`) | `floor_color.jpg`, `floor_normal.jpg`, `floor_roughness.jpg` | `Rubber004` / `Plastic013` |
| Vách nhựa ẩm bẩn (`wall`) | `wall_color.jpg`, `wall_normal.jpg`, `wall_roughness.jpg` | `PaintedMetal012` / `Plastic016` |
| Gạch men ẩm mốc WC (`moldy_tile`) | `moldy_tile_color.jpg`, `moldy_tile_normal.jpg`, `moldy_tile_roughness.jpg` | `Tiles074` / `Tiles093` |
| Đường nhựa ướt (`wet_asphalt`) | `wet_asphalt_color.jpg`, `wet_asphalt_normal.jpg`, `wet_asphalt_roughness.jpg` | `Asphalt012` / `Asphalt023` |

*(Nếu dùng `.png`, khai báo tên file trong mục `"textures"` của `public/assets/models/registry.json`.)*

---

## 3. Model `.glb` tả thực (< 3 MB / file, nén Draco) → `public/assets/models/`

Nguồn tải khuyến nghị: **Sketchfab** (*Downloadable + Free*), **Mixamo** (nhân vật), **Poly Haven** (CC0).

| `assetKey` | Tên file `.glb` | Mô tả & Gợi ý | Kích thước (`m`) | Chương |
| :--- | :--- | :--- | :--- | :---: |
| `flashlight` | `flashlight.glb` | Đèn pin cầm tay kim loại cũ | `0.06 × 0.06 × 0.22` | 1–5 |
| `relic_watch` | `broken_pocket_watch.glb` | Đồng hồ bỏ túi đồng vỡ mặt kính (Di vật 5/5) | `0.11 × 0.04 × 0.11` | 4–5 |
| `emergency_hammer` | `glass_breaker_hammer.glb` | Búa đỏ phá kính thoát hiểm gắn cột | `0.12 × 0.24 × 0.06` | 1, 5 |
| `suitcase_locked` | `vintage_suitcase.glb` | Vali cũ khóa số 3 chữ số | `0.52 × 0.34 × 0.22` | 2 |
| `berth_frame` | `sleeper_berth.glb` | Giường nằm xe khách bọc da + gối | `0.84 × 0.72 × 1.68` | 1–5 |
| `steering_wheel` | `bus_steering_wheel.glb` | Vô lăng xe khách cũ | `0.46 × 0.46 × 0.12` | 1, 4–5 |
| `reststop_table` | `plastic_table_vn.glb` | Bàn/ghế nhựa xanh đỏ quán nước đêm | `1.10 × 0.62 × 0.80` | 3 |
| `breaker_box` | `electrical_panel.glb` | Hộp cầu dao điện rỉ sét sau trạm | `0.60 × 0.80 × 0.25` | 3 |
| `conductor_entity` | `faceless_conductor.glb` | Thực thể Lơ Xe Không Mặt (Mixamo / < 15k tris) | `0.85 × 1.98 × 0.55` | 3 |

### Nén `.glb` dưới 3 MB cho mobile
```bash
npx gltf-transform optimize input.glb public/assets/models/faceless_conductor.glb --compress draco --texture-compress webp --texture-size 1024
```

### Ví dụ bật model trong `public/assets/models/registry.json`
```json
{
  "models": {
    "relic_watch": "broken_pocket_watch.glb",
    "emergency_hammer": "glass_breaker_hammer.glb",
    "conductor_entity": "faceless_conductor.glb"
  },
  "textures": {},
  "audio": {
    "bolero": "bolero.mp3"
  }
}
```

---

## 4. Âm thanh `.mp3` / `.ogg` → `public/assets/audio/`

`AudioManager.ts` tự tổng hợp toàn bộ âm nền qua Web Audio API (kèm brickwall limiter bảo vệ loa). Có thể thả thêm file thật đúng tên sau để ghi đè:

| Key | Tên file | Nội dung |
| :--- | :--- | :--- |
| `bolero` | `bolero.mp3` | Nhạc bolero cũ phát rè từ loa đầu xe |
| `rain_night` | `rain_night.mp3` | Mưa đêm gõ kính & mái tôn |
| `step_plastic` | `step_plastic.ogg` | Bước chân trên sàn nhựa xe khách |
| `step_wet_tile` | `step_wet_tile.ogg` | Bước chân trên nền nhựa/gạch ướt trạm dừng |
| `heartbeat` | `heartbeat.mp3` | Tiếng tim đập dồn dập khi bị rượt |
| `chase` | `chase.mp3` | Nhạc rượt đuổi ở Chương 3 |
| `breaker` | `breaker.mp3` | Tiếng gạt cầu dao điện |
| `entity_growl` | `entity_growl.mp3` | Tiếng khò khè của Lơ Xe Không Mặt |
| `glass_shatter` | `glass_shatter.mp3` | Tiếng kính vỡ (Normal Ending) |
| `wind_howl` | `wind_howl.mp3` | Tiếng gió rít đèo sương mù (Chương 4–5) |
| `crash` | `crash.mp3` | Tiếng phanh rít & va chạm (Bad Ending) |
| `dawn_chime` | `dawn_chime.mp3` | Nhạc bình minh ấm áp (True Ending) |
| `jumpscare` | `jumpscare.mp3` | Âm thanh hù dọa (giới hạn âm lượng tự động) |
| `whisper_13` | `whisper_creepy.mp3` | Tiếng thì thầm từ giường số 13 |

---

## 5. Đóng gói Android APK (Capacitor) & Khóa Landscape Fullscreen

> Trên Windows PowerShell, luôn dùng `npm.cmd` và `npx.cmd` nếu gặp lỗi ExecutionPolicy.

```powershell
# 1. Cài đặt (nếu chưa cài)
npm.cmd install

# 2. Build production + kiểm tra TypeScript
npm.cmd run build

# 3. Khởi tạo thư mục Android (chỉ chạy lần đầu)
npx.cmd cap add android

# 4. Build web & đồng bộ sang Android (script rút gọn)
npm.cmd run build:android

# 5. Mở Android Studio để xuất APK / AAB
npm.cmd run cap:open
```

### Cấu hình khóa màn hình ngang trong `android/app/src/main/AndroidManifest.xml`
Thêm `android:screenOrientation="sensorLandscape"` vào `<activity android:name=".MainActivity">`:

```xml
<activity
    android:name=".MainActivity"
    android:screenOrientation="sensorLandscape"
    android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
    android:launchMode="singleTask"
    android:exported="true">
```

### Cấu hình Immersive Sticky Fullscreen trong `MainActivity.java`
```java
@Override
public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        );
    }
}
```

Trong Android Studio: chọn **Build → Build Bundle(s) / APK(s) → Build APK(s)** để xuất file `.apk`.

---

## 6. Cài đặt dạng PWA trên iOS (Safari)
1. Upload thư mục `dist/` lên HTTPS host (Vercel / Netlify / Cloudflare Pages).
2. Mở bằng **Safari** trên iPhone/iPad → nhấn **Chia sẻ (Share)** → **Thêm vào màn hình chính (Add to Home Screen)**.
3. Game tự chạy toàn màn hình ngang với Service Worker (`sw.js`) & `env(safe-area-inset-*)` tối ưu cho màn hình tai thỏ / Dynamic Island (19.5:9, 20:9).
