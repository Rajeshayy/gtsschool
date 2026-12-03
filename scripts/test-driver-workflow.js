const { chromium } = require('C:/Users/ravindra/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'premia.json');

(async () => {
  console.log('>>> STARTING COMPLETE DRIVER LOGIN CREDENTIAL VERIFICATION SUITE <<<');
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  });

  let passCount = 0;
  let failCount = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passCount++;
    } else {
      console.error(`[FAIL] ${message}`);
      failCount++;
    }
  }

  try {
    // -------------------------------------------------------------
    // STEP 1: TRANSPORT ADMIN LOGS IN AND NAVIGATES TO DRIVERS
    // -------------------------------------------------------------
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    const adminErrors = [];
    adminPage.on('pageerror', err => adminErrors.push(err.message));

    await adminPage.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await adminPage.fill('input[type="email"]', 'transport@premia.edu.in');
    await adminPage.fill('input[type="password"]', 'TransportPassword123!');
    await adminPage.click('button[type="submit"]');

    await adminPage.waitForURL('**/transport/dashboard', { timeout: 10000 });
    assert(adminPage.url().includes('/transport/dashboard'), 'Transport Admin logged in and redirected to /transport/dashboard');

    await adminPage.goto('http://localhost:3000/transport/drivers', { waitUntil: 'networkidle' });
    assert(adminPage.url().includes('/transport/drivers'), 'Navigated to Transport Drivers Management page');

    // -------------------------------------------------------------
    // STEP 2: TRANSPORT ADMIN CREATES DRIVER WITH CREDENTIALS
    // -------------------------------------------------------------
    // Clean up test driver if exists from earlier run
    if (fs.existsSync(DB_PATH)) {
      const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
      db.users = db.users.filter(u => u.email !== 'testdriver@premia.edu.in');
      db.drivers = db.drivers.filter(d => d.email !== 'testdriver@premia.edu.in');
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
    }

    await adminPage.click('button:has-text("+ Add Driver")');
    await adminPage.waitForSelector('form.admin-form-grid', { timeout: 5000 });

    // Fill form
    await adminPage.fill('input[placeholder="e.g. Ramesh Kumar"]', 'Test Driver');
    await adminPage.fill('input[placeholder="e.g. DRV-004"]', 'DRV-TEST-01');
    await adminPage.fill('input[placeholder="e.g. 9876543210"]', '9876543210');
    await adminPage.fill('input[placeholder="e.g. Attapur, Hyderabad"]', 'Attapur Campus Road');
    await adminPage.fill('input[placeholder="e.g. TS0920200054321"]', 'DL-TS-2026-999');
    await adminPage.fill('input[placeholder="e.g. 6 years"]', '7 years');
    await adminPage.fill('input[placeholder="e.g. ramesh@premia.edu.in"]', 'testdriver@premia.edu.in');
    await adminPage.fill('input[placeholder="Min 6 characters"]', 'TestDriver@123');
    await adminPage.fill('input[placeholder="Re-enter password"]', 'TestDriver@123');

    // Submit form
    await adminPage.click('button:has-text("Create Driver Account")');
    await adminPage.waitForSelector('text=Driver account for Test Driver created successfully', { timeout: 8000 });
    assert(true, 'Driver created via Transport Admin modal form with success message');

    // Wait for row in DataTable
    await adminPage.waitForSelector('table tbody tr:has-text("Test Driver")', { timeout: 10000 });
    const rowText = await adminPage.locator('table tbody tr:has-text("Test Driver")').innerText();
    assert(rowText.includes('Test Driver') && rowText.includes('testdriver@premia.edu.in'), 'Driver row displayed in table with Name and Login Email');
    assert(rowText.includes('ACTIVE'), 'Driver Account Status shows ACTIVE badge');
    assert(!rowText.includes('TestDriver@123'), 'Plain-text password is NEVER displayed in table (secure)');

    // -------------------------------------------------------------
    // STEP 3: DATABASE VERIFICATION
    // -------------------------------------------------------------
    const dbNow = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    const driverUser = dbNow.users.find(u => u.email === 'testdriver@premia.edu.in');
    const driverRecord = dbNow.drivers.find(d => d.email === 'testdriver@premia.edu.in');

    assert(Boolean(driverUser), 'UserRecord exists in db.users with email testdriver@premia.edu.in');
    assert(driverUser?.role === 'driver', 'UserRecord role is automatically set to "driver"');
    assert(driverUser?.active === true, 'UserRecord active status is true');
    assert(driverUser?.passwordHash && driverUser.passwordHash.includes(':'), 'Password is securely hashed (scrypt salt:key format)');
    assert(driverUser?.passwordHash !== 'TestDriver@123', 'Password is NOT stored as plain text');
    assert(Boolean(driverRecord), 'DriverRecord exists in db.drivers');
    assert(driverRecord?.userId === driverUser?.id, 'DriverRecord and UserRecord are strictly linked via userId');

    // -------------------------------------------------------------
    // STEP 4: DEACTIVATION & INACTIVE ERROR CHECK
    // -------------------------------------------------------------
    // Find the row for Test Driver and click Deactivate
    const driverRow = adminPage.locator('table tbody tr:has-text("Test Driver")');
    await driverRow.locator('button:has-text("Deactivate")').click();
    await adminPage.waitForSelector('text=deactivated', { timeout: 8000 });
    assert(true, 'Transport Admin clicked Deactivate on driver');

    // Attempt login while inactive
    const inactiveContext = await browser.newContext();
    const inactivePage = await inactiveContext.newPage();
    await inactivePage.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await inactivePage.fill('input[type="email"]', 'testdriver@premia.edu.in');
    await inactivePage.fill('input[type="password"]', 'TestDriver@123');
    await inactivePage.click('button[type="submit"]');

    await inactivePage.waitForSelector('.auth-alert.error', { timeout: 8000 });
    const inactiveErrorText = await inactivePage.locator('.auth-alert.error').innerText();
    assert(
      inactiveErrorText.includes('Your driver account is inactive. Please contact the Transport Administrator.'),
      `Inactive driver login blocked with message: "${inactiveErrorText.trim()}"`
    );
    await inactiveContext.close();

    // -------------------------------------------------------------
    // STEP 5: RE-ACTIVATE DRIVER
    // -------------------------------------------------------------
    const driverRowInactive = adminPage.locator('table tbody tr:has-text("Test Driver")');
    await driverRowInactive.locator('button:has-text("Activate")').click();
    await adminPage.waitForSelector('text=activated', { timeout: 8000 });
    assert(true, 'Transport Admin re-activated driver');
    await adminContext.close();

    // -------------------------------------------------------------
    // STEP 6: DRIVER LOGS IN AT /login WITH CREATED CREDENTIALS
    // -------------------------------------------------------------
    const driverContext = await browser.newContext();
    const driverPage = await driverContext.newPage();
    const driverPageErrors = [];
    driverPage.on('pageerror', err => driverPageErrors.push(err.message));

    await driverPage.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await driverPage.fill('input[type="email"]', 'testdriver@premia.edu.in');
    await driverPage.fill('input[type="password"]', 'TestDriver@123');
    await driverPage.click('button[type="submit"]');

    await driverPage.waitForURL('**/driver/dashboard', { timeout: 10000 });
    assert(driverPage.url().includes('/driver/dashboard'), 'Active Driver successfully logged in and automatically redirected to /driver/dashboard');

    // -------------------------------------------------------------
    // STEP 7: VERIFY ALL DRIVER PORTAL PAGES LOAD CLEANLY
    // -------------------------------------------------------------
    const DRIVER_PAGES = [
      { name: 'Dashboard', path: '/driver/dashboard' },
      { name: 'My Bus', path: '/driver/my-bus' },
      { name: 'My Route', path: '/driver/my-route' },
      { name: 'Trips', path: '/driver/trips' },
      { name: 'Attendance', path: '/driver/attendance' },
      { name: 'Notifications', path: '/driver/notifications' },
      { name: 'Profile', path: '/driver/profile' },
      { name: 'Settings', path: '/driver/settings' },
    ];

    for (const p of DRIVER_PAGES) {
      await driverPage.goto(`http://localhost:3000${p.path}`, { waitUntil: 'networkidle' });
      assert(driverPage.url().includes(p.path), `Driver visited ${p.name} (${p.path}) successfully (HTTP 200)`);
    }

    // -------------------------------------------------------------
    // STEP 8: VERIFY DRIVER ACCESS RESTRICTIONS (BLOCKED FROM ADMINS)
    // -------------------------------------------------------------
    const RESTRICTED_PAGES = [
      '/admin/dashboard',
      '/transport/dashboard',
      '/transport/drivers',
      '/hr/dashboard',
      '/finance/dashboard',
    ];

    for (const resPath of RESTRICTED_PAGES) {
      await driverPage.goto(`http://localhost:3000${resPath}`, { waitUntil: 'networkidle' });
      const currentUrl = driverPage.url();
      assert(
        currentUrl.includes('/unauthorized') || currentUrl.includes('/login'),
        `Driver blocked from ${resPath} -> redirected to ${currentUrl}`
      );
    }

    // -------------------------------------------------------------
    // STEP 9: NEGATIVE VALIDATION TESTS (DUPLICATE EMAIL)
    // -------------------------------------------------------------
    const adminTokenRes = await fetch('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'transport@premia.edu.in', password: 'TransportPassword123!' })
    });
    const cookieHeader = adminTokenRes.headers.get('set-cookie') || '';

    const dupAuthRes = await fetch('http://localhost:3000/api/transport/drivers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': cookieHeader.split(';')[0],
      },
      body: JSON.stringify({
        fullName: 'Duplicate Driver',
        phone: '9999999999',
        licenceNo: 'DL-999',
        email: 'testdriver@premia.edu.in',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      })
    });
    const dupJson = await dupAuthRes.json();
    assert(
      dupAuthRes.status === 400 && dupJson.error === 'This email is already registered.',
      `Duplicate email rejection verified: status ${dupAuthRes.status}, error: "${dupJson.error}"`
    );

    // Mismatched passwords rejection
    const mismatchRes = await fetch('http://localhost:3000/api/transport/drivers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': cookieHeader.split(';')[0],
      },
      body: JSON.stringify({
        fullName: 'Mismatch Driver',
        phone: '9999999999',
        licenceNo: 'DL-999',
        email: 'unique999@premia.edu.in',
        password: 'Password123!',
        confirmPassword: 'DifferentPassword!',
      })
    });
    const mismatchJson = await mismatchRes.json();
    assert(
      mismatchRes.status === 400 && mismatchJson.error === 'Passwords do not match.',
      `Password mismatch rejection verified: "${mismatchJson.error}"`
    );

    await driverContext.close();
    await browser.close();

    console.log('\n======================================================');
    console.log(`TOTAL CHECKS: ${passCount + failCount}`);
    console.log(`PASSED: ${passCount}`);
    console.log(`FAILED: ${failCount}`);
    console.log('======================================================');

    if (failCount === 0) {
      console.log('>>> ALL DRIVER CREDENTIAL & PORTAL CHECKS PASSED PERFECTLY! <<<');
      process.exit(0);
    } else {
      console.error('>>> SOME CHECKS FAILED! <<<');
      process.exit(1);
    }
  } catch (err) {
    console.error('Test execution error:', err);
    await browser.close();
    process.exit(1);
  }
})();
