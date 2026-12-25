import type { ChapterId, EndingId, InventoryItem, PhoneMessage, StoryStepId } from '../types/game';

export const SUITCASE_PASSCODE = '472';
export const COCKPIT_PASSCODE = '1407';

export const ITEM_CATALOG: Record<string, InventoryItem> = {
  item_ticket: {
    id: 'item_ticket',
    name: 'Vé xe giấy 23:30',
    category: 'item',
    subtitle: 'Giường B08 • Tầng trên',
    description:
      'Tấm vé giấy mua vội ở bến xe lúc trời bắt đầu đổ mưa.\nGiờ xuất bến: 23:30.\nĐiểm đến: Bến xe Quê Nhà.\n(Mép giấy ẩm lạnh, hơi lem mực xanh.)',
    chapter: 1,
    icon: 'ticket'
  },
  item_ticket_smudged: {
    id: 'item_ticket_smudged',
    name: 'Vé xe 23:30 (Mực nhòe)',
    category: 'item',
    subtitle: 'Giường B08 • Đã biến dạng',
    description:
      'Tên bến quê trên cuống vé bỗng nhòe ra như bị nước mưa nhỏ trúng.\nDưới lớp mực xanh loang lổ lộ ra dòng chữ sắc lẹm:\n"21°04\'13"N — BẾN KHÔNG SỐ".',
    chapter: 1,
    icon: 'ticket'
  },
  note_bus_leaflet: {
    id: 'note_bus_leaflet',
    name: 'Phiếu dặn dò nhàu nát',
    category: 'note',
    subtitle: 'Kẹp cạnh nệm giường B08',
    description:
      'Nét chữ run rẩy viết vội bằng bút bi đỏ:\n"Nếu xe chạy qua cầu sắt mà đèn trần tắt phụt, phải tắt ngay đèn điện thoại và ngồi im.\nNếu nghe ai gọi tên mình từ cuối xe... tuyệt đối không được vén rèm giường 13."',
    chapter: 1,
    icon: 'note'
  },
  note_clue_a04: {
    id: 'note_clue_a04',
    name: 'Cuống vé cũ trên giường A04',
    category: 'note',
    subtitle: 'Manh mối mã vali • Chữ số thứ 1',
    description:
      'Một cuống vé rách nhét dưới gối giường trống A04.\nMặt sau có ai đó khoanh tròn đậm số đầu tiên của mật mã vali:\n\n[ 4 ] — X — X',
    chapter: 2,
    icon: 'note'
  },
  note_clue_rules: {
    id: 'note_clue_rules',
    name: 'Ghi chú sau tờ Nội quy 02:47',
    category: 'note',
    subtitle: 'Manh mối mã vali • Chữ số thứ 2',
    description:
      'Ở góc dưới tờ Nội quy dán đầu xe (và bản chép rơi trên giường B07) có vết móng tay cào đậm chữ số giữa của giờ tai nạn 02:4[7]:\n\nX — [ 7 ] — X',
    chapter: 2,
    icon: 'note'
  },
  note_manifest_hint: {
    id: 'note_manifest_hint',
    name: 'Mẩu danh sách hành khách (A03)',
    category: 'note',
    subtitle: 'Manh mối mã vali • Chữ số thứ 3',
    description:
      'Tổng số khách: 12 người — tất cả đều bị gạch chéo mực đen.\nRiêng dòng cuối ghi: "13 — Chưa từng xuống xe từ chuyến 02:47 năm ngoái."\nỞ góc phải ghi nhỏ chữ số cuối của ổ khóa vali:\n\nX — X — [ 2 ]',
    chapter: 2,
    icon: 'note'
  },
  item_staff_keycard: {
    id: 'item_staff_keycard',
    name: 'Thẻ từ khoang nhân viên',
    category: 'item',
    subtitle: 'Lấy trong vali khóa số cuối xe',
    description:
      'Tấm thẻ từ nhựa trắng ố vàng, mặt trước in logo nhà xe đã phai màu.\nDòng chữ nhỏ: "Dùng mở cửa phòng nhân viên — Trạm dừng chân Km 47".',
    chapter: 2,
    icon: 'keycard'
  },
  relic_comb: {
    id: 'relic_comb',
    name: 'Chiếc lược nhựa gãy',
    category: 'relic',
    subtitle: 'Di vật 1/5 • Tìm thấy trong vali',
    description:
      'Chiếc lược chải tóc màu xanh ngọc bị gãy làm đôi, trên răng lược còn vương vài sợi tóc dài ẩm ướt mùi nước mưa rừng.',
    chapter: 2,
    icon: 'comb',
    relicIndex: 1
  },
  relic_photo: {
    id: 'relic_photo',
    name: 'Tấm ảnh gia đình ướt nhòe',
    category: 'relic',
    subtitle: 'Di vật 2/5 • Tìm thấy trong vali',
    description:
      'Một tấm ảnh cũ chụp ba người trước cổng nhà quê. Mặt người đứng giữa bị vết ẩm mốc ăn mòn tối đen.\nMặt sau đề nét mực nhòe: "Đừng để xe chạy tới 02:47..."',
    chapter: 2,
    icon: 'photo',
    relicIndex: 2
  },
  note_breaker_hint: {
    id: 'note_breaker_hint',
    name: 'Mũ tài xế & mẩu giấy ướt',
    category: 'note',
    subtitle: 'Tìm thấy cạnh quầy nước • 02:15',
    description:
      'Chiếc mũ lưỡi trai cũ của bác tài rơi vội trên vũng nước mưa, bên trong lót một mẩu giấy viết vội bằng bút dạ:\n\n"Cầu dao hành lang nhà vệ sinh lại sập rồi. Hộp điện gắn ở bức tường phía SAU trạm dừng. Gạt lên xong nhớ coi chừng... ông lơ xe đứng ngoài bãi không phải người của nhà xe mình!"',
    chapter: 3,
    icon: 'cap'
  },
  item_staff_room_key: {
    id: 'item_staff_room_key',
    name: 'Chìa khóa phòng nhân viên',
    category: 'item',
    subtitle: 'Tìm thấy bên bồn rửa nhà vệ sinh',
    description:
      'Chìa đồng rỉ xanh gắn móc nhựa ghi chữ "P.NHÂN VIÊN". Dùng để mở cánh cửa gỗ cạnh quầy nước và tạp hóa cũ.',
    chapter: 3,
    icon: 'key'
  },
  relic_silver_ring: {
    id: 'relic_silver_ring',
    name: 'Chiếc nhẫn bạc khắc ngày',
    category: 'relic',
    subtitle: 'Di vật 3/5 • Khu nhà vệ sinh',
    description:
      'Chiếc nhẫn bạc xỉn màu nằm lặng lẽ trên mép đá bồn rửa mặt.\nMặt trong vòng nhẫn khắc dòng chữ nhỏ li ti: "17/11 — 02:47". Chạm vào lạnh buốt như vừa vớt từ lòng khe đá.',
    chapter: 3,
    icon: 'ring',
    relicIndex: 3
  },
  note_night_logbook: {
    id: 'note_night_logbook',
    name: 'Sổ trực đêm Km 47',
    category: 'note',
    subtitle: 'Phòng nhân viên • Trang cuối rách mép',
    description:
      'Quyển sổ bìa da ẩm mốc ghi lại các chuyến dừng đêm cách đây 7 năm:\n\n"17/11 — 02:47 AM: Xe khách giường nằm biển số 29B-472.13 mất lái tại khúc cua đèo sương mù. Toàn bộ hành khách và lơ xe đều không thoát kịp.\nKể từ đêm đó, cứ tới 23:30 mưa lớn, chiếc xe lại đón khách... Chỉ có thể dừng vòng lặp nếu ai đó mang đủ 5 di vật lên buồng lái trước 02:47."',
    chapter: 3,
    icon: 'book'
  },
  item_engine_key: {
    id: 'item_engine_key',
    name: 'Chìa khóa dự phòng khoang máy',
    category: 'item',
    subtitle: 'Tủ đồ phòng nhân viên',
    description:
      'Chìa khóa thép sáng lạnh có thẻ đeo đỏ ghi "KHỞI ĐỘNG / BUỒNG LÁI — 23:30".\nVừa nhấc lên, bên ngoài trạm bỗng vang tiếng rít kim loại chói tai — nó biết bạn đã lấy mất chìa khóa!',
    chapter: 3,
    icon: 'key'
  },
  relic_letter: {
    id: 'relic_letter',
    name: 'Lá thư viết dở gửi về quê',
    category: 'relic',
    subtitle: 'Di vật 4/5 • Giường A05',
    description:
      'Tờ giấy kẻ ô ố vàng nhòe dấu nước mắt và mưa đêm:\n\n"Mẹ ơi, con kịp chuyến xe cuối 23:30 rồi. Đường đèo tối và sương dày quá, nhưng sáng mai con sẽ về tới trước lúc mặt trời..."\n\nDòng chữ cuối bị kéo xệch xuống tận mép giấy.',
    chapter: 4,
    icon: 'letter',
    relicIndex: 4
  },
  relic_pocket_watch: {
    id: 'relic_pocket_watch',
    name: 'Đồng hồ bỏ túi vỡ mặt kính',
    category: 'relic',
    subtitle: 'Di vật 5/5 • Giường B09 • Kim dừng 02:47',
    description:
      'Chiếc đồng hồ đồng cũ kỹ nứt chéo mặt kính, cả kim giờ lẫn kim phút đều đóng băng đúng 02:47.\n\nMặt nắp trong khắc sâu dòng chữ:\n"Đủ 5 di vật — Đặt lên taplo buồng lái để dừng vòng lặp 23:30."',
    chapter: 4,
    icon: 'watch',
    relicIndex: 5
  },
  note_old_newspaper: {
    id: 'note_old_newspaper',
    name: 'Tờ báo cũ ngày 14/07',
    category: 'note',
    subtitle: 'Kẹt dưới gầm ghế đầu xe A01',
    description:
      'Trang nhất tờ báo tỉnh nhà rách góc, in đậm bản tin tai nạn cũ:\n\n"Đêm 14/07 — Xe khách giường nằm chuyến 23:30 mất lái lao xuống khúc cua đèo sương mù lúc 02:47 rạng sáng..."\n\nDưới mép báo ai đó dùng bút đỏ khoanh tròn mật mã cửa buồng lái:\n\n[ 1 4 0 7 ]',
    chapter: 4,
    icon: 'newspaper'
  },
  item_emergency_hammer: {
    id: 'item_emergency_hammer',
    name: 'Búa phá kính thoát hiểm',
    category: 'item',
    subtitle: 'Gắn trên cột gần cửa trước',
    description:
      'Chiếc búa thoát hiểm màu đỏ có đầu thép nhọn chuyên dụng.\nDùng để đập vỡ khung cửa kính thoát hiểm bên phải phía đầu xe nếu không kịp thu thập đủ di vật.',
    chapter: 5,
    icon: 'hammer'
  }
};

