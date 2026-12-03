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

  async function takeScreenshot(role, urlPath, filename, isMobile = false) {
    const context = await browser.newContext({
      viewport: isMobile ? { width: 412, height: 860 } : { width: 1440, height: 900 },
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

    const page = await context.newPage();
    try {
      console.log(`Navigating to ${urlPath} as ${role || 'guest'}...`);
      await page.goto(`${baseUrl}${urlPath}`, { waitUntil: 'networkidle', timeout: 15000 });
      await page.waitForTimeout(1000); // allow charts/svg/tables to render
      const dest = path.join(outDir, filename);
      await page.screenshot({ path: dest, fullPage: false });
      console.log(`Saved screenshot: ${filename}`);
    } catch (e) {
      console.error(`Error capturing ${urlPath}: ${e.message}`);
    } finally {
      await context.close();
    }
  }

  // 1. Login Page
  await takeScreenshot(null, '/login', '01-login-screen.png');

  // 2. Super Admin Dashboard
  await takeScreenshot('admin', '/admin/dashboard', '02-super-admin-dashboard.png');

  // 3. User Management
  await takeScreenshot('admin', '/admin/users', '03-user-management.png');

  // 4. Transport Department Dashboard
  await takeScreenshot('transport_admin', '/transport/dashboard', '04-transport-dashboard.png');

  // 5. Fleet & Buses Management
  await takeScreenshot('transport_admin', '/transport/buses', '05-buses-management.png');

  // 6. Driver Management
  await takeScreenshot('transport_admin', '/transport/drivers', '06-drivers-management.png');

  // 7. Route & Stops Management
  await takeScreenshot('transport_admin', '/transport/routes', '07-routes-management.png');

  // 8. Live Tracking & Fleet Map
  await takeScreenshot('transport_admin', '/transport/tracking', '08-live-tracking.png');

  // 9. Trip Management & Dispatch
  await takeScreenshot('transport_admin', '/transport/trips', '09-trips-management.png');

  // 10. Student Transport Roster
  await takeScreenshot('transport_admin', '/transport/students', '10-students-transport.png');

  // 11. Transport Schedule
  await takeScreenshot('transport_admin', '/transport/schedule', '11-transport-schedule.png');

  // 12. Safety Alerts & Incidents
  await takeScreenshot('transport_admin', '/transport/alerts', '12-alerts-incidents.png');

  // 13. System Notifications & Broadcast
  await takeScreenshot('admin', '/admin/notifications', '13-system-notifications.png');

  // 14. Reports & Analytics
  await takeScreenshot('admin', '/admin/reports', '14-reports-analytics.png');

  // 15. Pre-Trip Vehicle Checks
  await takeScreenshot('admin', '/checks', '15-pretrip-checks.png');

  // 16. Fuel & Maintenance
  await takeScreenshot('admin', '/fuel', '16-fuel-maintenance.png');

  // 17. Document Expiry Alerts
  await takeScreenshot('admin', '/expiry', '17-expiry-alerts.png');

  // 18. RFID Attendance Taps
  await takeScreenshot('admin', '/rfid', '18-rfid-attendance.png');

  // 19. Complaints & Grievance Redressal
  await takeScreenshot('admin', '/complaints', '19-complaints.png');

  // 20. AI Routing & Optimization
  await takeScreenshot('admin', '/routing', '20-ai-routing.png');

  // 21. Daily Arrival Report
  await takeScreenshot('admin', '/daily-report', '21-daily-arrival-report.png');

  // 22. Pickup & Drop Detailed Log
  await takeScreenshot('admin', '/pickup-drop', '22-pickup-drop-report.png');

  // 23. Driver Portal (Mobile View)
  await takeScreenshot('driver', '/driver/dashboard', '23-driver-portal-mobile.png', true);

  // 24. Parent Portal (Mobile View)
  await takeScreenshot('parent', '/parent/dashboard', '24-parent-portal-mobile.png', true);

  // 25. Transport Supervisor Portal (Desktop View)
  await takeScreenshot('transport_supervisor', '/external-transport', '25-external-transport-desktop.png');

  // 26. Transport Supervisor Portal (Mobile View)
  await takeScreenshot('transport_supervisor', '/external-transport', '26-external-transport-mobile.png', true);

  // 27. Transport Supervisor Accounts
  await takeScreenshot('transport_admin', '/transport/external-users', '27-external-users-management.png');

  // 28. System Settings
  await takeScreenshot('admin', '/admin/settings', '28-system-settings.png');

  await browser.close();
  console.log('ALL SCREENSHOTS CAPTURED SUCCESSFULLY!');
})().catch(err => {
  console.error('Failed to capture screenshots:', err);
  process.exit(1);
});
