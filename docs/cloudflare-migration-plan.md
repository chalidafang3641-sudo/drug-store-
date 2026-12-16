# แผนและบันทึกการย้าย drug-store จาก Vercel ไป Cloudflare Workers

Repo: `Chalidag7` (`https://github.com/chalidafang3641-sudo/drug-store-.git`, branch `main`)
อัปเดตล่าสุด: **16 ธ.ค. 2026** — สถานะปัจจุบัน: **ย้ายขึ้น Cloudflare Workers และ Cutover แจ้งเตือนเสร็จแล้ว (Phase 1–5 เสร็จสมบูรณ์, รอเก็บกวาด Phase 6)**

---

## สถาปัตยกรรมปัจจุบัน (หลัง Cutover)

```mermaid
flowchart LR
  U1["ผู้ใช้ (ลิงก์ใหม่)"] --> P1["drugstore-ly-devkub-proxy\n(Watcharathat CF)\ndrugstore-ly.devkub.com"]
  U2["ผู้ใช้ (ลิงก์เดิมชั่วคราว)"] --> V["Vercel Project Route Rewrite\n(ladyao/drug-store)\ndrug-store-pi.vercel.app"]
  P1 --> APP["Worker: drugstore-app\n(Chalidafang3641 CF)\nSvelteKit 2 + Svelte 5"]
  V --> APP
  APP -->|D1 Binding DB| D1[("D1: drugstore-production")]
  APP -->|KV Binding IMAGES_KV| KV[("KV: drugstore-images")]
  APP <-->|Service Bindings\nNOTIFY_SCHEDULER / APP| CRON["Worker: drugstore-notification-cron\n+ DO: StoreSchedule"]
  CRON -->|D1 Binding DB| D1
```

### ทรัพยากรที่ใช้งานจริงอยู่ตอนนี้ (ห้ามลบ)

| ส่วน | บัญชี / แพลตฟอร์ม | ชื่อ / ID | หน้าที่ |
|---|---|---|---|
| แอปหลัก + API | Cloudflare (`Chalidafang3641@gmail.com` · `659cc090c9428d0f832e6392b35fd10e`) | Worker `drugstore-app` (`drugstore-app.drugstore-659cc090.workers.dev`) | SvelteKit 2 + Svelte 5 SSR & API ทั้งหมด (`wrangler.jsonc`) |
| ฐานข้อมูลหลัก | Cloudflare (`Chalidafang3641@gmail.com`) | D1 `drugstore-production` (`ea707cc4-0e5e-451c-b768-6ace02167cd0`) | SQLite ฐานข้อมูลหลักของระบบ |
| ที่เก็บรูปภาพ | Cloudflare (`Chalidafang3641@gmail.com`) | KV `drugstore-images` (`bf0b6a1ddaf04e0abcaaceacabbb0b03`) | เก็บโลโก้และรูปยา (แทน R2 ที่ยังไม่ได้เปิดในบัญชีนี้ และแทน Vercel Blob) |
| ตัวตั้งเวลาแจ้งเตือน | Cloudflare (`Chalidafang3641@gmail.com`) | Worker `drugstore-notification-cron` + DO `StoreSchedule` | ปลุก alarm รายวัน (เวลาไทย 08:00) แล้วเรียก `drugstore-app` ผ่าน Service Binding `APP` |
| Proxy โดเมนหลัก | Cloudflare (`Watcharathat@gmail.com` · `2c03e89335523926b319b7b2a02b8094`) | Worker `drugstore-ly-devkub-proxy` + Custom Domain `drugstore-ly.devkub.com` (Zone `devkub.com` · `0876a41a536023d154ae024a15626ced`) | รับทราฟฟิก `https://drugstore-ly.devkub.com/` ส่งต่อไปยัง `drugstore-app` |

### ทรัพยากรชั่วคราว / ของเก่าที่เปิดค้างไว้ช่วงเปลี่ยนผ่าน (รอเคลียร์ใน Phase 6)

