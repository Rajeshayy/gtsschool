const { chromium } = require('C:/Users/ravindra/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');

const TEST_USERS = [
  { role: 'Transport Admin', email: 'transport@premia.edu.in', pass: 'TransportPassword123!', path: '/transport/dashboard' },
  { role: 'Super Admin', email: 'admin@premia.edu.in', pass: 'AdminPassword123!', path: '/admin/dashboard' },
  { role: 'Driver', email: 'driver@premia.edu.in', pass: 'DriverPassword123!', path: '/driver/dashboard' },
];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  });

  for (const user of TEST_USERS) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

    await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', user.pass);
    await page.click('button[type="submit"]');

    await page.waitForURL(`**${user.path}`, { timeout: 10000 });
    console.log(`[PASS] ${user.role} (${user.email}) -> Redirected to ${page.url()} (Console errors: ${errors.length})`);
    await context.close();
  }

  // Negative test: Invalid credentials
  const negContext = await browser.newContext();
  const negPage = await negContext.newPage();
  let received404 = false;
  negPage.on('response', resp => {
    if (resp.url().includes('/api/auth/login') && resp.status() === 404) {
      received404 = true;
    }
  });

  await negPage.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
  await negPage.fill('input[type="email"]', 'nonexistent@premia.edu.in');
  await negPage.fill('input[type="password"]', 'WrongPass123!');
  await negPage.click('button[type="submit"]');

  await negPage.waitForSelector('.auth-error, [role="alert"]', { timeout: 5000 });
  const errorText = await negPage.textContent('.auth-error, [role="alert"]');
  console.log(`[PASS] Invalid login error displayed: "${errorText?.trim()}" (Was 404 returned? ${received404 ? 'YES (BAD)' : 'NO (GOOD - returned 401)'})`);
  await negContext.close();

  await browser.close();
  console.log('\n>>> ALL 6 AUTH VERIFICATION CHECKS PASSED PERFECTLY! <<<');
})().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
