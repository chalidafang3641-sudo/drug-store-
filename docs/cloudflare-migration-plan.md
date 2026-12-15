# แผนย้าย drug-store จาก Vercel ไป Cloudflare Workers

Branch: `cloudflare-migration` (แยกจาก `main` @ `cce297c`) · repo: [Chalidag7](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7)

## เป้าหมาย
- รันแอป SvelteKit บน Cloudflare Workers บัญชีเดียวกับ D1 (`Chalidafang3641@gmail.com's Account`)
- ต่อ D1 ผ่าน binding ตรง ไม่ต้องผ่าน Worker `drugstore-d1-service`
- เก็บรูปใน R2 แทน Vercel Blob
- ระหว่างย้าย Vercel ต้องใช้งานได้ตามปกติ (deploy คู่ขนาน) และย้อนกลับได้ทันที

```mermaid
flowchart LR
  subgraph now["ตอนนี้"]
    U1["ผู้ใช้"] --> V["Vercel sin1"]
    V -->|HTTP + key| W1["drugstore-d1-service"]
    W1 --> D1a[("D1")]
    V --> B["Vercel Blob"]
    N1["notification-cron"] -->|HTTP| V
  end
  subgraph after["หลังย้าย"]
    U2["ผู้ใช้"] --> CF["Worker: drugstore-app"]
    CF -->|binding| D1b[("D1")]
    CF -->|binding| R2[("R2")]
    N2["notification-cron"] -->|HTTP| CF
  end
```

> [!IMPORTANT]
> ต้องตัดสินใจก่อนเริ่ม Phase 4
> 1. **แผน Workers Paid (\$5/เดือน)** แผนฟรีให้ CPU 10ms ต่อ request แต่ตอนล็อกอินใช้ `bcryptjs` (cost 10) ซึ่งน่าจะใช้ CPU เกิน จะวัดจริงใน Phase 4
> 2. **URL**: `drugstore-app.drugstore-659cc090.workers.dev` หรือโดเมนของตัวเอง
> 3. **push branch** `cloudflare-migration` ขึ้น GitHub ไหม (ตอนนี้อยู่ในเครื่องเท่านั้น)

---

## Phase 1 — Refactor ให้โค้ดรันได้ทั้ง Vercel และ Cloudflare
ทุกข้อใน phase นี้ต้องไม่ทำให้ Vercel พัง

| # | งาน | ไฟล์ |
|---|---|---|
| 1.1 | ย้าย `handleApiPayload`, `route()` และฟังก์ชัน `api*` ทั้งหมดไปไว้ไฟล์ใหม่ `src/lib/server/api.js` ส่วน `server/index.js` เหลือแค่ Express (ใช้ตอน dev ในเครื่อง) ที่ import จากไฟล์ใหม่ แล้วเปลี่ยน import ใน 14 ไฟล์ที่เรียกใช้ | [server/index.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/server/index.js), `src/hooks.server.js`, `src/routes/**` |
| 1.2 | D1 รองรับ 3 แบบ: (ก) binding `platform.env.DB` บน Cloudflare (ข) HTTP ผ่าน `D1_SERVICE_URL` บน Vercel (ค) `node:sqlite` สำหรับเทสต์ โดยให้ `hooks.server.js` ส่ง binding ให้ทุก request | [d1.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/lib/server/d1.js), [hooks.server.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/hooks.server.js) |
| 1.3 | ทำชั้นกลางสำหรับเก็บรูป: มี binding R2 (`IMAGES`) ก็ใช้ R2 ไม่มีก็ใช้ Vercel Blob โดย **ใช้ key เดิม** `drugstore-images/...` ทำให้ไม่ต้องแก้ค่า `logo_file_id` / `image_file_id` ใน DB | [blob-storage.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/lib/server/blob-storage.js), [api-helpers.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/lib/server/api-helpers.js) |
| 1.4 | ให้ `dotenv`, `pg`, `node:path`, `fileURLToPath` และโฟลเดอร์ `uploads/` ทำงานเฉพาะในเครื่อง เมื่อ `DATABASE_DRIVER=d1` ไม่ต้องโหลด `pg` | [postgres.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/lib/server/postgres.js), [api-runtime.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/lib/server/api-runtime.js) |
| 1.5 | เปลี่ยนจุดที่เช็ค `process.env.VERCEL` ให้เช็คว่ารันบน server จริงหรือไม่ (เช่นใช้ตัวแปร `RUNTIME=local`) เพื่อไม่ให้ Workers ไปเขียนไฟล์ลงดิสก์ | d1.js, api-helpers.js, postgres.js |
| 1.6 | cookie `tw_token` ให้ใช้ `secure: url.protocol === 'https:'` แทนการเช็ค `NODE_ENV` | [login/+page.server.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/routes/login/+page.server.js) |
| 1.7 | ไฟล์ Excel: ลองใช้ `write-excel-file` (ตัว default ที่ไม่พึ่ง Node) แทน `/node` แล้วเทียบว่าไฟล์ที่ได้เหมือนเดิม | [settings/report/+server.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/src/routes/settings/report/+server.js) |
| 1.8 | เพิ่มเทสต์: d1.js ผ่าน binding ปลอม, เก็บรูปผ่าน R2 ปลอม และให้เทสต์เดิม 26 ตัวยังผ่าน | `tests/` |