export const CH1_INITIAL_MESSAGES: PhoneMessage[] = [
  {
    id: 'msg_mom_2324',
    sender: 'Mẹ',
    time: '23:24',
    title: 'Nhắc giờ lên xe',
    body: 'Con lên xe chưa? Ngoài trời mưa lớn lắm, tới bến nhớ gọi về cho mẹ yên tâm nhé.',
    unread: false
  }
];

export const CH2_RULES_MESSAGE: PhoneMessage = {
  id: 'msg_rules_0112',
  sender: 'Ẩn danh',
  time: '01:12',
  title: 'NỘI QUY CHUYẾN XE ĐÊM',
  body: [
    'Mạng di động: Không có dịch vụ. Nhưng tin nhắn vẫn tự hiện lên màn hình...',
    '',
    '1. Không vén rèm giường số 13 dù nghe thấy tiếng gọi tên.',
    '2. Khi xe đi qua cầu sắt và đèn trần tắt phụt, phải tắt ngay đèn pin và ngồi im (Crouch) cho đến khi đèn sáng lại.',
    '3. Nếu thấy tiếng gõ từ cuối xe, hãy tìm nguồn phát trước khi nó tự tìm đến giường bạn.',
    '4. Không quay đầu nhìn lại nếu nghe tiếng dép lê ngay sau lưng.'
  ].join('\n'),
  unread: true
};