| ส่วน | อยู่ที่ไหน | ชื่อ / ID | สถานะปัจจุบัน |
|---|---|---|---|
| Vercel Proxy Route | Vercel (`ladyao/drug-store` · `prj_dUYXfeQUFP0AehtKaaq8n1IyFWsd`) | Route `Cloudflare Workers Proxy` (`ef3df459-64c1-4aeb-990c-b7d5dc61e20d`) | **เปิดใช้งานอยู่ชั่วคราว**: Rewrite `^/(.*)$` → `https://drugstore-app.drugstore-659cc090.workers.dev/$1` เพื่อให้คนเปิด `drug-store-pi.vercel.app` ใช้งานร่วมกับ `drugstore-ly.devkub.com` ได้ทันทีโดยข้อมูล/รูปไม่แยกฝั่ง |
| Vercel CSRF Trusted Origins | โค้ด `svelte.config.js` | `'https://drug-store-pi.vercel.app'`, `'https://drug-store-ladyao.vercel.app'` | อนุญาตให้ฟอร์ม POST จากโดเมน Vercel เดิมผ่าน CSRF ได้ชั่วคราว |
| Vercel Project & Env | Vercel (`ladyao/drug-store`) | `drug-store-pi.vercel.app`, `drug-store-ladyao.vercel.app`, Vercel Blob (`drugs_STORE_ID`), Cron `supabase-keepalive*` | ไม่ได้รับทราฟฟิกแอปแล้ว (ถูก Rewrite ส่งมา Cloudflare หมด) แต่ยังมี project, env เก่า และ Vercel Blob เก็บสำรองโลโก้เดิมอยู่ |
| Neon Integration | Vercel (`ladyao/drug-store`) | `neon-coffee-branch` | ฐานข้อมูล Postgres เก่าก่อนย้ายมา D1 ยังผูก integration ค้างอยู่บน Vercel |
| D1 HTTP Proxy Worker | Cloudflare (`Chalidafang3641@gmail.com`) | Worker `drugstore-d1-service` (`drugstore-d1-service.drugstore-659cc090.workers.dev`) | เคยใช้เป็นตัวกลางให้ Vercel เรียก D1 — ตอนนี้ไม่ถูกเรียกใช้งานแล้วเพราะ `drugstore-app` ต่อ D1 ผ่าน binding ตรง |
| Git Branch เก่า | GitHub (`target`) & Local | Branch `cloudflare-migration` | merge แบบ fast-forward เข้า `main` แล้ว เก็บไว้ชั่วคราว |

---

## สรุปผลการดำเนินการ (Phase 1–5)

- **Phase 1 (เสร็จแล้ว — `367fd03`, `c8f5eec`)**: แยก API ออกจาก Express ไปไว้ `src/lib/server/api.js`, เพิ่ม `src/lib/server/platform.js` รองรับ D1 binding / KV / R2 / `runtimeVar`, แก้ `login` cookie `secure: url.protocol === 'https:'`, เปลี่ยน Excel เป็น `write-excel-file` (Web/JSZip), เพิ่ม unit tests รวม 29 เคสผ่านครบ
- **Phase 2 (เสร็จแล้ว — `2682dba`)**: ติดตั้ง `@sveltejs/adapter-cloudflare@7.2.10` + `wrangler@^4.173.0`, สร้าง `wrangler.jsonc`, `src/app.d.ts`, `worker-configuration.d.ts`, ทดสอบใน `wrangler dev --local` ผ่านครบทุก flow
- **Phase 3 (เสร็จแล้ว — `d50b927`)**: ใช้ D1 เดิม `drugstore-production`, สร้าง KV `drugstore-images` (แทน R2 ที่ยังไม่ได้เปิดบนบัญชี `Chalidafang3641`), คัดลอกโลโก้โรงพยาบาล 1 ไฟล์จาก Vercel Blob ไป KV (9,350 bytes, SHA-256 ตรงกัน)
- **Phase 4 (เสร็จแล้ว — `d50b927`)**: deploy `drugstore-app` + `drugstore-ly-devkub-proxy` ผูก `https://drugstore-ly.devkub.com/`, ทดสอบครบ 10 flow จริง (`bcryptjs` ใช้ ~177ms CPU บน edge ผ่านไม่ติด limit, 0 exceptions) และลบข้อมูลทดสอบหมดแล้ว
- **Phase 5 (เสร็จแล้ว — `ff67d5b` + Vercel Proxy Route)**:
  - ย้าย `drugstore-notification-cron` มาเรียก `drugstore-app` ผ่าน Service Binding `APP` + ตั้ง `NOTIFICATION_URL` เป็น `https://drugstore-ly.devkub.com/api/notifications/scheduled`
  - หมุน secret ชุดใหม่ตรงกันทั้งสอง Worker (`CONTROL_KEY`/`NOTIFY_CONTROL_KEY`, `NOTIFY_SCHEDULE_SECRET`, `CRON_SECRET`)
  - ทดสอบ `GET /api/notifications/schedule-status` ได้ `{"time":"08:00","next":1797382800000,"state":"active"}`
  - ตั้ง Vercel Project Route Rewrite (`Cloudflare Workers Proxy`) + เพิ่มโดเมน Vercel ใน `csrf.trustedOrigins` เพื่อให้ใช้งานได้พร้อมกันทั้ง `https://drug-store-pi.vercel.app` และ `https://drugstore-ly.devkub.com/` และทดสอบทั้ง 2 ลิงก์ผ่านครบแล้ว

