# ระบบจัดการเบิกจ่ายวัสดุ สำนักงานปศุสัตว์อำเภอบ้านโฮ่ง

ระบบจัดการคลังและเบิกจ่ายวัสดุสำนักงาน อุปกรณ์ ยา และวัคซีน เชื่อมต่อฐานข้อมูลกับ **Google Sheets** ผ่าน Backend API (ไม่ต้องให้ผู้ใช้ล็อกอินบัญชี Google — เข้ามาถึงหน้า **เข้าสู่ระบบ / สมัครสมาชิกด้วย PIN 4 หลัก** ได้ทันที)

รองรับการนำไปเชื่อมกับ **GitHub** และ Deploy บน **Vercel** เพื่อใช้งานออนไลน์ได้ทันที

## 1. เตรียมการเชื่อมต่อ Google Sheets (ทำครั้งเดียว)

เลือกวิธีใดวิธีหนึ่งต่อไปนี้:

### วิธีที่ A: Google Apps Script Web App (แนะนำ · ฟรี · ง่ายที่สุด)
1. เปิดไฟล์ Google Sheets (`Disbursement`) ของสำนักงาน
2. ไปที่เมนู **ส่วนขยาย (Extensions) > Apps Script**
3. ลบโค้ดเดิมแล้วคัดลอกโค้ดจากไฟล์ `google-apps-script/Code.gs` ไปวาง แล้วกดบันทึก
4. กด **ทำให้ใช้งานได้ (Deploy) > การทำให้ใช้งานได้รายการใหม่ (New deployment)**
5. เลือกประเภทเป็น **เว็บแอป (Web app)**
   - เรียกใช้ในฐานะ: **ฉัน (Me)**
   - ผู้ที่มีสิทธิ์เข้าถึง: **ทุกคน (Anyone)**
6. คัดลอก **Web App URL** ที่ได้นำไปตั้งค่าใน Environment Variable ชื่อ `GOOGLE_APPS_SCRIPT_URL`

> หากต้องการตั้งรหัสผ่านลับเพิ่ม ให้ใส่ข้อความเดียวกันในตัวแปร `EXPECTED_SECRET` ใน `Code.gs` และใน Environment Variable `GOOGLE_APPS_SCRIPT_SECRET`

### วิธีที่ B: Google Service Account
1. สร้าง Service Account ใน Google Cloud Console และเปิดใช้งาน **Google Sheets API**
2. แชร์ไฟล์ Google Sheets ให้กับอีเมลของ Service Account ด้วยสิทธิ์ **Editor**
3. ตั้งค่า Environment Variables:
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `GOOGLE_PRIVATE_KEY`

## 2. นำขึ้น GitHub และ Deploy บน Vercel

1. Push โค้ดโปรเจกต์นี้ขึ้น Repository บน GitHub
2. เข้าเว็บไซต์ [Vercel](https://vercel.com) -> **Add New Project** -> เลือก Repository นี้
3. ไปที่ **Settings > Environment Variables** แล้วเพิ่มค่าต่อไปนี้:
   - `GOOGLE_SPREADSHEET_ID` = `1ApwdHGfQmwJ9hDrD9Pw7oY0dBRc-kRRMcx31gdKn9N8`
   - `GOOGLE_APPS_SCRIPT_URL` = *(Web App URL จากขั้นตอนที่ 1)*
   - `SESSION_SECRET` = *(ข้อความสุ่มยาวอย่างน้อย 16 ตัวอักษร)*
4. กด **Deploy**

เมื่อเข้าหน้าเว็บครั้งแรก สามารถกดปุ่ม **เตรียมแผ่นงานอัตโนมัติ** เพื่อให้ระบบสร้างแผ่นงาน `user`, `stock`, `disbursement`, `logs` พร้อมหัวตารางให้ครบถ้วน และสมัครบัญชีแรกเป็น **ผู้ดูแลระบบ (Admin)** ได้ทันที

## 3. โครงสร้างแผ่นงานใน Google Sheets
- **`user`**: `ชื่อ-นามสกุล`, `ชื่อเล่น`, `เบอร์โทร`, `user`, `pin`, `สิทธิ์`, `วันที่สมัคร`, `สถานะ`
- **`stock`**: `วันที่`, `เวลา`, `ชื่อวัสดุ`, `จำนวน`, `ผู้เพิ่ม`, `หมวดหมู่`, `หน่วยนับ`, `จำนวนตั้งต้น`, `วันหมดอายุ`, `จุดจัดเก็บ`, `หมายเหตุ`, `รหัสวัสดุ`
- **`disbursement`**: บันทึกคำขอเบิกและสถานะการอนุมัติ (ตัดสต็อกอัตโนมัติเมื่อ Admin อนุมัติ)
- **`logs`**: ประวัติการใช้งานระบบ

> ระบบจะเก็บไฟล์ `.env` และ Secrets ไว้ฝั่งเซิร์ฟเวอร์เท่านั้น ไม่มีคีย์ลับฝังอยู่ในโค้ดหน้าเว็บ และรหัส PIN ของผู้สมัครใหม่จะถูกเข้ารหัสแบบปลอดภัย (`scrypt`) ก่อนบันทึกลงแผ่นงาน (และยังรองรับ PIN ตัวเลข 4 หลักแบบเดิมที่กรอกตรงใน Google Sheets ได้ด้วย)
