import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList } from 'lucide-react'
import { getDailyStock, getDaySession, getProducts, getTransactions } from '../services/localDb'
import { formatTime, money, today } from '../utils/format'

export default function AdminPage() {
  const [data, setData] = useState({ session: null, sales: [], products: [], stock: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updatedAt, setUpdatedAt] = useState(null)

  useEffect(() => {
    let active = true
    let refreshing = false
    async function refresh() {
      if (refreshing) return
      refreshing = true
      try {
        const date = today()
        const [session, transactions, products, stock] = await Promise.all([
          getDaySession(date), getTransactions(date), getProducts(), getDailyStock(date),
        ])
        if (!active) return
        setData({
          session: session || null,
          sales: transactions.filter((sale) => sale.date === date && !sale.voided)
            .sort((a, b) => b.time.localeCompare(a.time)),
          products,
          stock,
        })
        setUpdatedAt(new Date())
        setError('')
      } catch (loadError) {
        if (active) setError(loadError.message || 'Could not load the live admin view.')
      } finally {
        refreshing = false
        if (active) setLoading(false)
      }
    }
    refresh()
    const timer = window.setInterval(refresh, 3000)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const regularSales = data.sales.filter((sale) => sale.type === 'Regular')
  const totalPaid = regularSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0)
  const stockMap = new Map(data.stock.map((item) => [item.product_id, item]))
  const breadLeft = data.stock.reduce((sum, item) => sum + Number(item.stock_left || 0), 0)
  const typesLeft = data.stock.filter((item) => item.stock_left > 0).length

  return (
    <div className="content-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ADMIN OVERVIEW</p>
          <h1>Live daily report</h1>
          <p className="muted">{new Date(`${today()}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
          <p className="muted live-update" aria-live="polite">
            Read-only · refreshes every 3 seconds{updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}
          </p>
        </div>
        <span className={`status-chip ${data.session?.status === 'open' ? 'status-open' : data.session?.status === 'closed' ? 'status-closed' : ''}`}>
          {data.session?.status === 'open' ? 'Day is open' : data.session?.status === 'closed' ? 'Day ended' : 'Not started'}
        </span>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading ? <div className="panel empty-state">Loading live report…</div> : <>
        <section className="summary-grid admin-summary-grid" aria-label="Today’s sales and stock summary">
          <SummaryCard label="Total paid sales" value={money(totalPaid)} detail={`${regularSales.length} paid sales`} />
          <SummaryCard label="Customer orders" value={String(data.sales.length)} detail="Includes promotional and receivable" />
          <SummaryCard label="Total bread left" value={`${breadLeft} pcs`} detail={`${data.stock.length} stock-counted items`} />
          <SummaryCard label="Bread types available" value={String(typesLeft)} detail="Counted types with stock remaining" />
        </section>
        <section className="panel report-table-panel">
          <div className="panel-title">
            <div><h2>Stock left today</h2><p className="muted">View only. Staff update counts and record sales.</p></div>
            <span>{data.products.length} menu items</span>
          </div>
          <div className="opening-stock-list">
            {data.products.map((product) => {
              const record = stockMap.get(product.id)
              const left = record?.stock_left
              return <div className="opening-stock-row" key={product.id}>
                <span><strong>{product.name}</strong><small>{product.category} · {money(product.price)}</small></span>
                <span className={left === 0 ? 'stock-count sold-out' : 'stock-count'}>{left === undefined ? 'Not counted today' : `${left} pcs left`}</span>
              </div>
            })}
            {!data.products.length && <div className="empty-state">No menu items yet.</div>}
          </div>
        </section>
        <section className="panel report-table-panel">
          <div className="panel-title"><div><h2>Today’s sales</h2><p className="muted">Sales shown here cannot be edited from the admin account.</p></div><span>{data.sales.length} recorded</span></div>
          {!data.sales.length ? <div className="empty-state">No sales recorded today.</div> :
            <div className="table-scroll"><table><thead><tr><th>Time</th><th>Staff</th><th>Type &amp; items</th><th>Total</th><th>Payment / details</th></tr></thead><tbody>
              {data.sales.map((sale) => <tr key={sale.id}>
                <td>{formatTime(sale.time)}</td>
                <td>{sale.staff}</td>
                <td><strong>{sale.type}</strong><small className="cell-sub">{sale.items.map((item) => `${item.name} ×${item.qty}`).join(', ')}</small></td>
                <td>{money(sale.total)}</td>
                <td>{sale.type === 'Regular' ? `${sale.pay_method} · Cash ${money(sale.cash)} · GCash ${money(sale.gcash)}` : sale.taken_by || '—'}</td>
              </tr>)}
            </tbody></table></div>}
        </section>
      </>}
      <Link className="button button-primary admin-report-link" to="/report"><ClipboardList size={18} /> Open date-based report</Link>
    </div>
  )
}

function SummaryCard({ label, value, detail }) {
  return <article className="summary-card"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
}