**ตรวจก่อนไป phase ถัดไป:** `node --test tests/*.test.mjs`, `npm run check:svelte`, `npm run build` ผ่าน และ deploy preview ขึ้น Vercel แล้ว smoke test ผ่าน

## Phase 2 — ตั้งค่า Cloudflare (ยังไม่ deploy)

| # | งาน |
|---|---|
| 2.1 | ติดตั้ง `@sveltejs/adapter-cloudflare@^7.2.10` (รุ่นล่าสุดที่รองรับ SvelteKit 2 ส่วนรุ่น 8 ขึ้นไปต้องใช้ Kit 3) และอัปเดต `wrangler` เป็น 4.x ล่าสุด |
| 2.2 | ให้ [svelte.config.js](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/svelte.config.js) เลือก adapter อัตโนมัติ: ถ้ามี `process.env.VERCEL` ใช้ adapter-vercel ไม่มีใช้ adapter-cloudflare จะได้ deploy คู่ขนานจาก branch เดียว |
| 2.3 | สร้าง `wrangler.jsonc`: `name: drugstore-app`, `compatibility_date` ล่าสุด, `compatibility_flags: ["nodejs_compat"]` (ให้ `process.env` ใช้ได้), main/assets ตาม adapter, `d1_databases` → binding `DB` = `drugstore-production`, `r2_buckets` → binding `IMAGES`, `observability.enabled`, `vars.DATABASE_DRIVER = "d1"` |
| 2.4 | เพิ่มชนิดข้อมูล `App.Platform` ใน `src/app.d.ts` และเพิ่ม script `cf:dev` (`wrangler dev`), `cf:deploy` |
| 2.5 | build ด้วย adapter-cloudflare แล้วรัน `wrangler dev` กับ D1 สำเนาในเครื่อง (ไม่แตะข้อมูลจริง) |

## Phase 3 — ข้อมูล
| # | งาน |
|---|---|
| 3.1 | D1 ใช้ตัวเดิม `drugstore-production` ไม่ต้องย้ายข้อมูล |
| 3.2 | สร้าง R2 bucket `drugstore-images` (private) |
| 3.3 | คัดลอกไฟล์จาก Vercel Blob ไป R2 โดยใช้ key เดิม ตอนนี้มีแค่ **โลโก้ 1 ไฟล์** (รูปยาทั้ง 100 รายการยังไม่มีรูป) และตรวจ SHA-256 ให้ตรงกัน |

## Phase 4 — Deploy คู่ขนานบน workers.dev
| # | งาน |
|---|---|
| 4.1 | ตั้ง secret ด้วย `wrangler secret put`: `NOTIFY_CONTROL_URL`, `NOTIFY_CONTROL_KEY`, `NOTIFY_SCHEDULE_SECRET`, `CRON_SECRET`, `PUBLIC_BASE_URL` (ไม่ต้องใช้ `D1_SERVICE_*`, `POSTGRES_*`, `drugs_*` แล้ว) |
| 4.2 | `wrangler deploy` ไปที่ `drugstore-app.drugstore-659cc090.workers.dev` |
| 4.3 | ทดสอบด้วยบัญชีชั่วคราวเหมือนรอบที่แล้ว (ดูรายการทดสอบด้านล่าง) แล้วลบข้อมูลทดสอบทั้งหมด |
| 4.4 | วัด CPU ตอนล็อกอินจาก Workers Observability เพื่อยืนยันว่าต้องใช้แผน Paid |

