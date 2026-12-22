import { DISPLAY_NAME_FALLBACK } from "@/config/wish.config";
import type { EventCopy } from "./eventCopy.config";

/** DRAFT Thai copy (MFW-91, L16 D13). The owner reviews it after merge from PR screenshots / staging; no card waits for it. */
export const CHRISTMAS_COPY: EventCopy = Object.freeze({
  flowSteps: Object.freeze({
    CUSTOMIZE_OBJECT: Object.freeze({ title: "แต่งของประดับ", hint: null }),
    WRITE_WISH: Object.freeze({ title: "เขียนคำอธิษฐาน", hint: null }),
    RITUAL_RELEASE: Object.freeze({
      title: "แขวนของประดับ",
      hint: "แตะตำแหน่งบนต้นคริสต์มาส หรือกดปุ่มแขวนของประดับ",
    }),
    SHARED_WORLD_EXPLORE: Object.freeze({
      title: "ต้นคริสต์มาสแห่งคำอธิษฐาน",
      hint: "ลากเพื่อหมุนรอบต้นคริสต์มาส แตะของประดับเพื่อเลือก",
    }),
  }),
  customizer: Object.freeze({
    panelLabel: "แต่งของประดับ",
    designGroupLabel: "แบบของประดับ",
    viewGroupLabel: "มุมมอง",
    rotateLeft: "หมุนซ้าย",
    rotateRight: "หมุนขวา",
    zoomIn: "ซูมเข้า",
    zoomOut: "ซูมออก",
    done: "ถัดไป",
    gestureHint: "ลากเพื่อหมุนของประดับ ใช้สองนิ้วเพื่อซูม",
  }),
  ritual: Object.freeze({
    panelLabel: "แขวนของประดับ",
    hint: "แตะตำแหน่งบนต้นคริสต์มาส หรือกดปุ่มแขวนของประดับ",
    releaseButton: "แขวนของประดับ",
    releasing: "กำลังแขวนของประดับ…",
    dropOnWater: "วางของประดับบนกิ่งต้นคริสต์มาสเพื่อแขวน",
    errors: Object.freeze({
      network: "เชื่อมต่อไม่ได้ ลองกดแขวนของประดับอีกครั้ง",
      timeout: "เชื่อมต่อไม่ได้ ลองกดแขวนของประดับอีกครั้ง",
      unavailable: "ยังบันทึกของประดับไม่ได้ในขณะนี้ ลองใหม่อีกครั้งภายหลัง",
      event_closed: "ช่วงเวลาแขวนของประดับของเทศกาลนี้ปิดแล้ว",
      rejected: "บันทึกของประดับไม่สำเร็จ ลองอีกครั้ง",
      invalid_response: "บันทึกของประดับไม่สำเร็จ ลองอีกครั้ง",
      unexpected: "บันทึกของประดับไม่สำเร็จ ลองอีกครั้ง",
      rate_limited: "รอสักครู่นะ แล้วกดแขวนของประดับอีกครั้ง",
    }),
  }),
  wish: Object.freeze({
    title: "เขียนคำอธิษฐาน",
    textLabel: "คำอธิษฐานหรือคำอวยพร",
    textPlaceholder: "เขียนสิ่งที่อยากขอ หรือคำอวยพรที่อยากแขวนไว้บนต้นคริสต์มาส",
    nameLabel: "ชื่อที่จะแสดง (ไม่ใส่ก็ได้)",
    namePlaceholder: "เช่น ชื่อเล่น",
    nameHint: `ถ้าไม่ใส่ จะแสดงเป็น “${DISPLAY_NAME_FALLBACK}” และชื่อจะแสดงเฉพาะเมื่อเปิดให้ทุกคนเห็น`,
    issues: Object.freeze({
      name_too_long: "ชื่อยาวเกินกำหนด",
      name_invalid: "ชื่อมีอักขระที่ใช้ไม่ได้",
      text_empty: "เขียนคำอธิษฐานก่อน",
      text_too_long: "ข้อความยาวเกินกำหนด",
    }),
    submit: "ถัดไป",
  }),
  inspect: Object.freeze({
    dialogTitle: "ของประดับบนต้นคริสต์มาส",
    wishHeading: "คำอธิษฐาน",
    fromLabel: "จาก",
    close: "ปิด",
    reportRateLimited: "รอสักครู่นะ แล้วลองส่งรายงานอีกครั้ง",
  }),
  myCreations: Object.freeze({
    openButton: "ค้นหาของฉัน",
    title: "ของประดับของฉัน",
    searching: "กำลังค้นหาของประดับของคุณ…",
    found: "พบของประดับของคุณแล้ว",
    notFound: "ไม่พบของประดับนี้บนต้นคริสต์มาสแล้ว",
    failed: "ค้นหาไม่สำเร็จ ลองอีกครั้ง",
  }),
  ownerWish: Object.freeze({
    heading: "คำอธิษฐานส่วนตัวของฉัน",
    deviceOnlyNote: "เปิดอ่านได้เฉพาะบนอุปกรณ์ที่แขวนของประดับนี้",
    reveal: "อ่านคำอธิษฐานส่วนตัว",
    revealing: "กำลังเปิด…",
    hide: "ซ่อนข้อความ",
    none: "ไม่พบคำอธิษฐานส่วนตัวของของประดับชิ้นนี้บนอุปกรณ์นี้",
    failed: "เปิดอ่านไม่สำเร็จ",
    retry: "ลองอีกครั้ง",
  }),
  ownerSwitch: Object.freeze({
    heading: "ใครเห็นคำอธิษฐานนี้",
    loading: "กำลังโหลดสถานะ…",
    loadFailed: "โหลดสถานะไม่สำเร็จ",
    retryLoad: "โหลดอีกครั้ง",
    saving: "กำลังบันทึก…",
    switchedOn: "เปิดให้ทุกคนเห็นแล้ว",
    switchedOff: "ปิดแล้ว คำอธิษฐานเป็นส่วนตัว",
    stayedPrivate: "คำอธิษฐานยังเป็นส่วนตัวอยู่",
    hidden: "คำอธิษฐานนี้ถูกซ่อนจากการรายงาน จึงเปิดให้ทุกคนเห็นอีกไม่ได้",
    notFound: "เปลี่ยนไม่ได้ ไม่พบของประดับชิ้นนี้ของอุปกรณ์นี้แล้ว",
    failed: "เปลี่ยนไม่สำเร็จ ลองอีกครั้ง",
  }),
  sceneTapHint: "แตะอะไรก็ได้ในฉาก เพื่อเล่นได้เลย",
  zoneNav: Object.freeze({
    navLabel: "ชั้นต้นคริสต์มาส",
    upstream: "ชั้นก่อนหน้า",
    downstream: "ชั้นถัดไป",
    loading: "กำลังโหลด…",
    error: "โหลดไม่สำเร็จ",
    retry: "ลองอีกครั้ง",
    vertical: Object.freeze({ up: "ขึ้นไปชั้นบน", down: "ลงไปชั้นล่าง" }),
  }),
  findMyIcon: "ornament",
  create: Object.freeze({ start: "ประดับต้นคริสต์มาส", cancel: "กลับไปดูต้นคริสต์มาส",
    visit: "ดูต้นไม้", // DRAFT copy (MFW-113, D13)
  }),
  countdown: null,
  // DRAFT copy (MFW-162): the loading screen's status line and greetings.
  loading: Object.freeze({
    status: "กำลังประดับต้นคริสต์มาส…",
    greetings: Object.freeze([
      "สุขสันต์วันคริสต์มาส",
      "ขอให้ความอบอุ่นและรอยยิ้มอยู่กับคุณตลอดเทศกาล",
      "ขอให้ทุกคำอธิษฐานบนต้นไม้นี้เป็นจริง",
    ] as const),
  }),
});

