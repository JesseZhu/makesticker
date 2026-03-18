import { test, expect } from '@playwright/test';

test.describe('Mobile UI Layout and Interactions', () => {

  // 测试 iPhone 12 Pro 视口
  test('mobile layout on iPhone 12 Pro', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 验证页面加载
    await expect(page).toHaveTitle(/MakeMeme/i);

    // 验证导航栏元素
    await expect(page.getByText('MakeMeme')).toBeVisible();

    // 验证移动端显示的语言切换和主题切换
    await expect(page.getByRole('button', { name: /Toggle language/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Toggle theme/i })).toBeVisible();

    // 验证主要功能区域存在（检查英文或中文）
    const uploadHeading = page.locator('h3').filter({ hasText: /Upload|上传/ });
    await expect(uploadHeading).toBeVisible();

    // 验证 AI 风格按钮存在
    const styleSection = page.locator('h3').filter({ hasText: /Select Style|选择 AI 风格/ });
    await expect(styleSection).toBeVisible();

    console.log('✅ iPhone 12 Pro layout verified');
  });

  // 测试 iPhone SE 视口（更小的屏幕）
  test('mobile layout on iPhone SE', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('http://localhost:3000');

    await expect(page).toHaveTitle(/MakeMeme/i);
    await expect(page.getByText('MakeMeme')).toBeVisible();

    // 验证功能区域
    const generateSection = page.locator('h3').filter({ hasText: /Generate|生成/ });
    await expect(generateSection).toBeVisible();

    // 验证生成按钮
    const generateBtn = page.getByRole('button', { name: /Generate|生成梗图/i });
    await expect(generateBtn).toBeVisible();

    console.log('✅ iPhone SE layout verified');
  });

  // 测试 iPad 视口
  test('tablet layout on iPad', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('http://localhost:3000');

    await expect(page).toHaveTitle(/MakeMeme/i);
    await expect(page.getByText('MakeMeme')).toBeVisible();

    // 验证侧边栏预览区域可见
    const previewHeading = page.locator('h3').filter({ hasText: /Preview|实时预览/ });
    await expect(previewHeading).toBeVisible();

    // 验证定价区域
    const pricingHeading = page.locator('h2').filter({ hasText: /pricing|套餐/ });
    await expect(pricingHeading).toBeVisible();

    console.log('✅ iPad layout verified');
  });

  // 测试移动端交互 - 点击 AI 风格
  test('mobile interaction - select AI style', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 点击 GHIBLI 风格
    await page.getByRole('button', { name: /GHIBLI/i }).click();

    // 验证按钮仍然可见
    const ghibliButton = page.getByRole('button', { name: /GHIBLI/i });
    await expect(ghibliButton).toBeVisible();

    console.log('✅ AI style selection works on mobile');
  });

  // 测试移动端交互 - 语言切换
  test('mobile interaction - language toggle', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 切换到英文
    await page.getByRole('button', { name: /Toggle language/i }).click();
    await page.getByText('English').click();

    // 验证英文显示
    await expect(page.getByText('Upload your image')).toBeVisible({ timeout: 10000 });

    // 切换回中文
    await page.getByRole('button', { name: /Toggle language/i }).click();
    await page.getByText('简体中文').click();

    // 验证中文显示
    await expect(page.getByText('上传你的图片')).toBeVisible();

    console.log('✅ Language toggle works on mobile');
  });

  // 测试移动端交互 - 主题切换
  test('mobile interaction - theme toggle', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 点击主题切换
    await page.getByRole('button', { name: /Toggle theme/i }).click();

    // 验证主题切换成功（页面仍正常显示）
    await expect(page.getByText('MakeMeme')).toBeVisible();

    console.log('✅ Theme toggle works on mobile');
  });

  // 测试移动端交互 - 滚动到定价区域
  test('mobile interaction - scroll to pricing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 点击导航中的价格链接
    const pricingLink = page.locator('button').filter({ hasText: /价格|Pricing/i });
    await pricingLink.click();

    // 等待滚动
    await page.waitForTimeout(1000);

    // 验证定价区域可见
    const pricingSection = page.locator('h2').filter({ hasText: /套餐|pricing/i });
    await expect(pricingSection).toBeVisible();

    console.log('✅ Scroll to pricing works on mobile');
  });

  // 测试登录按钮在移动端
  test('mobile login button visible', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 验证登录或用户头像存在
    const loginButton = page.getByRole('link').filter({ hasText: /登录|Sign In/i });
    await expect(loginButton).toBeVisible();

    console.log('✅ Login button visible on mobile');
  });

  // 测试上传区域在移动端
  test('mobile upload area', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 验证上传区域可见（英文或中文）
    const uploadArea = page.locator('p').filter({ hasText: /click|点击|拖拽|drag/i });
    await expect(uploadArea.first()).toBeVisible();

    // 验证支持格式文本
    const formatText = page.locator('p').filter({ hasText: /PNG|JPG|WEBP|5MB/ });
    await expect(formatText).toBeVisible();

    console.log('✅ Upload area visible on mobile');
  });

  // 测试生成按钮在移动端
  test('mobile generate button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    // 滚动到生成区域
    const generateSection = page.locator('h3').filter({ hasText: /Generate|生成梗图/i });
    await generateSection.scrollIntoViewIfNeeded();

    // 验证生成按钮
    const generateBtn = page.getByRole('button', { name: /Generate|立即生成梗图/i });
    await expect(generateBtn).toBeVisible();

    console.log('✅ Generate button visible on mobile');
  });
});
