import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getTransactionsAction } from "@/app/actions/user-actions";
import { ProfileContent } from "./profile-content";

export default async function ProfilePage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // 并行获取：memes + transactions + profile
  const [{ data: memes }, { data: profile }, transactions] = await Promise.all([
    supabase
      .from("memes")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single(),
    getTransactionsAction(0, 10),
  ]);

  return (
    <ProfileContent
      user={{ id: user.id, email: user.email || "" }}
      profile={profile}
      memes={memes || []}
      initialTransactions={transactions || []}
    />
  );
}