export const STEP_OBJECTIVES: Record<StoryStepId, string> = {
  ch1_talk_conductor: 'Nói chuyện với lơ xe ở đầu xe và đưa vé giấy kiểm tra',
  ch1_find_b08: 'Đi dọc hành lang tìm giường tầng trên số B08',
  ch1_stow_bag: 'Cất balo lên giường B08 và kiểm tra lại vé xe',
  ch1_sleep_b08: 'Kéo rèm giường B08 để nằm nghỉ',
  ch2_read_phone: 'Mở Điện thoại [P] đọc tin nhắn ẩn danh mới đến (01:12)',
  ch2_find_knock: 'Đi về cuối hành lang kiểm tra nguồn gốc tiếng gõ',
  ch2_solve_suitcase: 'Tìm manh mối 3 chữ số (A04, Nội quy/B07, túi A03) mở vali cuối xe',
  ch2_bridge_blackout: 'CẦU SẮT TỐI: Tắt đèn pin [F] và ngồi im [C] chờ đèn sáng lại!',
  ch2_berth13_event: 'Tuân thủ nội quy — bỏ qua giường 13 và tiến về đầu xe',
  ch3_arrival: 'Bước xuống cửa đầu xe khám phá Trạm Dừng Chân 02:15 AM',
  ch3_find_driver: 'Đi quanh bãi đậu xe & quầy nước tìm dấu vết bác tài',
  ch3_flip_breaker: 'Tránh luồng đèn đỏ, ra bức tường SAU trạm gạt cầu dao điện',
  ch3_search_restroom: 'Vào hành lang nhà vệ sinh tìm chìa khóa phòng nhân viên & di vật',
  ch3_unlock_staff: 'Quay lại mở khóa Phòng nhân viên cạnh quầy nước',
  ch3_escape_bus: 'CHẠY NGAY VỀ XE KHÁCH và đóng cửa đầu xe!',
  ch4_ready: 'Khám phá khoang xe tìm 2 di vật cuối & tờ báo cũ đầu xe',
  ch4_search_relics: 'Tìm 2 di vật cuối (A05, B09) & Tờ báo cũ dưới ghế đầu xe A01',
  ch4_unlock_cockpit: 'Nhập mật mã 4 số (1407) tại bảng khóa vách ngăn buồng lái',
  ch5_climax: 'Đặt đồng hồ lên taplo (5/5 di vật) HOẶC dùng búa đỏ phá kính thoát hiểm!',
  ending_complete: 'Chuyến xe 23:30 đã khép lại.'
};

