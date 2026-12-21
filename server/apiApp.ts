import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createSessionToken,
  hashPin,
  verifyPin,
  verifySessionToken,
  type SessionPayload,
} from './authTokens.ts';
import {
  appendLogServer,
  appendRowsServer,
  BackendSheetsError,
  deleteRowServer,
  ensureRequiredTabsServer,
  fetchRawWorkspace,
  getBackendMode,
  getNowDate,
  getNowTime,
  getSpreadsheetId,
  updateRowServer,
} from './sheetsBackend.ts';
import type { MaterialCategory, UserRole } from '../src/types.ts';

declare global {
  namespace Express {
    interface Request {
      session?: SessionPayload;
    }
  }
}

const VALID_CATEGORIES: MaterialCategory[] = [
  'วัสดุสำนักงาน',
  'อุปกรณ์',
  'ยา',
  'วัคซีน',
  'อื่นๆ',
];

function sanitizeCategory(raw: unknown): MaterialCategory {
  const str = String(raw || '').trim();
  return (VALID_CATEGORIES as string[]).includes(str)
    ? (str as MaterialCategory)
    : 'อื่นๆ';
}

function generateCode(category: MaterialCategory, count: number): string {
  const map: Record<MaterialCategory, string> = {
    'วัสดุสำนักงาน': 'OFF',
    'อุปกรณ์': 'EQP',
    'ยา': 'MED',
    'วัคซีน': 'VAC',
    'อื่นๆ': 'OTH',
  };
  return `${map[category] || 'MAT'}-${String(count + 1).padStart(4, '0')}`;
}

function generateReqId(): string {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `REQ-${yy}${mm}${dd}-${rand}`;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = verifySessionToken(extractBearer(req));
  if (!session) {
    res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.session?.role !== 'admin') {
      res.status(403).json({ error: 'สิทธิ์ไม่เพียงพอ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น' });
      return;
    }
    next();
  });
}

