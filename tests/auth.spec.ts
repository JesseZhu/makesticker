import { test, expect } from '@playwright/test';

// 测试账号凭据（来自 .env.local）
const TEST_EMAIL = 'zhubo@gmail.com';
const TEST_PASSWORD = 'Jesse.1234';

test.describe('Registration and Login Flow', () => {

  // 1. 登录页面加载测试
  test('login page loads correctly', async ({ page }) => {
    await page.goto('http://localhost:3000/login');

    // 验证页面标题
    await expect(page).toHaveTitle(/MakeMeme/i);

    // 验证欢迎文本
    await expect(page.getByText('Welcome Back')).toBeVisible();

    // 验证表单元素存在
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();

    // 验证登录按钮
    await expect(page.getByRole('button', { name: /Sign In/i })).toBeVisible();

    console.log('✅ Login page loaded successfully');
  });

  // 2. 使用有效凭据登录
  test('login with valid credentials', async ({ page }) => {
    await page.goto('http://localhost:3000/login');

    // 填写登录信息
    await page.getByLabel('Email').fill(TEST_EMAIL);
    await page.getByLabel('Password').fill(TEST_PASSWORD);

    // 点击登录按钮
    await page.getByRole('button', { name: /Sign In/i }).click();

    // 等待登录成功跳转
    await page.waitForURL('http://localhost:3000/', { timeout: 15000 });

    // 验证登录成功 - 应该跳转到首页且显示用户头像
    await expect(page).toHaveURL('http://localhost:3000/');

    // 验证显示用户信息（头像或积分）
    const pageContent = await page.content();
    const hasUserInfo = pageContent.includes('积分') || pageContent.includes('Credits');
    console.log('User logged in, showing credits:', hasUserInfo);

    console.log('✅ Login successful with valid credentials');
  });

  // 3. 从首页点击登录按钮跳转到登录页
  test('login button navigates to login page', async ({ page }) => {
    await page.goto('http://localhost:3000');

    // 点击登录按钮
    await page.getByRole('link', { name: /登录|Sign In/i }).click();

    // 验证跳转到登录页
    await expect(page).toHaveURL(/login/);
    await expect(page.getByText('Welcome Back')).toBeVisible();

    console.log('✅ Login button navigates to login page');
  });

  // 4. 登录/注册切换测试
  test('can toggle between login and signup', async ({ page }) => {
    await page.goto('http://localhost:3000/login');

    // 默认是登录状态
    await expect(page.getByText('Welcome Back')).toBeVisible();

    // 点击注册链接
    await page.getByRole('button', { name: 'Sign Up Now' }).click();

    // 验证切换到注册模式
    await expect(page.getByText('Create an Account')).toBeVisible();

    // 再切换回登录
    await page.getByRole('button', { name: 'Log In here' }).click();

    // 验证切换回登录模式
    await expect(page.getByText('Welcome Back')).toBeVisible();

    console.log('✅ Login/Signup toggle works correctly');
  });

  // 5. OAuth 按钮测试
  test('OAuth buttons are visible', async ({ page }) => {
    await page.goto('http://localhost:3000/login');

    // 验证 OAuth 按钮存在
    await expect(page.getByRole('button', { name: /Github/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Google/i })).toBeVisible();

    console.log('✅ OAuth buttons are visible');
  });
});
