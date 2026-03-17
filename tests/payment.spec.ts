import { test, expect } from '@playwright/test';

// 1. 基础支付跳转测试
test('payment checkout flow redirection', async ({ page }) => {
  await page.goto('http://localhost:3000/');
  
  // 确保页面加载完成
  await expect(page.getByText(/MakeMeme/i)).toBeVisible();

  // 定位订阅按钮 (中文/英文兼容)
  const subscribeBtn = page.getByRole('button', { name: /立即订阅|Subscribe Now/i });
  await expect(subscribeBtn).toBeVisible();

  console.log('Initiating checkout click...');
  await subscribeBtn.click();

  // 等待系统处理并跳转
  // 这里的逻辑：首页 -> /api/checkout -> creem.io
  try {
    await page.waitForURL(url => url.hostname.includes('creem.io'), { timeout: 20000 });
    console.log('✅ Success: Browser reached Creem checkout page.');
  } catch (e) {
    const currentUrl = page.url();
    console.error('❌ Failed to reach Creem. Current URL:', currentUrl);
    
    // 如果停在我们的 API 页面，抓取错误信息
    if (currentUrl.includes('/api/checkout')) {
      const errorContent = await page.locator('pre, body').innerText();
      console.error('Backend Error Detail:', errorContent);
    }
    throw e;
  }
});

// 2. [进阶] 登录后的状态验证测试
test('authenticated user credits display', async ({ page }) => {
  // 注意：此测试需要一个有效的测试账号
  // 我们先模拟打开登录页
  await page.goto('http://localhost:3000/login');
  
  // 这里你可以根据实际情况输入账号进行完整自动化
  /*
  await page.fill('input[type="email"]', 'test@example.com');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button:has-text("Sign In")');
  
  // 验证首页是否显示了积分
  await expect(page.getByText(/Credits/i)).toBeVisible();
  */
  
  console.log('Authentication test template ready. Fill credentials to enable.');
});

// 3. 多语言切换测试
test('language toggle works', async ({ page }) => {
  await page.goto('http://localhost:3000/');
  
  // 查找语言切换按钮
  const langToggle = page.getByRole('button', { name: /Toggle language/i });
  await langToggle.click();
  
  // 切换到中文
  await page.getByText('简体中文').click();
  
  // 验证标题是否变为中文
  await expect(page.getByText(/AI 梗图生成器/i)).toBeVisible();
  console.log('✅ Language toggle verified.');
});
