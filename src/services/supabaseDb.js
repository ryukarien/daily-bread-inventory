import { supabase } from './supabaseClient'
import { today } from '../utils/format'

function assertClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function explainConnectionError(error) {
  const message = error?.message || ''
  if (error instanceof TypeError || /failed to fetch|networkerror|fetch failed/i.test(message)) {
    return new Error('Could not reach Supabase (the browser reported “Failed to fetch”). Check that VITE_SUPABASE_URL is your project URL and VITE_SUPABASE_ANON_KEY is the matching public key in GitHub Actions Variables, confirm the Supabase project is active, then redeploy. Also check your network or browser extensions. This is a connection/configuration problem, not an incorrect password.')
  }
  return error
}

async function selectAll(buildQuery) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await buildQuery().range(offset, offset + 999)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

function authEmail(username) {
  const normalized = username.trim().toLowerCase().replace(/^@/, '')
  if (!normalized) throw new Error('Enter your username.')
  return `${normalized}@dailybread.local`
}

export async function initializeSupabase() {
  assertClient()
}

export async function authenticateSupabase(username, password) {
  const client = assertClient()
  let data, error
  try {
    ;({ data, error } = await client.auth.signInWithPassword({ email: authEmail(username), password }))
  } catch (requestError) {
    throw explainConnectionError(requestError)
  }
  if (error?.code === 'invalid_credentials') return null
  if (error) throw explainConnectionError(error)
  const result = await client.from('profiles').select('id, username, role').eq('id', data.user.id).single()
  if (result.error) {
    await client.auth.signOut()
    throw new Error(`This login has no staff/admin profile yet. Add its profile in Supabase first. ${result.error.message}`)
  }
  return result.data
}

export async function restoreAccountSupabase() {
  const client = assertClient()
  let data, error
  try {
    ;({ data, error } = await client.auth.getSession())
  } catch (requestError) {
    throw explainConnectionError(requestError)
  }
  if (error) throw explainConnectionError(error)
  if (!data.session) return null
  const result = await client.from('profiles').select('id, username, role')
    .eq('id', data.session.user.id).single()
  if (result.error) {
    await client.auth.signOut()
    throw new Error(`Could not restore the signed-in account: ${result.error.message}`)
  }
  return result.data
}

export async function signOutSupabase() {
  const { error } = await assertClient().auth.signOut()
  if (error) throw new Error(error.message)
}

export async function getProductsSupabase() {
  const { data, error } = await assertClient().from('products').select('*').order('category').order('name')
  if (error) throw new Error(error.message)
  return data.map((product) => ({ ...product, price: Number(product.price) }))
}

export async function saveMenuItemSupabase(product) {
  const { data, error } = await assertClient().rpc('save_menu_item', { p_product: product })
  if (error) throw new Error(error.message)
  return data
}

export async function setProductStockSupabase(productId, stock) {
  const { error } = await assertClient().rpc('set_product_stock', {
    p_product_id: productId,
    p_stock: stock,
    p_date: today(),
  })
  if (error) throw new Error(error.message)
}

export async function getUnreadMenuActivitySupabase(userId) {
  const client = assertClient()
  const { data: activity, error } = await client.from('menu_activity').select('*').order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  if (!activity.length) return []
  const { data: reads, error: readError } = await client.from('menu_activity_reads')
    .select('activity_id').eq('user_id', userId)
  if (readError) throw new Error(readError.message)
  const readIds = new Set(reads.map((read) => read.activity_id))
  return activity.filter((entry) => !readIds.has(entry.id))
}

export async function markMenuActivityReadSupabase(activityId) {
  const { error } = await assertClient().rpc('mark_menu_activity_read', { p_activity_id: activityId })
  if (error) throw new Error(error.message)
}

export async function getDaySessionSupabase(date) {
  const { data, error } = await assertClient().from('day_sessions').select('*').eq('date', date).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function startDaySupabase({ date, opening_cash, stockCounts }) {
  const { error } = await assertClient().rpc('start_shop_day', {
    p_date: date,
    p_opening_cash: opening_cash,
    p_stock_counts: stockCounts,
  })
  if (error) throw new Error(error.message)
}

export async function closeDaySupabase({ date, closing_cash }) {
  const { error } = await assertClient().rpc('close_shop_day', {
    p_date: date,
    p_closing_cash: closing_cash,
  })
  if (error) throw new Error(error.message)
}

export async function getDailyStockSupabase(date) {
  const { data, error } = await assertClient().from('daily_stock').select('*').eq('date', date)
  if (error) throw new Error(error.message)
  return data.map((entry) => ({ ...entry, id: `${entry.date}-${entry.product_id}` }))
}

export async function removeMenuItemSupabase(id) {
  const { error } = await assertClient().rpc('remove_menu_item', { p_product_id: id })
  if (error) throw new Error(error.message)
}

export async function getTransactionsSupabase(date) {
  const client = assertClient()
  const sales = await selectAll(() => {
    let query = client.from('transactions').select('*')
      .order('time', { ascending: false }).order('id', { ascending: true })
    if (date) query = query.eq('date', date)
    return query
  })
  const items = []
  for (let offset = 0; offset < sales.length; offset += 100) {
    const saleIds = sales.slice(offset, offset + 100).map((sale) => sale.id)
    items.push(...await selectAll(() => client.from('transaction_items').select('*')
      .in('transaction_id', saleIds).order('id', { ascending: true })))
  }
  return sales.map((sale) => ({
    ...sale,
    items: items.filter((item) => item.transaction_id === sale.id)
      .map((item) => ({ ...item, price: Number(item.price), price_at_sale: Number(item.price_at_sale) })),
  }))
}

export async function saveSaleSupabase(sale) {
  const { data, error } = await assertClient().rpc('save_sale', { p_sale: sale })
  if (error) throw new Error(error.message)
  return data
}

export async function updateSaleSupabase(saleId, updates) {
  const { error } = await assertClient().rpc('update_sale', {
    p_sale_id: saleId, p_updates: updates, p_today: today(),
  })
  if (error) throw new Error(error.message)
}

export async function voidSaleSupabase(saleId) {
  const { error } = await assertClient().rpc('void_sale', {
    p_sale_id: saleId, p_today: today(),
  })
  if (error) throw new Error(error.message)
}
