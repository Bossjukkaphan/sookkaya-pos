import { todayInShopTz } from "@/lib/datetime"
import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { TherapistsTab } from "./therapists-tab"
import { StaffTab } from "./staff-tab"
import { ServicesTab } from "./services-tab"
import { UsersTab } from "./users-tab"
import { GeneralTab } from "./general-tab"
import { CostTypesTab } from "./cost-types-tab"
import { PromotionsTab } from "./promotions-tab"
import { RewardsTab } from "./rewards-tab"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export const metadata = { title: "ตั้งค่า · สุขกายา POS" }

export default async function SettingsPage() {
  const supabase = await createClient()

  // อ่านสิทธิ์ตัวเองต้องกรอง id เอง (ดู getMyProfile) — .single() บน profiles พังเมื่อเป็น admin
  const profile = await getMyProfile()

  const [
    { data: therapists },
    { data: staff },
    { data: services },
    { data: staffPay },
    { data: settingsRows },
    { data: allowed },
    { data: profiles },
    { data: categoryTypes },
    { data: recentExpenses },
    { data: promotions },
    { data: unmatchedRows },
    { data: aliasRows },
    { data: rewards },
    { data: rewardServices },
  ] = await Promise.all([
    supabase.from("therapists").select("id, name, status").order("name"),
    supabase
      .from("staff_members")
      .select(
        "id, name, role, is_active, is_part_time, started_on, confirmed_on, therapist_id, shares_package_pool"
      )
      .order("name"),
    supabase
      .from("services")
      .select("id, name, price, commission, is_active")
      .order("name"),
    supabase.from("staff_pay").select("staff_id, base_salary"),
    supabase.from("settings").select("key, value"),
    supabase.from("allowed_users").select("email, role, full_name").order("email"),
    supabase.from("profiles").select("email"),
    supabase.from("expense_category_types").select("category, cost_type").order("category"),
    supabase
      .from("expenses")
      .select("id, expense_date, item, category, amount, cost_type")
      .order("expense_date", { ascending: false })
      .limit(60),
    supabase
      .from("promotions")
      .select("id, name, kind, is_active, discount_pct")
      .order("name"),
    supabase
      .from("v_promo_unmatched")
      .select("raw_key, sample_text, uses")
      .order("uses", { ascending: false }),
    supabase
      .from("promotion_aliases")
      .select("raw_key, sample_text, promotion_id")
      .order("raw_key"),
    supabase
      .from("point_rewards")
      .select("id, name, service_id, points_cost, is_active")
      .order("sort")
      .order("points_cost"),
    supabase
      .from("services")
      .select("id, name, price, duration_min")
      .eq("is_active", true)
      .order("name"),
  ])

  const role = profile?.role ?? "staff"
  const isAdmin = role === "admin"
  const canEditCatalog = role === "admin" || role === "manager"

  // เงินเดือนมาคนละ query เพราะ staff_pay มี RLS ของตัวเอง — อ่านไม่ได้ก็ยังเรนเดอร์รายชื่อได้
  const payById = new Map((staffPay ?? []).map((p) => [p.staff_id, p.base_salary]))
  const staffWithPay = (staff ?? []).map((s) => ({
    ...s,
    base_salary: payById.get(s.id) ?? null,
  }))

  const settings = Object.fromEntries(
    (settingsRows ?? []).map((s) => [s.key, s.value ?? ""])
  )

  // view คืนค่า nullable ตามธรรมชาติของ view ใน Postgres แต่ทุกแถวมีค่าจริงเสมอ
  const unmatched = (unmatchedRows ?? []).map((r) => ({
    raw_key: r.raw_key ?? "",
    sample_text: r.sample_text ?? "",
    uses: Number(r.uses ?? 0),
  }))

  const aliases = (aliasRows ?? []).map((a) => ({
    raw_key: a.raw_key,
    sample_text: a.sample_text ?? a.raw_key,
    promotion_id: a.promotion_id,
  }))

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">ตั้งค่า</h1>

      <Tabs defaultValue="staff">
        <TabsList className="w-full">
          {/* คนในทีมมาก่อน เพราะเป็นที่เดียวที่เพิ่มคนใหม่ได้ครบทุกบทบาท
              แท็บหมอนวดเหลือไว้แก้ชื่อ/สถานะหมอที่มีอยู่แล้วเท่านั้น */}
          <TabsTrigger value="staff" className="flex-1">
            คนในทีม
          </TabsTrigger>
          <TabsTrigger value="therapists" className="flex-1">
            หมอนวด
          </TabsTrigger>
          <TabsTrigger value="services" className="flex-1">
            เมนู
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="users" className="flex-1">
              ผู้ใช้
            </TabsTrigger>
          )}
          {canEditCatalog && (
            <TabsTrigger value="cost-types" className="flex-1">
              ต้นทุน
            </TabsTrigger>
          )}
          {canEditCatalog && (
            <TabsTrigger value="promotions" className="flex-1">
              โปรฯ
            </TabsTrigger>
          )}
          {canEditCatalog && (
            <TabsTrigger value="rewards" className="flex-1">
              แต้ม
            </TabsTrigger>
          )}
          <TabsTrigger value="general" className="flex-1">
            ทั่วไป
          </TabsTrigger>
        </TabsList>

        <TabsContent value="therapists" className="pt-4">
          <TherapistsTab
            therapists={therapists ?? []}
            canEdit={canEditCatalog}
          />
        </TabsContent>

        <TabsContent value="staff" className="pt-4">
          <StaffTab
            staff={staffWithPay}
            canEdit={canEditCatalog}
            canEditSalary={isAdmin}
            today={todayInShopTz()}
          />
        </TabsContent>

        <TabsContent value="services" className="pt-4">
          <ServicesTab services={services ?? []} canEdit={canEditCatalog} />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="users" className="pt-4">
            <UsersTab
              allowed={allowed ?? []}
              registered={(profiles ?? [])
                .map((p) => p.email?.toLowerCase())
                .filter((e): e is string => Boolean(e))}
              myEmail={profile?.email ?? null}
            />
          </TabsContent>
        )}

        {canEditCatalog && (
          <TabsContent value="cost-types" className="pt-4">
            <CostTypesTab
              categoryTypes={categoryTypes ?? []}
              expenses={recentExpenses ?? []}
            />
          </TabsContent>
        )}

        {canEditCatalog && (
          <TabsContent value="promotions" className="pt-4">
            <PromotionsTab
              promotions={promotions ?? []}
              unmatched={unmatched}
              aliases={aliases}
            />
          </TabsContent>
        )}

        {canEditCatalog && (
          <TabsContent value="rewards" className="pt-4">
            <RewardsTab rewards={rewards ?? []} services={rewardServices ?? []} />
          </TabsContent>
        )}

        <TabsContent value="general" className="pt-4">
          <GeneralTab settings={settings} canEdit={isAdmin} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