---

## Phase 6 — คู่มือเก็บกวาดเมื่อพร้อมเลิกใช้ Vercel

### ขั้นที่ 6.1 — ช่วงเริ่มแจ้งทีมงานเปลี่ยนลิงก์ (เปลี่ยนจาก Proxy เป็น Redirect)
เมื่อแจ้งทีมงานให้เปลี่ยนไปใช้ `https://drugstore-ly.devkub.com/` แล้ว สามารถเปลี่ยนกฎบน Vercel จาก Rewrite เป็น Redirect 308 เพื่อให้คนที่กด bookmark เก่าเด้งมาลิงก์ใหม่อัตโนมัติ:
```bash
cd Chalidag7
vercel routes edit "Cloudflare Workers Proxy" \
  --action redirect --status 308 \
  --dest 'https://drugstore-ly.devkub.com/$1' --yes
vercel routes publish --yes
```

### ขั้นที่ 6.2 — ลบทรัพยากรคลาวด์ที่ไม่ใช้แล้ว (หลังทุกคนย้ายมา `drugstore-ly.devkub.com` ครบ 1–2 สัปดาห์)
- [ ] **ลบ Worker `drugstore-d1-service`** (บัญชี `Chalidafang3641@gmail.com`):
  ```bash
  CLOUDFLARE_ACCOUNT_ID=659cc090c9428d0f832e6392b35fd10e npx wrangler delete drugstore-d1-service
  ```
- [ ] **ปิด/ลบโปรเจกต์ Vercel `ladyao/drug-store`** (`prj_dUYXfeQUFP0AehtKaaq8n1IyFWsd`):
  - ลบ Vercel Project Route `Cloudflare Workers Proxy` (หรือลบทั้งโปรเจกต์ `drug-store` ใน Vercel Dashboard)
  - ลบ Vercel Blob store (`drugs_STORE_ID`) หลังจากยืนยันว่าโลโก้และรูปยาทั้งหมดอยู่บน Cloudflare KV `drugstore-images` เรียบร้อย
  - ถอด integration **Neon (`neon-coffee-branch`)** ใน Vercel Dashboard (หากไม่ต้องการเก็บ Postgres เก่าไว้สำรองแล้ว)

### ขั้นที่ 6.3 — ลบโค้ดและ dependency เก่าใน Repo
- [ ] ถอด `'https://drug-store-pi.vercel.app'` และ `'https://drug-store-ladyao.vercel.app'` ออกจาก `csrf.trustedOrigins` ใน `svelte.config.js` แล้ว deploy `drugstore-app` ใหม่
- [ ] ถอด `@sveltejs/adapter-vercel` และ `@vercel/blob` ออกจาก `package.json` และให้ `svelte.config.js` เหลือเฉพาะ `@sveltejs/adapter-cloudflare`
- [ ] ลบไฟล์/โค้ดที่ไม่ใช้แล้ว:
  - `vercel.json` และโฟลเดอร์ `.vercel/`
  - `cloudflare/d1/` (ซอร์สโค้ดของ `drugstore-d1-service`)
  - `src/routes/api/cron/supabase-keepalive/` และ `src/routes/api/cron/supabase-keepalive-evening/`
  - `src/lib/server/keepalive.js` และ `scripts/supabase-keepalive.mjs`
  - โค้ด fallback `@vercel/blob` ใน `src/lib/server/blob-storage.js` และ `src/lib/server/api-helpers.js`
  - โค้ด HTTP fallback `D1_SERVICE_URL` ใน `src/lib/server/d1.js`
  - (ถ้าไม่รัน Postgres ในเครื่องแล้ว) ถอด `pg`, `src/lib/supabaseClient.js`, `docker-compose.yml`, `supabase/`
- [ ] อัปเดตเทสต์ที่อ้างถึง `vercel.json` หรือ `@vercel/blob` (`tests/notification-schedule-sync.test.mjs`, `tests/blob-storage.test.mjs`) แล้วรัน `node --test tests/*.test.mjs && npm run cf:build`
- [ ] ลบ branch เก่า `cloudflare-migration` ทั้ง local และ remote (`git branch -d cloudflare-migration && git push target --delete cloudflare-migration`)