function asyncHandler(
  fn: (req: Request, res: Response) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Health endpoint
  router.get('/health', (_req, res) => {
    const mode = getBackendMode();
    res.json({
      ok: true,
      configured: mode !== 'unconfigured',
      mode,
      spreadsheetId: getSpreadsheetId(),
    });
  });

  // Public bootstrap status (NEVER returns user list, phone numbers, or PINs!)
  router.get(
    '/auth/status',
    asyncHandler(async (_req, res) => {
      const mode = getBackendMode();
      if (mode === 'unconfigured') {
        res.json({
          configured: false,
          mode,
          spreadsheetId: getSpreadsheetId(),
          hasUsers: false,
          hasAdmin: false,
          sheetTitle: 'Disbursement',
          missingTabs: [],
        });
        return;
      }

      const raw = await fetchRawWorkspace();
      const missingTabs = (['user', 'stock', 'disbursement'] as const).filter(
        (key) => !raw.metadata.resolvedTabs[key]
      );
      const hasAdmin = raw.users.some(
        (u) => u.role === 'admin' && u.status === 'active'
      );

      res.json({
        configured: true,
        mode,
        spreadsheetId: raw.metadata.spreadsheetId,
        sheetTitle: raw.metadata.title,
        hasUsers: raw.users.length > 0,
        hasAdmin,
        missingTabs,
      });
    })
  );

  // Initialize missing spreadsheet tabs & headers
  router.post(
    '/sheets/init',
    asyncHandler(async (req, res) => {
      const raw = await fetchRawWorkspace();
      const missingTabs = (['user', 'stock', 'disbursement'] as const).filter(
        (key) => !raw.metadata.resolvedTabs[key]
      );
      const session = verifySessionToken(extractBearer(req));
      if (missingTabs.length === 0 && session?.role !== 'admin') {
        res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น' });
        return;
      }
      await ensureRequiredTabsServer();
      res.json({ ok: true });
    })
  );

  // Login with user + 4-digit PIN verified on server
  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      const username = String(req.body?.username || '').trim();
      const pin = String(req.body?.pin || '').trim();

      if (!username) {
        res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้ (user)' });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: 'กรุณากรอกรหัส PIN เป็นตัวเลข 4 หลัก' });
        return;
      }

      const raw = await fetchRawWorkspace();
      const found = raw.users.find(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );
      if (!found) {
        res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัส PIN ไม่ถูกต้อง' });
        return;
      }
      if (found.status === 'inactive') {
        res.status(403).json({ error: 'บัญชีนี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ' });
        return;
      }
      if (!verifyPin(pin, found.storedPin)) {
        res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัส PIN ไม่ถูกต้อง' });
        return;
      }

      const token = createSessionToken({
        username: found.username,
        fullName: found.fullName,
        nickname: found.nickname,
        role: found.role,
        rowIndex: found.rowIndex,
      });

      const { storedPin: _ignored, ...safeUser } = found;
      res.json({ token, user: safeUser });
    })
  );

  // Register new user into Google Sheets `user` tab
  router.post(
    '/auth/register',
    asyncHandler(async (req, res) => {
      const fullName = String(req.body?.fullName || '').trim();
      const nickname = String(req.body?.nickname || '').trim();
      const phone = String(req.body?.phone || '').trim().replace(/\s+/g, '');
      const username = String(req.body?.username || '').trim().replace(/\s+/g, '');
      const pin = String(req.body?.pin || '').trim();
      const requestedRole = String(req.body?.role || 'user').trim().toLowerCase();

      if (!fullName || !nickname) {
        res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุล และชื่อเล่นให้ครบถ้วน' });
        return;
      }
      if (!phone || phone.length < 9) {
        res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง' });
        return;
      }
      if (username.length < 3 || username.length > 40) {
        res.status(400).json({ error: 'ชื่อผู้ใช้ต้องมีความยาว 3–40 ตัวอักษร' });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: 'กรุณากำหนดรหัส PIN เป็นตัวเลข 4 หลักเท่านั้น' });
        return;
      }

      let raw = await fetchRawWorkspace();
      if (!raw.metadata.resolvedTabs.user) {
        await ensureRequiredTabsServer();
        raw = await fetchRawWorkspace();
      }
      const userTab = raw.metadata.resolvedTabs.user;
      if (!userTab) {
        throw new BackendSheetsError('ไม่พบแผ่นงาน user ใน Google Sheets', 500);
      }

      if (raw.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        res.status(409).json({ error: `ชื่อผู้ใช้ "${username}" มีอยู่ในระบบแล้ว กรุณาใช้ชื่ออื่น` });
        return;
      }

      const hasAdmin = raw.users.some(
        (u) => u.role === 'admin' && u.status === 'active'
      );
      // Only allow creating an Admin via self-registration if NO active admin exists yet
      const assignedRole: UserRole =
        !hasAdmin && requestedRole === 'admin' ? 'admin' : 'user';

      const storedPinHash = hashPin(pin);
      const registeredAt = `${getNowDate()} ${getNowTime()}`;

      await appendRowsServer(userTab, [
        [fullName, nickname, `'${phone}`, username, storedPinHash, assignedRole, registeredAt, 'active'],
      ]);
      await appendLogServer(
        raw.metadata,
        fullName,
        'สมัครสมาชิก',
        username,
        `ลงทะเบียนผู้ใช้งานใหม่ สิทธิ์: ${assignedRole === 'admin' ? 'ผู้ดูแลระบบ' : 'ผู้ใช้งาน'}`
      );

      const refreshed = await fetchRawWorkspace();
      const created = refreshed.users.find(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );
      if (!created) {
        throw new BackendSheetsError('บันทึกข้อมูลแล้วแต่ไม่พบบัญชีที่สร้างใหม่', 500);
      }

      const token = createSessionToken({
        username: created.username,
        fullName: created.fullName,
        nickname: created.nickname,
        role: created.role,
        rowIndex: created.rowIndex,
      });

      const { storedPin: _ignored, ...safeUser } = created;
      res.status(201).json({ token, user: safeUser });
    })
  );

  // Protected workspace snapshot (role-scoped)
  router.get(
    '/workspace',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const raw = await fetchRawWorkspace();
      const current = raw.users.find(
        (u) => u.username.toLowerCase() === session.username.toLowerCase()
      );
      if (!current || current.status === 'inactive') {
        res.status(401).json({ error: 'บัญชีนี้ถูกระงับหรือถูกลบออกจากระบบแล้ว' });
        return;
      }

      const isAdmin = current.role === 'admin';
      const safeCurrent = {
        rowIndex: current.rowIndex,
        fullName: current.fullName,
        nickname: current.nickname,
        phone: current.phone,
        username: current.username,
        pin: '',
        role: current.role,
        registeredAt: current.registeredAt,
        status: current.status,
      };

      const safeUsers = isAdmin
        ? raw.users.map(({ storedPin: _s, ...u }) => u)
        : [safeCurrent];

      const scopedDisbursements = isAdmin
        ? raw.disbursements
        : raw.disbursements.filter(
            (d) => d.requesterUsername.toLowerCase() === current.username.toLowerCase()
          );

      res.json({
        currentUser: safeCurrent,
        snapshot: {
          metadata: raw.metadata,
          users: safeUsers,
          stock: raw.stock,
          disbursements: scopedDisbursements,
          logs: isAdmin ? raw.logs : [],
          syncedAt: raw.syncedAt,
        },
      });
    })
  );

  // ===== Stock CRUD (Admin only) =====
  router.post(
    '/stock',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const name = String(req.body?.name || '').trim();
      const quantity = Number(req.body?.quantity);
      const category = sanitizeCategory(req.body?.category);
      const unit = String(req.body?.unit || '').trim() || 'ชิ้น';
      const expiryDate = String(req.body?.expiryDate || '').trim();
      const location = String(req.body?.location || '').trim();
      const note = String(req.body?.note || '').trim();

      if (!name) {
        res.status(400).json({ error: 'กรุณากรอกชื่อวัสดุ' });
        return;
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        res.status(400).json({ error: 'กรุณากรอกจำนวนที่มากกว่า 0' });
        return;
      }

      let raw = await fetchRawWorkspace();
      if (!raw.metadata.resolvedTabs.stock) {
        await ensureRequiredTabsServer();
        raw = await fetchRawWorkspace();
      }
      const stockTab = raw.metadata.resolvedTabs.stock!;
      const date = getNowDate();
      const time = getNowTime();
      const code = generateCode(category, raw.stock.length);

      // addedBy is strictly auto-filled from verified Admin session
      await appendRowsServer(stockTab, [
        [date, time, name, quantity, session.fullName, category, unit, quantity, expiryDate, location, note, code],
      ]);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        'เพิ่มวัสดุเข้าคลัง',
        name,
        `จำนวน ${quantity} ${unit} (${category})`
      );
      res.status(201).json({ ok: true, code });
    })
  );

  router.put(
    '/stock/:rowIndex',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 2) {
        res.status(400).json({ error: 'หมายเลขแถวไม่ถูกต้อง' });
        return;
      }

      const raw = await fetchRawWorkspace();
      const stockTab = raw.metadata.resolvedTabs.stock;
      if (!stockTab) throw new BackendSheetsError('ไม่พบแผ่นงาน stock', 404);
      const existing = raw.stock.find((s) => s.rowIndex === rowIndex);
      if (!existing) {
        res.status(404).json({ error: 'ไม่พบรายการวัสดุที่ต้องการแก้ไข' });
        return;
      }

      const name = String(req.body?.name ?? existing.name).trim();
      const quantity = Number(req.body?.quantity ?? existing.quantity);
      const initialQuantity = Number(req.body?.initialQuantity ?? existing.initialQuantity);
      const category = sanitizeCategory(req.body?.category ?? existing.category);
      const unit = String(req.body?.unit ?? existing.unit).trim() || 'ชิ้น';
      const expiryDate = String(req.body?.expiryDate ?? existing.expiryDate).trim();
      const location = String(req.body?.location ?? existing.location).trim();
      const note = String(req.body?.note ?? existing.note).trim();
      const isRestock = req.body?.actionLabel === 'เติมสต็อกเข้าคลัง';

      if (!name || !Number.isFinite(quantity) || quantity < 0) {
        res.status(400).json({ error: 'ข้อมูลรายการวัสดุไม่ถูกต้อง' });
        return;
      }

      const safeInit = Math.max(
        Number.isFinite(initialQuantity) && initialQuantity > 0 ? initialQuantity : quantity,
        quantity
      );

      await updateRowServer(stockTab, rowIndex, 'L', [
        isRestock ? getNowDate() : existing.date,
        isRestock ? getNowTime() : existing.time,
        name,
        quantity,
        isRestock ? session.fullName : existing.addedBy,
        category,
        unit,
        safeInit,
        expiryDate,
        location,
        note,
        existing.code,
      ]);

      await appendLogServer(
        raw.metadata,
        session.fullName,
        isRestock ? 'เติมสต็อกเข้าคลัง' : 'แก้ไขรายการวัสดุ',
        name,
        String(req.body?.detail || `คงเหลือ ${quantity}/${safeInit} ${unit}`)
      );

      res.json({ ok: true });
    })
  );

  router.delete(
    '/stock/:rowIndex',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 2) {
        res.status(400).json({ error: 'หมายเลขแถวไม่ถูกต้อง' });
        return;
      }
      const raw = await fetchRawWorkspace();
      const stockTab = raw.metadata.resolvedTabs.stock;
      if (!stockTab) throw new BackendSheetsError('ไม่พบแผ่นงาน stock', 404);
      const existing = raw.stock.find((s) => s.rowIndex === rowIndex);
      if (!existing) {
        res.status(404).json({ error: 'ไม่พบรายการวัสดุที่ต้องการลบ' });
        return;
      }

      await deleteRowServer(raw.metadata, stockTab, rowIndex);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        'ลบรายการวัสดุ',
        existing.name,
        `ลบรหัส ${existing.code} (คงเหลือเดิม ${existing.quantity} ${existing.unit})`
      );
      res.json({ ok: true });
    })
  );

  // ===== Disbursements =====
  router.post(
    '/disbursements',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const purpose = String(req.body?.purpose || '').trim();

      if (items.length === 0) {
        res.status(400).json({ error: 'กรุณาเลือกวัสดุอย่างน้อย 1 รายการ' });
        return;
      }
      if (!purpose) {
        res.status(400).json({ error: 'กรุณาระบุวัตถุประสงค์หรือสถานที่ใช้งาน' });
        return;
      }

      let raw = await fetchRawWorkspace();
      if (!raw.metadata.resolvedTabs.disbursement) {
        await ensureRequiredTabsServer();
        raw = await fetchRawWorkspace();
      }
      const tab = raw.metadata.resolvedTabs.disbursement!;
      const requestId = generateReqId();
      const requestDate = getNowDate();
      const requestTime = getNowTime();

      const rowsToAppend: (string | number)[][] = [];
      const summaryParts: string[] = [];

      for (const entry of items) {
        const code = String(entry?.itemCode || '').trim();
        const name = String(entry?.itemName || '').trim();
        const qty = Number(entry?.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({ error: 'จำนวนที่ขอเบิกต้องมากกว่า 0' });
          return;
        }
        const matchedStock =
          raw.stock.find((s) => code && s.code === code) ||
          raw.stock.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (!matchedStock) {
          res.status(404).json({ error: `ไม่พบรายการ "${name}" ในคลังวัสดุ` });
          return;
        }
        if (qty > matchedStock.quantity) {
          res.status(400).json({
            error: `รายการ "${matchedStock.name}" คงเหลือเพียง ${matchedStock.quantity} ${matchedStock.unit}`,
          });
          return;
        }

        rowsToAppend.push([
          requestId,
          requestDate,
          requestTime,
          matchedStock.code,
          matchedStock.name,
          matchedStock.category,
          qty,
          matchedStock.unit,
          session.fullName,
          session.username,
          purpose,
          'รออนุมัติ',
          '',
          '',
          '',
        ]);
        summaryParts.push(`${matchedStock.name} x${qty}`);
      }

      await appendRowsServer(tab, rowsToAppend);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        'ส่งคำขอเบิกวัสดุ',
        requestId,
        `${rowsToAppend.length} รายการ: ${summaryParts.join(', ')}`
      );

      res.status(201).json({ ok: true, requestId });
    })
  );

  router.post(
    '/disbursements/:rowIndex/approve',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);
      const approverNote = String(req.body?.note || '').trim();

      const raw = await fetchRawWorkspace();
      const stockTab = raw.metadata.resolvedTabs.stock;
      const disbTab = raw.metadata.resolvedTabs.disbursement;
      if (!stockTab || !disbTab) {
        throw new BackendSheetsError('ไม่พบแผ่นงาน stock หรือ disbursement', 404);
      }

      const record = raw.disbursements.find((d) => d.rowIndex === rowIndex);
      if (!record) {
        res.status(404).json({ error: 'ไม่พบคำขอเบิกที่ระบุ' });
        return;
      }
      if (record.status !== 'รออนุมัติ') {
        res.status(409).json({ error: 'คำขอนี้ถูกดำเนินการไปแล้ว' });
        return;
      }

      const targetStock =
        raw.stock.find((s) => s.code && record.itemCode && s.code === record.itemCode) ||
        raw.stock.find(
          (s) => s.name.trim().toLowerCase() === record.itemName.trim().toLowerCase()
        );
      if (!targetStock) {
        res.status(400).json({ error: `ไม่พบรายการ "${record.itemName}" ในคลังวัสดุ` });
        return;
      }
      if (targetStock.quantity < record.quantity) {
        res.status(400).json({
          error: `สต็อก "${targetStock.name}" ไม่เพียงพอ (คงเหลือ ${targetStock.quantity} ${targetStock.unit})`,
        });
        return;
      }

      const newQty = targetStock.quantity - record.quantity;
      const actionDate = `${getNowDate()} ${getNowTime()}`;

      await updateRowServer(stockTab, targetStock.rowIndex, 'L', [
        targetStock.date,
        targetStock.time,
        targetStock.name,
        newQty,
        targetStock.addedBy,
        targetStock.category,
        targetStock.unit,
        targetStock.initialQuantity,
        targetStock.expiryDate,
        targetStock.location,
        targetStock.note,
        targetStock.code,
      ]);

      await updateRowServer(disbTab, record.rowIndex, 'O', [
        record.requestId,
        record.requestDate,
        record.requestTime,
        record.itemCode,
        record.itemName,
        record.category,
        record.quantity,
        record.unit,
        record.requesterName,
        record.requesterUsername,
        record.purpose,
        'อนุมัติแล้ว',
        session.fullName,
        actionDate,
        approverNote,
      ]);

      await appendLogServer(
        raw.metadata,
        session.fullName,
        'อนุมัติคำขอเบิก',
        record.requestId,
        `${record.itemName} จำนวน ${record.quantity} ${record.unit} (คงเหลือใหม่ ${newQty})`
      );

      res.json({ ok: true });
    })
  );

  router.post(
    '/disbursements/:rowIndex/reject',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);
      const approverNote = String(req.body?.note || '').trim();

      const raw = await fetchRawWorkspace();
      const disbTab = raw.metadata.resolvedTabs.disbursement;
      if (!disbTab) throw new BackendSheetsError('ไม่พบแผ่นงาน disbursement', 404);

      const record = raw.disbursements.find((d) => d.rowIndex === rowIndex);
      if (!record) {
        res.status(404).json({ error: 'ไม่พบคำขอเบิกที่ระบุ' });
        return;
      }
      if (record.status !== 'รออนุมัติ') {
        res.status(409).json({ error: 'คำขอนี้ถูกดำเนินการไปแล้ว' });
        return;
      }

      await updateRowServer(disbTab, record.rowIndex, 'O', [
        record.requestId,
        record.requestDate,
        record.requestTime,
        record.itemCode,
        record.itemName,
        record.category,
        record.quantity,
        record.unit,
        record.requesterName,
        record.requesterUsername,
        record.purpose,
        'ไม่อนุมัติ',
        session.fullName,
        `${getNowDate()} ${getNowTime()}`,
        approverNote,
      ]);

      await appendLogServer(
        raw.metadata,
        session.fullName,
        'ไม่อนุมัติคำขอเบิก',
        record.requestId,
        `${record.itemName} เหตุผล: ${approverNote || '-'}`
      );
      res.json({ ok: true });
    })
  );

  router.post(
    '/disbursements/:rowIndex/cancel',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);

      const raw = await fetchRawWorkspace();
      const disbTab = raw.metadata.resolvedTabs.disbursement;
      if (!disbTab) throw new BackendSheetsError('ไม่พบแผ่นงาน disbursement', 404);

      const record = raw.disbursements.find((d) => d.rowIndex === rowIndex);
      if (!record) {
        res.status(404).json({ error: 'ไม่พบคำขอเบิกที่ระบุ' });
        return;
      }
      const isOwner =
        record.requesterUsername.toLowerCase() === session.username.toLowerCase();
      if (!isOwner && session.role !== 'admin') {
        res.status(403).json({ error: 'คุณไม่มีสิทธิ์ยกเลิกคำขอนี้' });
        return;
      }
      if (record.status !== 'รออนุมัติ') {
        res.status(409).json({ error: 'สามารถยกเลิกได้เฉพาะคำขอที่รออนุมัติเท่านั้น' });
        return;
      }

      await updateRowServer(disbTab, record.rowIndex, 'O', [
        record.requestId,
        record.requestDate,
        record.requestTime,
        record.itemCode,
        record.itemName,
        record.category,
        record.quantity,
        record.unit,
        record.requesterName,
        record.requesterUsername,
        record.purpose,
        'ยกเลิก',
        record.approverName,
        `${getNowDate()} ${getNowTime()}`,
        record.approverNote,
      ]);

      await appendLogServer(
        raw.metadata,
        session.fullName,
        'ยกเลิกคำขอเบิก',
        record.requestId,
        `${record.itemName} จำนวน ${record.quantity} ${record.unit}`
      );
      res.json({ ok: true });
    })
  );

  // ===== User Management (Admin only) =====
  router.put(
    '/users/:rowIndex',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);

      const raw = await fetchRawWorkspace();
      const userTab = raw.metadata.resolvedTabs.user;
      if (!userTab) throw new BackendSheetsError('ไม่พบแผ่นงาน user', 404);

      const target = raw.users.find((u) => u.rowIndex === rowIndex);
      if (!target) {
        res.status(404).json({ error: 'ไม่พบบัญชีผู้ใช้งาน' });
        return;
      }

      const nextRole: UserRole =
        req.body?.role === 'admin' || req.body?.role === 'user'
          ? req.body.role
          : target.role;
      const nextStatus =
        req.body?.status === 'active' || req.body?.status === 'inactive'
          ? req.body.status
          : target.status;

      const isSelf = target.username.toLowerCase() === session.username.toLowerCase();
      if (isSelf && (nextRole !== 'admin' || nextStatus !== 'active')) {
        res.status(400).json({ error: 'ไม่สามารถลดสิทธิ์หรือระงับบัญชีตัวเองได้' });
        return;
      }

      let storedPinToWrite = target.storedPin;
      if (typeof req.body?.pin === 'string' && req.body.pin.trim() !== '') {
        const cleanPin = req.body.pin.trim();
        if (!/^\d{4}$/.test(cleanPin)) {
          res.status(400).json({ error: 'รหัส PIN ต้องเป็นตัวเลข 4 หลักเท่านั้น' });
          return;
        }
        storedPinToWrite = hashPin(cleanPin);
      }

      await updateRowServer(userTab, rowIndex, 'H', [
        target.fullName,
        target.nickname,
        `'${target.phone}`,
        target.username,
        storedPinToWrite,
        nextRole,
        target.registeredAt || `${getNowDate()} ${getNowTime()}`,
        nextStatus,
      ]);

      await appendLogServer(
        raw.metadata,
        session.fullName,
        'แก้ไขผู้ใช้',
        target.username,
        String(req.body?.detail || `ปรับสิทธิ์เป็น ${nextRole} สถานะ ${nextStatus}`)
      );

      res.json({ ok: true });
    })
  );

  router.delete(
    '/users/:rowIndex',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.session!;
      const rowIndex = Number(req.params.rowIndex);

      const raw = await fetchRawWorkspace();
      const userTab = raw.metadata.resolvedTabs.user;
      if (!userTab) throw new BackendSheetsError('ไม่พบแผ่นงาน user', 404);

      const target = raw.users.find((u) => u.rowIndex === rowIndex);
      if (!target) {
        res.status(404).json({ error: 'ไม่พบบัญชีผู้ใช้งาน' });
        return;
      }
      if (target.username.toLowerCase() === session.username.toLowerCase()) {
        res.status(400).json({ error: 'ไม่สามารถลบบัญชีตัวเองขณะใช้งานอยู่ได้' });
        return;
      }

      await deleteRowServer(raw.metadata, userTab, rowIndex);
      await appendLogServer(
        raw.metadata,
        session.fullName,
        'ลบผู้ใช้',
        target.username,
        `ลบบัญชี ${target.fullName}`
      );
      res.json({ ok: true });
    })
  );

  // Error handler for API router
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof BackendSheetsError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์';
    console.error('[API Error]', msg);
    res.status(500).json({ error: msg });
  });

  return router;
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiRouter());
  return app;
}