export const ENDING_METADATA: Record<
  EndingId,
  { index: number; badge: string; title: string; epilogue: string }
> = {
  true: {
    index: 1,
    badge: 'TRUE ENDING • 1/3',
    title: 'BẾN VỀ THẬT SỰ',
    epilogue:
      'Khi chiếc đồng hồ dừng kim nằm yên trên taplo, ánh nắng bình minh đầu tiên tràn xuyên qua lớp sương mù. Những hành khách bị mắc kẹt suốt 7 năm khẽ mỉm cười rồi tan thành bụi sáng ấm áp. Chuyến xe 23:30 cuối cùng đã về tới bến.'
  },
  normal: {
    index: 2,
    badge: 'NORMAL ENDING • 2/3',
    title: 'PHÁ KÍNH THOÁT THÂN',
    epilogue:
      'Bạn vung chiếc búa đỏ đập tan mặt kính và lao ra khỏi bóng tối ngay trước khúc cua định mệnh. Khi tỉnh dậy bên vệ quốc lộ mờ sương lúc 05:00 sáng, chiếc xe khách cùng hành khách đã biến mất không để lại một vệt lốp nào.'
  },
  bad: {
    index: 3,
    badge: 'BAD ENDING • 3/3',
    title: 'VÒNG LẶP 23:30',
    epilogue:
      'Đồng hồ điểm đúng 02:47. Tiếng kim loại va đập chát chúa nuốt chửng mọi âm thanh. Khi mở mắt lại, bạn nhận ra mình đang ngồi bất động sau tấm rèm giường số 13 — lặng lẽ dõi theo một hành khách mới vừa bước lên chuyến xe 23:30.'
  }
};

export const CHAPTER_TITLES: Record<ChapterId, string> = {
  1: 'Chương 1 – Bến Xe 23:30',
  2: 'Chương 2 – Nội Quy Khoang Giường Nằm',
  3: 'Chương 3 – Trạm Dừng Chân 02:15 AM',
  4: 'Chương 4 – Khúc Cua Tử Thần',
  5: 'Chương 5 – Bến Cuối'
};

export const INITIAL_OBJECTIVE_CH1 = STEP_OBJECTIVES.ch1_talk_conductor;
