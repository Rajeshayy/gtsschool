const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { chromium } = require('C:/Users/ravindra/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');

function load(file, imports = {}) {
  const exports = {};
  const filePath = path.join(__dirname, '..', file);
  const code = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: n => imports[n] || require(n),
    crypto: require('node:crypto').webcrypto,
    process,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    Uint8Array
  });
  return exports;
}

(async () => {
  const types = load('lib/db/types.ts');
  const token = load('lib/auth/token.ts', { '../db/types': types });
  const dbPath = path.join(__dirname, '..', 'data', 'premia.json');
  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

  const outDir = path.join(__dirname, '..', 'artifacts', 'screenshots');
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  });

  const baseUrl = 'http://127.0.0.1:3000';

  async function getContextForRole(role, isMobile = false) {
    const context = await browser.newContext({
      viewport: isMobile ? { width: 412, height: 860 } : { width: 1440, height: 950 },
      deviceScaleFactor: 2
    });
    if (role) {
      const user = db.users.find(u => u.role === role && u.active);
      if (user) {
        const val = await token.createSessionToken({
          sub: user.id,
          email: user.email,
          role: user.role,
          fullName: user.fullName,
          schoolId: user.schoolId
        });
        await context.addCookies([{
          name: token.SESSION_COOKIE_NAME,
          value: val,
          url: baseUrl
        }]);
      }
    }
    return context;
  }

  // 1. Driver Attendance History Modal
  console.log('Capturing Driver Attendance History Modal...');
  try {
    const ctx = await getContextForRole('transport_admin');
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/transport/drivers`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    // Click on the first driver name button that triggers AttendancePersonButton
    const driverBtn = page.locator('table tbody tr td button').first();
    await driverBtn.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(outDir, '29-driver-attendance-history-modal.png') });
    console.log('Saved 29-driver-attendance-history-modal.png');
    await ctx.close();
  } catch (e) {
    console.error('Failed 29:', e.message);
  }

  // 2. Student Attendance History Modal
  console.log('Capturing Student Attendance History Modal...');
  try {
    const ctx = await getContextForRole('transport_admin');
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/transport/students`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    // Click on the first student name button
    const studentBtn = page.locator('table tbody tr td button').first();
    await studentBtn.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(outDir, '30-student-attendance-history-modal.png') });
    console.log('Saved 30-student-attendance-history-modal.png');
    await ctx.close();
  } catch (e) {
    console.error('Failed 30:', e.message);
  }

  // 3. Driver Pre-Trip Checklist Modal
  console.log('Capturing Driver Pre-Trip Checklist Modal...');
  try {
    const ctx = await getContextForRole('driver');
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/driver/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    // Click on Pre-trip check button
    const ptBtn = page.locator('button:has-text("Pre-trip check")').first();
    if (await ptBtn.count() > 0) {
      await ptBtn.click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(outDir, '31-driver-pretrip-checklist-modal.png') });
      console.log('Saved 31-driver-pretrip-checklist-modal.png');
    } else {
      console.log('Pre-trip check button not found or already checked, taking dashboard snapshot');
      await page.screenshot({ path: path.join(outDir, '31-driver-pretrip-checklist-modal.png') });
    }
    await ctx.close();
  } catch (e) {
    console.error('Failed 31:', e.message);
  }

  // 4. Parent Portal Leave Action
  console.log('Capturing Parent Portal Leave Controls...');
  try {
    const ctx = await getContextForRole('parent');
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/parent/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    // Look for leave button
    const leaveBtn = page.locator('button:has-text("leave"), button:has-text("absence"), button:has-text("Inform")').first();
    if (await leaveBtn.count() > 0) {
      await leaveBtn.click();
      await page.waitForTimeout(800);
    }
    await page.screenshot({ path: path.join(outDir, '32-parent-leave-details.png') });
    console.log('Saved 32-parent-leave-details.png');
    await ctx.close();
  } catch (e) {
    console.error('Failed 32:', e.message);
  }

  await browser.close();
  console.log('EXTRA MODAL SCREENSHOTS COMPLETED!');
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