## Phase 5 — Cutover
| # | งาน |
|---|---|
| 5.1 | เปลี่ยน `NOTIFICATION_URL` ใน [notification-cron/wrangler.jsonc](file:///Users/watcharathatsrithanesiganon/Documents/GitHub/drugstore/Chalidag7/cloudflare/notification-cron/wrangler.jsonc) ให้ชี้ไปที่ URL ใหม่ แล้ว deploy (เป็น service binding ได้ภายหลัง) |
| 5.2 | (ถ้าใช้โดเมนของตัวเอง) ผูก custom domain กับ `drugstore-app` |
| 5.3 | แจ้งผู้ใช้เปลี่ยนลิงก์ และเฝ้าดู error ใน D1 table `errors` + Workers Observability 1–3 วัน |
| 5.4 | merge `cloudflare-migration` เข้า `main` |

## Phase 6 — เก็บกวาด (หลังใช้งานจริงได้ 1–2 สัปดาห์)
- ปิด Vercel project `ladyao/drug-store` และลบ Worker `drugstore-d1-service` (secret `D1_SERVICE_KEY` จะไม่ได้ใช้แล้ว)
- ลบ `@sveltejs/adapter-vercel`, `@vercel/blob`, `vercel.json`, route `api/cron/supabase-keepalive*`, `keepalive.js` และส่วนที่เหลือของ Supabase/Postgres (`pg`, `supabaseClient.js`) ถ้าไม่ใช้ในเครื่องแล้ว
- ถอด integration Neon (`neon-coffee-branch`) ใน Vercel

## รายการทดสอบ (ใช้ทั้ง Phase 1 preview และ Phase 4)
- [ ] ล็อกอิน / ออกจากระบบ / เปลี่ยนรหัสผ่าน / cookie มี `Secure`
- [ ] Dashboard: สรุปยอด แบ่งหน้า ตัวกรองหมดอายุ ยาสต็อกต่ำ
- [ ] รับเข้า: ยาที่บังคับ Lot (ไม่กรอก → เตือน, กรอก → สำเร็จ), รวม Lot เดิม, สแกนบาร์โค้ด
- [ ] ยาแต่ละจุด: ตัดจ่าย / แลกยา (ย้ายจุด)
- [ ] ตรวจนับ (ปรับยอด)
- [ ] ตั้งค่า: เพิ่ม/แก้ยา, อัปโหลดรูปยา (ไป R2), โลโก้แสดงผล, สถานที่, ผู้ใช้, สวิตช์ Lot
- [ ] รายงานพิมพ์, ดาวน์โหลด `.xlsx` (เปิดใน Excel ได้), ส่งออก CSV
- [ ] แจ้งเตือน: บันทึกเวลาแล้วสถานะ schedule เป็น `active`, กดส่งทดสอบ LINE/Telegram
- [ ] D1 table `errors` ว่าง และ Observability ไม่มี exception

## ย้อนกลับ (Rollback)
- ช่วงคู่ขนาน (Phase 4–5) Vercel ยังทำงานอยู่ ใช้ฐานข้อมูล D1 ตัวเดียวกัน จึงไม่มีข้อมูลแตกเป็นสองชุด
- ถ้ามีปัญหาหลัง cutover: เปลี่ยน `NOTIFICATION_URL` กลับเป็น `drug-store-pi.vercel.app` และให้ผู้ใช้กลับไปใช้ลิงก์เดิม
- โลโก้ยังอยู่ใน Vercel Blob จนกว่าจะถึง Phase 6

## ความเสี่ยง
| ความเสี่ยง | วิธีรับมือ |
|---|---|
| bcrypt ใช้ CPU เกิน limit ของแผนฟรี | ใช้แผน Paid หรือเปลี่ยนไปใช้ PBKDF2 ของ WebCrypto (ต้อง rehash ตอนผู้ใช้ล็อกอิน) |
| ไลบรารีบางตัวรันบน Workers ไม่ได้ (`write-excel-file`, `bcryptjs`) | ตรวจตอน `wrangler dev` ใน Phase 2.5 ก่อน deploy จริง |
| `process.env` ไม่มีค่าในบางจุด | ใช้ `nodejs_compat` + compatibility date ล่าสุด ถ้ายังไม่ได้ เปลี่ยนไปใช้ `$env/dynamic/private` |
| Vercel พังระหว่าง refactor | ทุกข้อใน Phase 1 ต้องผ่าน Vercel preview ก่อน |
