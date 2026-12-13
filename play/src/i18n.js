// Arabic / English text for the whole UI. t('key', a, b...) fills {0}, {1}...
import { settings, saveSettings } from './util.js';

// readable name of a key/mouse code
export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Mouse')) return t('k_m' + code.slice(5));
  if (code === 'Space') return t('k_space');
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  const m = { ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt', CapsLock: 'Caps', Backquote: '`', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' };
  return m[code] || code;
}

const S = {
  en: {
    sub: 'SURVIVE THE NIGHT. LEVEL BY LEVEL.',
    settings: 'SETTINGS', st_general: 'General', st_audio: 'Audio', st_keys: 'Controls', st_reset: 'Reset to defaults', st_press: 'Press a key…',
    v_master: 'Master volume', v_sfx: 'Weapons & effects', v_zombie: 'Zombies', v_ui: 'Interface & music', v_amb: 'Ambience',
    crouchToggle: 'Crouch: toggle instead of hold',
    a_fwd: 'Move forward', a_back: 'Move back', a_left: 'Move left', a_right: 'Move right', a_sprint: 'Sprint', a_crouch: 'Crouch', a_jump: 'Jump',
    a_fire: 'Fire', a_ads: 'Aim down sights', a_reload: 'Reload', a_use: 'Buy / use / rebuild', a_knife: 'Knife', a_nade: 'Frag grenade', a_swap: 'Next weapon',
    k_space: 'Space', k_m0: 'Mouse 1', k_m1: 'Mouse 3', k_m2: 'Mouse 2', k_m3: 'Mouse 4', k_m4: 'Mouse 5',
    starRules: '<b>★</b> Clear all 4 waves &nbsp;·&nbsp; <b>★★</b> clear it taking less than 3× your max health in damage &nbsp;·&nbsp; <b>★★★</b> clear it taking less damage than your max health',
    bossRule: '<b>☠</b> Boss levels: 10, 20, 30 … 100 — the boss arrives in wave 4, each one a different monster',
    star1: 'Clear all 4 waves', star2: 'Damage taken under {0}', star3: 'Damage taken under {0}', youTook: 'you took {0}',
    bossLevel: 'BOSS LEVEL — {0} arrives in wave 4', lvWeapons: 'Weapons in this level', lvBoss: 'Boss: <b>{0}</b>',
    lvHint: 'Hover a level to see its place, weapons and boss',
    campaign: 'CAMPAIGN', survival: 'SURVIVAL', upgrades: 'UPGRADES', levels: 'LEVELS', menu: 'MAIN MENU', retry: 'RETRY', next: 'NEXT LEVEL', back: 'BACK',
    cleared: 'LEVEL CLEARED', boss: 'BOSS', bossIncoming: 'THE BOSS IS COMING',
    menuInfo: 'Coins <b>{0}</b> · Stars <b>{1}</b> / 300 · Best survival round <b>{2}</b>', coins: 'Coins: <b>{0}</b>',
    wave: 'WAVE {0}', level: 'LEVEL {0}', lvlInfo: 'LEVEL <b>{0}</b> · {1} · WAVE <b>{2}</b>/4', lvlSurv: 'SURVIVAL · {0}',
    winStats: 'Level <b>{0}</b> · {1}<br>Kills <b>{2}</b> · Headshots <b>{3}</b> · Damage taken <b>{4}</b><br>Coins earned <b dir="ltr">+{5}</b>',
    overLevel: 'Level <b>{0}</b> · reached wave <b>{1}</b> / 4<br>Kills <b>{2}</b> · Headshots <b>{3}</b><br>Coins earned <b dir="ltr">+{4}</b>',
    coinsEarned: '<br>Coins earned <b dir="ltr">+{0}</b>',
    pauseLevel: 'LEVEL <b>{0}</b> · WAVE <b>{1}</b>/4 · KILLS <b>{2}</b> · POINTS <b>{3}</b>',
    th_house: 'House', th_street: 'Street', th_forest: 'Forest', th_cemetery: 'Cemetery', th_factory: 'Factory', th_hospital: 'Hospital', th_metro: 'Metro', th_desert: 'Desert', th_snow: 'Snow', th_military: 'Military Base',
    u_vit: 'Vitality', ud_vit: '+15 max health', u_armor: 'Armor', ud_armor: '6% less damage taken', u_dmg: 'Firepower', ud_dmg: '+8% weapon damage',
    u_reload: 'Fast Hands', ud_reload: '+12% reload speed', u_regen: 'Recovery', ud_regen: 'Health comes back sooner and faster',
    u_cash: 'Head Start', ud_cash: '+250 starting points', u_nades: 'Demolition', ud_nades: '+1 starting grenade',
    u_buy: 'UPGRADE · {0}', u_max: 'MAXED', resetProg: 'Reset progress', resetAsk: 'Erase all levels, stars, coins and upgrades?',
    play: 'PLAY', resume: 'RESUME', restart: 'RESTART', quit: 'QUIT TO MENU',
    paused: 'PAUSED', died: 'YOU DIED', again: 'PLAY AGAIN', clickLock: 'CLICK TO CONTINUE',
    gfx: 'Graphics quality', gfx_auto: 'Auto', gfx_low: 'Low', gfx_med: 'Medium', gfx_high: 'High', gfx_now: '(now: {0})', loading: 'Getting the level ready…',
    sens: 'Sensitivity', vol: 'Volume', fov: 'FOV', language: 'Language',
    c_move: 'Move', c_sprint: 'Sprint', c_fire: 'Fire', c_ads: 'Aim down sights', c_reload: 'Reload', c_use: 'Buy / use / rebuild',
    c_knife: 'Knife (4)', c_nade: 'Grenade (5)', c_switch: 'Switch weapon', c_light: 'Flashlight', c_map: 'Minimap',
    a_light: 'Flashlight on / off', a_map: 'Show / hide minimap',
    parts: 'GUN PARTS', partsNote: 'Permanent parts for each weapon type, bought with coins. Every gun of that type gets them in every level.',
    pt_scope: 'Red-dot sight', ptd_scope: 'Tighter aim and faster aiming', pt_mag: 'Extended mag', ptd_mag: '+15% magazine per level',
    pt_supp: 'Suppressor', ptd_supp: 'Smaller muzzle flash, a little less recoil', pt_grip: 'Foregrip', ptd_grip: '10% less recoil per level',
    pt_laser: 'Laser', ptd_laser: 'Tighter hip-fire spread', pt_belt: 'Ammo pouch', ptd_belt: '+20% spare ammo per level',
    pt_light: 'Flashlight', ptd_light: 'Lights the way ahead, brighter and further each level (L to switch)', ptGun: 'On every {0}',
    st_ui: 'Interface', mm_title: 'Minimap', mm_show: 'Show minimap', mm_rotate: 'Turn with the player', mm_round: 'Round map', mm_size: 'Size', mm_zoom: 'Zoom',
    mm_opacity: 'Opacity', mm_reset: 'Default minimap', tl_title: 'Touch buttons', tl_note: 'Move every button where your thumbs like it and change its size.',
    tl_edit: 'Edit button layout', tl_reset: 'Default layout', tl_hint: 'Drag a button · pick one to resize', tl_size: 'Size', tl_reset1: 'Reset this button', tl_done: 'Done',
    lg_you: 'You', lg_zombie: 'Zombie', lg_special: 'Special zombie', lg_boss: 'Boss', lg_gun: 'Wall gun', lg_perk: 'Perk', lg_crate: 'Mystery crate', lg_forge: 'Forge',
    lg_med: 'Medkit', lg_nade: 'Grenades', lg_power: 'Power-up', lg_door: 'Locked door', lg_window: 'Window (green = boarded)',
    p_med: 'Press <b>F</b> for a medkit <b>[{0}]</b><span>Full health</span>', b_med: 'HEALED', p_nades: 'Press <b>F</b> for 2 grenades <b>[{0}]</b>', p_nadesFull: 'Grenades full', c_jump: 'Jump', c_pause: 'Pause',
    k_mouse1: 'Mouse 1', k_mouse2: 'Mouse 2', k_switch: '1 2 3 / Wheel',
    round: 'ROUND {0}',
    p_window: 'Hold <b>F</b> to rebuild barrier',
    p_door: 'Press <b>F</b> to clear the barricade <b>[{0}]</b>',
    p_buy: 'Press <b>F</b> to buy {0} <b>[{1}]</b>',
    p_ammo: 'Press <b>F</b> for {0} ammo <b>[{1}]</b>',
    p_perk: 'Press <b>F</b> for {0} <b>[{1}]</b><span>{2}</span>',
    p_crate: 'Press <b>F</b> for the Mystery Crate <b>[950]</b>',
    p_take: 'Press <b>F</b> to take {0}',
    p_forge: 'Press <b>F</b> to forge {0} <b>[5000]</b><span>Massive damage + ammo</span>',
    hud_insta: 'INSTA-KILL {0}', hud_double: '2X POINTS {0}',
    pu_ammo: 'MAX AMMO', pu_insta: 'INSTA-KILL', pu_double: 'DOUBLE POINTS', pu_nuke: 'NUKE', pu_carpenter: 'CARPENTER',
    pauseStats: 'ROUND <b>{0}</b> · KILLS <b>{1}</b> · POINTS <b>{2}</b>',
    overStats: 'You survived <b>{0}</b> rounds · reached round <b>{1}</b><br>Kills <b>{2}</b> · Headshots <b>{3}</b> · Points left <b>{4}</b>',
    rotate: 'Turn your phone sideways to play',
    lockNote: 'This window blocks mouse lock — open http://localhost:5180 in Chrome or Edge to aim properly',
    w_p9: 'P9 Sidearm', w_carbine: 'Ridgeback Carbine', w_hornet: 'Hornet SMG', w_breacher: 'Breacher 12G', w_warden: 'Warden AR',
    w_grinder: 'Grinder LMG', w_longreach: 'Longreach .50', w_judge: 'Judge Revolver', w_arc: 'Arc Caster',
    k_ironhide: 'Iron Hide', d_ironhide: 'Take far more hits', k_quickhand: 'Quickhand', d_quickhand: 'Reload twice as fast',
    k_rapidfire: 'Rapid Fire', d_rapidfire: 'Fire 33% faster', k_thirdhand: 'Third Hand', d_thirdhand: 'Carry a third weapon',
  },
  ar: {
    sub: 'انجُ من الليل. مرحلة بعد مرحلة.',
    settings: 'الإعدادات', st_general: 'عام', st_audio: 'الصوت', st_keys: 'الأزرار', st_reset: 'استعادة الافتراضي', st_press: 'اضغط زرًا…',
    v_master: 'الصوت العام', v_sfx: 'الأسلحة والمؤثرات', v_zombie: 'الزومبي', v_ui: 'الواجهة والموسيقى', v_amb: 'الأجواء',
    crouchToggle: 'الانحناء: ضغطة تثبيت بدل الضغط المستمر',
    a_fwd: 'تقدّم', a_back: 'رجوع', a_left: 'يسار', a_right: 'يمين', a_sprint: 'ركض', a_crouch: 'انحناء', a_jump: 'قفز',
    a_fire: 'إطلاق', a_ads: 'تصويب دقيق', a_reload: 'تعبئة', a_use: 'شراء / استخدام / إصلاح', a_knife: 'سكين', a_nade: 'قنبلة', a_swap: 'السلاح التالي',
    k_space: 'مسافة', k_m0: 'زر الفأرة الأيسر', k_m1: 'زر العجلة', k_m2: 'زر الفأرة الأيمن', k_m3: 'زر الفأرة 4', k_m4: 'زر الفأرة 5',
    starRules: '<b>★</b> اجتز الموجات الأربع &nbsp;·&nbsp; <b>★★</b> اجتزها والضرر اللي تلقّيته أقل من 3 أضعاف صحتك القصوى &nbsp;·&nbsp; <b>★★★</b> اجتزها والضرر اللي تلقّيته أقل من صحتك القصوى',
    bossRule: '<b>☠</b> مراحل الزعماء: 10، 20، 30 … 100 — الزعيم يظهر في الموجة الرابعة، وكل زعيم وحش مختلف',
    star1: 'اجتز الموجات الأربع', star2: 'ضرر متلقّى أقل من {0}', star3: 'ضرر متلقّى أقل من {0}', youTook: 'تلقّيت {0}',
    bossLevel: 'مرحلة زعيم — {0} يظهر في الموجة الرابعة', lvWeapons: 'أسلحة هذه المرحلة', lvBoss: 'الزعيم: <b>{0}</b>',
    lvHint: 'مرّر الفأرة فوق مرحلة لترى مكانها وأسلحتها وزعيمها',
    campaign: 'الحملة', survival: 'النجاة', upgrades: 'التطويرات', levels: 'المراحل', menu: 'القائمة الرئيسية', retry: 'أعد المحاولة', next: 'المرحلة التالية', back: 'رجوع',
    cleared: 'اجتزت المرحلة', boss: 'الزعيم', bossIncoming: 'الزعيم قادم',
    menuInfo: 'العملات <b>{0}</b> · النجوم <b>{1}</b> / 300 · أفضل جولة نجاة <b>{2}</b>', coins: 'العملات: <b>{0}</b>',
    wave: 'الموجة {0}', level: 'المرحلة {0}', lvlInfo: 'المرحلة <b>{0}</b> · {1} · الموجة <b>{2}</b>/4', lvlSurv: 'النجاة · {0}',
    winStats: 'المرحلة <b>{0}</b> · {1}<br>القتلى <b>{2}</b> · ضربات الرأس <b>{3}</b> · الضرر الذي تلقيته <b>{4}</b><br>العملات المكتسبة <b dir="ltr">+{5}</b>',
    overLevel: 'المرحلة <b>{0}</b> · وصلت للموجة <b>{1}</b> / 4<br>القتلى <b>{2}</b> · ضربات الرأس <b>{3}</b><br>العملات المكتسبة <b dir="ltr">+{4}</b>',
    coinsEarned: '<br>العملات المكتسبة <b dir="ltr">+{0}</b>',
    pauseLevel: 'المرحلة <b>{0}</b> · الموجة <b>{1}</b>/4 · القتلى <b>{2}</b> · النقاط <b>{3}</b>',
    th_house: 'المنزل', th_street: 'الشارع', th_forest: 'الغابة', th_cemetery: 'المقبرة', th_factory: 'المصنع', th_hospital: 'المستشفى', th_metro: 'المترو', th_desert: 'الصحراء', th_snow: 'الثلج', th_military: 'القاعدة العسكرية',
    u_vit: 'الحيوية', ud_vit: '+15 صحة قصوى', u_armor: 'الدرع', ud_armor: 'ضرر أقل بـ 6%', u_dmg: 'القوة النارية', ud_dmg: '+8% ضرر الأسلحة',
    u_reload: 'الأيدي الخفيفة', ud_reload: '+12% سرعة التعبئة', u_regen: 'التعافي', ud_regen: 'الصحة ترجع أبكر وأسرع',
    u_cash: 'البداية القوية', ud_cash: '+250 نقطة في البداية', u_nades: 'التفجير', ud_nades: '+1 قنبلة في البداية',
    u_buy: 'تطوير · {0}', u_max: 'مكتمل', resetProg: 'مسح التقدم', resetAsk: 'مسح كل المراحل والنجوم والعملات والتطويرات؟',
    play: 'العب', resume: 'متابعة', restart: 'إعادة', quit: 'الخروج للقائمة',
    paused: 'إيقاف مؤقت', died: 'لقد مِتّ', again: 'العب مجددًا', clickLock: 'اضغط للمتابعة',
    gfx: 'جودة الرسومات', gfx_auto: 'تلقائي', gfx_low: 'منخفضة', gfx_med: 'متوسطة', gfx_high: 'عالية', gfx_now: '(الآن: {0})', loading: 'جارٍ تجهيز المرحلة…',
    sens: 'الحساسية', vol: 'الصوت', fov: 'مجال الرؤية', language: 'اللغة',
    c_move: 'حركة', c_sprint: 'ركض', c_fire: 'إطلاق', c_ads: 'تصويب دقيق', c_reload: 'تعبئة', c_use: 'شراء / استخدام / إصلاح',
    c_knife: 'سكين (4)', c_nade: 'قنبلة (5)', c_switch: 'تبديل السلاح', c_light: 'الكشاف', c_map: 'الخريطة',
    a_light: 'تشغيل / إطفاء الكشاف', a_map: 'إظهار / إخفاء الخريطة',
    parts: 'قطع الأسلحة', partsNote: 'قطع دائمة لكل نوع سلاح تشتريها بالعملات، وتتركّب على كل سلاح من نفس النوع في كل المراحل.',
    pt_scope: 'منظار نقطة حمراء', ptd_scope: 'تصويب أدق وأسرع', pt_mag: 'مخزن ممتد', ptd_mag: '+15% رصاص بالمخزن لكل مستوى',
    pt_supp: 'كاتم صوت', ptd_supp: 'وميض أصغر وارتداد أقل شوي', pt_grip: 'مقبض أمامي', ptd_grip: 'ارتداد أقل 10% لكل مستوى',
    pt_laser: 'ليزر', ptd_laser: 'رصاص أدق بدون تصويب', pt_belt: 'حقيبة ذخيرة', ptd_belt: '+20% ذخيرة احتياط لكل مستوى',
    pt_light: 'كشاف', ptd_light: 'يضوّي الطريق قدامك، أقوى وأبعد مع كل مستوى (L للتشغيل)', ptGun: 'على كل {0}',
    st_ui: 'الواجهة', mm_title: 'الخريطة الصغيرة', mm_show: 'إظهار الخريطة', mm_rotate: 'تلف مع اللاعب', mm_round: 'خريطة دائرية', mm_size: 'الحجم', mm_zoom: 'التقريب',
    mm_opacity: 'الشفافية', mm_reset: 'الخريطة الافتراضية', tl_title: 'أزرار اللمس', tl_note: 'حرّك كل زر للمكان اللي بريحك وغيّر حجمه.',
    tl_edit: 'تعديل أماكن الأزرار', tl_reset: 'الأماكن الافتراضية', tl_hint: 'اسحب أي زر · اختره لتغيير حجمه', tl_size: 'الحجم', tl_reset1: 'إرجاع هذا الزر', tl_done: 'تم',
    lg_you: 'أنت', lg_zombie: 'زومبي', lg_special: 'زومبي خاص', lg_boss: 'الزعيم', lg_gun: 'سلاح على الحائط', lg_perk: 'ميزة', lg_crate: 'الصندوق الغامض', lg_forge: 'المصهر',
    lg_med: 'إسعافات', lg_nade: 'قنابل', lg_power: 'مكافأة', lg_door: 'باب مقفل', lg_window: 'شباك (الأخضر = مسكّر)',
    p_med: 'اضغط <b>F</b> لشراء إسعافات <b>[{0}]</b><span>صحة كاملة</span>', b_med: 'تعافيت', p_nades: 'اضغط <b>F</b> لشراء قنبلتين <b>[{0}]</b>', p_nadesFull: 'القنابل ممتلئة', c_jump: 'قفز', c_pause: 'إيقاف مؤقت',
    k_mouse1: 'زر الفأرة الأيسر', k_mouse2: 'زر الفأرة الأيمن', k_switch: '1 2 3 / العجلة',
    round: 'الجولة {0}',
    p_window: 'اضغط مطوّلًا <b>F</b> لإصلاح الحاجز',
    p_door: 'اضغط <b>F</b> لإزالة الحاجز <b>[{0}]</b>',
    p_buy: 'اضغط <b>F</b> لشراء {0} <b>[{1}]</b>',
    p_ammo: 'اضغط <b>F</b> لشراء ذخيرة {0} <b>[{1}]</b>',
    p_perk: 'اضغط <b>F</b> لشراء {0} <b>[{1}]</b><span>{2}</span>',
    p_crate: 'اضغط <b>F</b> لفتح الصندوق الغامض <b>[950]</b>',
    p_take: 'اضغط <b>F</b> لأخذ {0}',
    p_forge: 'اضغط <b>F</b> لترقية {0} <b>[5000]</b><span>ضرر هائل + ذخيرة</span>',
    hud_insta: 'قتل فوري {0}', hud_double: 'نقاط ×2 {0}',
    pu_ammo: 'ذخيرة كاملة', pu_insta: 'قتل فوري', pu_double: 'نقاط مضاعفة', pu_nuke: 'قنبلة نووية', pu_carpenter: 'النجّار',
    pauseStats: 'الجولة <b>{0}</b> · القتلى <b>{1}</b> · النقاط <b>{2}</b>',
    overStats: 'نجوت من <b>{0}</b> جولات · وصلت للجولة <b>{1}</b><br>القتلى <b>{2}</b> · ضربات الرأس <b>{3}</b> · النقاط المتبقية <b>{4}</b>',
    rotate: 'لفّ الجوال بالعرض لتلعب',
    lockNote: 'هذه النافذة تمنع قفل الفأرة — افتح http://localhost:5180 في Chrome أو Edge لتصويب صحيح',
    w_p9: 'مسدس P9', w_carbine: 'كاربين ريدجباك', w_hornet: 'رشاش هورنت', w_breacher: 'شوتغن بريتشر', w_warden: 'بندقية واردن',
    w_grinder: 'رشاش غرايندر الثقيل', w_longreach: 'قنّاصة لونغريتش', w_judge: 'مسدس جادج', w_arc: 'قاذف البرق',
    k_ironhide: 'الجلد الحديدي', d_ironhide: 'تتحمّل ضربات أكثر بكثير', k_quickhand: 'اليد السريعة', d_quickhand: 'تعبئة أسرع بالضعف',
    k_rapidfire: 'النار السريعة', d_rapidfire: 'إطلاق أسرع بـ 33%', k_thirdhand: 'اليد الثالثة', d_thirdhand: 'احمل سلاحًا ثالثًا',
  },
};

export const lang = () => (settings.lang === 'ar' ? 'ar' : 'en');
export function t(key, ...args) {
  const s = S[lang()][key] ?? S.en[key] ?? key;
  const out = s.replace(/\{(\d)\}/g, (_, i) => args[+i]);
  return out.includes('<b>F</b>') ? out.replace('<b>F</b>', '<b dir="ltr">' + keyLabel(settings.keys.use) + '</b>') : out;
}

const K = (a) => keyLabel(settings.keys[a]);
const CONTROLS = () => [[['fwd', 'left', 'back', 'right'].map(K).join(' '), 'c_move'], [K('sprint'), 'c_sprint'], [K('crouch'), 'a_crouch'], [K('fire'), 'c_fire'], [K('ads'), 'c_ads'], [K('reload'), 'c_reload'], [K('use'), 'c_use'],
  [K('knife'), 'c_knife'], [K('nade'), 'c_nade'], [t('k_switch') + ' / ' + K('swap'), 'c_switch'], [K('light'), 'c_light'], [K('map'), 'c_map'], [K('jump'), 'c_jump'], ['Esc', 'c_pause']];

// Fill every element marked data-i18n, rebuild the control lists and set page direction.
export function applyLang() {
  const L = lang(); const root = document.documentElement;
  root.lang = L; root.dir = L === 'ar' ? 'rtl' : 'ltr';
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  const ctrl = CONTROLS().map(([k, v]) => `<b dir="ltr">${k}</b><span>${t(v)}</span>`).join('');
  for (const el of document.querySelectorAll('.controls')) el.innerHTML = ctrl;
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === L);
}
export function setLang(L) { settings.lang = L; saveSettings(); applyLang(); }
