import { DISPLAY_NAME_FALLBACK } from "@/config/wish.config";
import type { EventCopy } from "./eventCopy.config";

/**
 * DRAFT Thai copy (MFW-134, L17 17.9). Only the strings the plan/AC name are from the plan; the rest are adapted from the
 * Christmas wording (ornament→star, hang→send, tree→sky) and are DRAFT; the owner reviews from results.
 */
export const NEW_YEAR_COPY: EventCopy = Object.freeze({
  flowSteps: Object.freeze({
    CUSTOMIZE_OBJECT: Object.freeze({ title: "แต่งดาวแห่งการเริ่มต้น", hint: null }),
    WRITE_WISH: Object.freeze({ title: "เขียนคำอธิษฐาน", hint: null }),
    RITUAL_RELEASE: Object.freeze({
      title: "ส่งดาว",
      hint: "ปัดดาวขึ้นฟ้า หรือกดปุ่มส่งดาว",
    }),
    SHARED_WORLD_EXPLORE: Object.freeze({
      title: "ท้องฟ้าแห่งคำอธิษฐาน",
      hint: "ลากเพื่อเลื่อนดูท้องฟ้า แตะดาวเพื่อเลือก",
    }),
  }),
  customizer: Object.freeze({
    panelLabel: "แต่งดาวแห่งการเริ่มต้น",
    designGroupLabel: "แบบดาว",
    viewGroupLabel: "มุมมอง",
    rotateLeft: "หมุนซ้าย",
    rotateRight: "หมุนขวา",
    zoomIn: "ซูมเข้า",
    zoomOut: "ซูมออก",
    done: "ถัดไป",
    gestureHint: "ลากเพื่อหมุนดาว ใช้สองนิ้วเพื่อซูม",
  }),
  ritual: Object.freeze({
    panelLabel: "ส่งดาว",
    hint: "ปัดดาวขึ้นฟ้า หรือกดปุ่มส่งดาว",
    releaseButton: "ส่งดาว",
    releasing: "กำลังส่งดาว…",
    dropOnWater: "เลือกตำแหน่งดาวบนท้องฟ้าเพื่อส่ง",
    errors: Object.freeze({
      network: "เชื่อมต่อไม่ได้ ลองกดส่งดาวอีกครั้ง",
      timeout: "เชื่อมต่อไม่ได้ ลองกดส่งดาวอีกครั้ง",
      unavailable: "ยังบันทึกดาวไม่ได้ในขณะนี้ ลองใหม่อีกครั้งภายหลัง",
      event_closed: "ช่วงเวลาส่งดาวของเทศกาลนี้ปิดแล้ว",
      rejected: "บันทึกดาวไม่สำเร็จ ลองอีกครั้ง",
      invalid_response: "บันทึกดาวไม่สำเร็จ ลองอีกครั้ง",
      unexpected: "บันทึกดาวไม่สำเร็จ ลองอีกครั้ง",
      rate_limited: "รอสักครู่นะ แล้วกดส่งดาวอีกครั้ง",
    }),
  }),
  wish: Object.freeze({
    title: "เขียนคำอธิษฐาน",
    textLabel: "คำอธิษฐานหรือคำอวยพร",
    textPlaceholder: "เขียนสิ่งที่อยากขอ หรือคำอวยพรสำหรับปี 2027 ที่อยากส่งขึ้นท้องฟ้า",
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
    dialogTitle: "ดาวบนท้องฟ้า",
    wishHeading: "คำอธิษฐาน",
    fromLabel: "จาก",
    close: "ปิด",
    reportRateLimited: "รอสักครู่นะ แล้วลองส่งรายงานอีกครั้ง",
  }),
  myCreations: Object.freeze({
    openButton: "ค้นหาของฉัน",
    title: "ดาวของฉัน",
    searching: "กำลังค้นหาดาวของคุณ…",
    found: "พบดาวของคุณแล้ว",
    notFound: "ไม่พบดาวดวงนี้บนท้องฟ้าแล้ว",
    failed: "ค้นหาไม่สำเร็จ ลองอีกครั้ง",
  }),
  ownerWish: Object.freeze({
    heading: "คำอธิษฐานส่วนตัวของฉัน",
    deviceOnlyNote: "เปิดอ่านได้เฉพาะบนอุปกรณ์ที่ส่งดาวดวงนี้",
    reveal: "อ่านคำอธิษฐานส่วนตัว",
    revealing: "กำลังเปิด…",
    hide: "ซ่อนข้อความ",
    none: "ไม่พบคำอธิษฐานส่วนตัวของดาวดวงนี้บนอุปกรณ์นี้",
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
    notFound: "เปลี่ยนไม่ได้ ไม่พบดาวดวงนี้ของอุปกรณ์นี้แล้ว",
    failed: "เปลี่ยนไม่สำเร็จ ลองอีกครั้ง",
  }),
  sceneTapHint: "แตะอะไรก็ได้ในฉาก เพื่อเล่นได้เลย",
  zoneNav: Object.freeze({
    navLabel: "กลุ่มดาว",
    upstream: "กลุ่มดาวก่อนหน้า",
    downstream: "กลุ่มดาวถัดไป",
    loading: "กำลังโหลด…",
    error: "โหลดไม่สำเร็จ",
    retry: "ลองอีกครั้ง",
    vertical: Object.freeze({ up: "ขึ้นไปบนท้องฟ้า", down: "ลงมาที่ลาน" }),
  }),
  findMyIcon: "star",
  create: Object.freeze({
    start: "แต่งดาวแห่งการเริ่มต้น",
    cancel: "กลับไปดูท้องฟ้า",
    visit: "ดูท้องฟ้า", // AC 17.20 (MFW-145), DRAFT
  }),
  countdown: Object.freeze({
    chip: "อีก {days} วัน {time} สู่ปี 2027",
    hoursUnit: "ชั่วโมง",
    minutesUnit: "นาที",
    secondsUnit: "วินาที",
    finalMinute: "อีก {seconds} วินาทีสู่ปี 2027",
    thaiTimeNote: "เวลาประเทศไทย",
    greeting: "สวัสดีปีใหม่ 2027",
    // DRAFT copy (MFW-177).
    replay: "ดูโชว์เที่ยงคืนอีกครั้ง",
    stopReplay: "หยุดโชว์",
  }),
  // DRAFT copy (MFW-162): the loading screen's status line and greetings.
  loading: Object.freeze({
    status: "กำลังจุดดาวบนท้องฟ้า…",
    greetings: Object.freeze([
      "สวัสดีปีใหม่ 2027",
      "ขอให้ปีใหม่นี้เต็มไปด้วยความสุขและสุขภาพแข็งแรง",
      "ขอให้ทุกคำอธิษฐานที่ส่งขึ้นฟ้าเป็นจริง",
    ] as const),
  }),
});

/**
 * MFW-176: the still button of the shooting star, and the lines when it opens nothing (the search asks only some zones, so "not found",
 * never "none"). Only this event has one, so it is not a key of EventCopy. DRAFT.
 */
export const NEW_YEAR_SHOOTING_STAR_COPY = Object.freeze({
  button: "ตามดาวตก สุ่มอ่านคำอธิษฐานของคนอื่น",
  empty: "ยังไม่เจอคำอธิษฐานของคนอื่นให้อ่านในตอนนี้",
  failed: "ตามดาวตกไม่สำเร็จ ลองอีกครั้ง",
});
