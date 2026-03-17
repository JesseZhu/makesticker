-- 1. 创建 profiles 表 (扩展 auth.users)
CREATE TABLE public.profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  email TEXT UNIQUE,
  credits INTEGER DEFAULT 5 NOT NULL, -- 初始赠送 5 个积分
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. 创建 memes 表 (存储梗图生成记录)
CREATE TABLE public.memes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  original_url TEXT,
  style TEXT NOT NULL,
  prompt TEXT,
  captions JSONB, -- 存储 {top: "...", bottom: "..."}
  generated_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. 创建 transactions 表 (记录积分变动流水)
CREATE TABLE public.transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  amount DECIMAL(10, 2), -- 金额 (如果是充值)
  credit_change INTEGER NOT NULL, -- 积分变动值 (e.g., -1 或 +50)
  status TEXT DEFAULT 'success',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. 开启行级安全策略 (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- 5. 创建 RLS 策略
-- Profiles: 用户只能查看和修改自己的档案
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);

-- Memes: 用户只能查看和管理自己的梗图
CREATE POLICY "Users can view own memes" ON public.memes FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own memes" ON public.memes FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Transactions: 用户只能查看自己的流水
CREATE POLICY "Users can view own transactions" ON public.transactions FOR SELECT USING (auth.uid() = user_id);

-- 6. 创建触发器：新用户注册时自动创建 profile 并赋予初始积分
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, credits)
  VALUES (new.id, new.email, 5);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 7. 辅助函数：扣除积分 (用于 API 调用)
CREATE OR REPLACE FUNCTION public.deduct_credits(user_uuid UUID, amount INTEGER)
RETURNS VOID AS $$
BEGIN
  UPDATE public.profiles
  SET credits = credits - amount
  WHERE id = user_uuid AND credits >= amount;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;
END;
$$ LANGUAGE plpgsql;