/** MFW-173: the overview's button and its hint in the step panel; only this event has one, so it is not a key of EventCopy. DRAFT. */
export const CHRISTMAS_TREE_OVERVIEW_COPY = Object.freeze({
  button: "ดูต้นไม้ทั้งต้น",
  hint: "แตะต้นคริสต์มาสตรงที่อยากเข้าไปดูใกล้ ๆ",
});

/** MFW-174: the navigator's rail (a slider). Bands count from the star, as the up and down buttons do. DRAFT. */
export const CHRISTMAS_TREE_RAIL_COPY = Object.freeze({
  label: "เลื่อนดูต้นคริสต์มาส",
  value: (band: number, bandCount: number) => `ชั้นที่ ${band} จาก ${bandCount} นับจากยอด`,
  own: "มีของประดับของคุณ",
});

/** MFW-175: the gift button, and the lines when it opens nothing (the pick asks only some bands, so "not found", never "none"). DRAFT. */
export const CHRISTMAS_GIFT_COPY = Object.freeze({
  button: "เปิดของขวัญ สุ่มอ่านคำอธิษฐานของคนอื่น",
  empty: "ยังไม่เจอคำอธิษฐานของคนอื่นให้อ่านในตอนนี้",
  failed: "เปิดของขวัญไม่สำเร็จ ลองอีกครั้ง",
});
