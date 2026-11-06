import { useEffect, useState } from 'react'
import { Pencil, Plus, Save, Trash2 } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { getProducts, removeMenuItem, saveMenuItem, setProductStock } from '../services/localDb'
import { money } from '../utils/format'

const blankItem = { name: '', category: 'Pastry Bread', price: '', stock: '' }

export default function InventoryPage() {
  const { user } = useAuth()
  const isAdmin = user.role === 'admin'
  const [products, setProducts] = useState([])
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(blankItem)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const categories = ['Pastry Bread', 'Cinnamon Roll', 'Ensaymada w/ Filling', 'Savory Breads', 'Pie', 'Loaf']

  async function refresh() {
    setLoading(true)
    try { setProducts(await getProducts()) } catch (e) { setError(e.message) } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [])

  function startEdit(product) {
    setEditing(product.id)
    setForm({
      name: product.name,
      category: product.category,
      price: String(product.price),
      stock: product.stock === null ? '' : String(product.stock),
    })
    setError('')
    setMessage('')
  }

  function startNew() {
    if (!isAdmin) return
    setEditing('new')
    setForm(blankItem)
    setError('')
    setMessage('')
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    try {
      if (isAdmin) {
        const price = Number(form.price)
        if (!form.name.trim() || !Number.isFinite(price) || price < 0) {
          setError('Enter an item name and a valid price.')
          return
        }
        const changed = await saveMenuItem({
          id: editing === 'new' ? newId() : editing,
          name: form.name.trim(),
          category: form.category,
          price,
        }, user)
        setMessage(changed ? 'Menu item saved. Staff will be notified of the change.' : 'No menu details changed.')
      } else {
        const stock = form.stock.trim() === '' ? null : Number(form.stock)
        if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
          setError('Enter a whole-number stock count or leave it blank for untracked stock.')
          return
        }
        await setProductStock(editing, stock, user)
        setMessage('Stock count saved.')
      }
      setEditing(null)
      await refresh()
    } catch (saveError) { setError(saveError.message || 'Could not save this item.') }
  }

  function newId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  }

  async function deleteItem(product) {
    if (!isAdmin) return
    if (!window.confirm(`Delete ${product.name}? This cannot be undone. Past sales will remain in reports.`)) return
    setError('')
    try {
      await removeMenuItem(product.id, user)
      setMessage(`${product.name} deleted. Staff will be notified.`)
      if (editing === product.id) setEditing(null)
      await refresh()
    } catch (deleteError) { setError(deleteError.message || 'Could not delete this item.') }
  }

  return (
    <div className="content-page">
      <div className="page-heading"><div><p className="eyebrow">{isAdmin ? 'MENU MANAGEMENT' : 'DAILY INVENTORY'}</p><h1>{isAdmin ? 'Menu items' : 'Prices and stock'}</h1><p className="muted">{isAdmin ? 'Edit menu names, categories, and prices. Staff manage the daily stock counts.' : 'Update today’s stock counts. Menu names, categories, and prices are managed by the admin.'}</p></div>{isAdmin && <button className="button button-primary" type="button" onClick={startNew}><Plus size={19} /> Add item</button>}</div>
      {message && <div className="success-banner" role="status">{message}</div>}
      {error && <div className="error-banner" role="alert">{error}</div>}
      {editing && <form className="panel edit-form" onSubmit={submit}>
        <div className="panel-title"><h2>{editing === 'new' ? 'Add an item' : 'Edit item'}</h2><button className="text-button" type="button" onClick={() => setEditing(null)}>Cancel</button></div>
        <div className="edit-grid">
          {isAdmin ? <>
            <label>Item name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
            <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{categories.map((name) => <option key={name}>{name}</option>)}</select></label>
            <label>Price (₱)<input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
          </> : <label>Stock available today <small className="hint">Leave blank to mark this item untracked</small><input type="number" min="0" step="1" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder="Not tracked" /></label>}
        </div>
        <button className="button button-primary" type="submit"><Save size={18} /> {isAdmin ? 'Save menu item' : 'Save stock count'}</button>
      </form>}
      <section className="panel inventory-panel">
        <div className="panel-title"><h2>Menu items</h2><span>{products.length} items</span></div>
        {loading ? <div className="empty-state">Loading menu…</div> : products.length === 0 ? <div className="empty-state">No items yet. Add your first menu item.</div> :
          <div className="inventory-list">{[...products].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)).map((product) => <article className="inventory-row" key={product.id}>
            <div className="inventory-info"><span className="category-label">{product.category}</span><strong>{product.name}</strong><span>{money(product.price)} <span className="inventory-divider">·</span> {product.stock === null ? 'Stock not tracked' : `${product.stock} left today`}</span></div>
            <div className="inventory-actions"><button className="icon-button" aria-label={isAdmin ? `Edit ${product.name}` : `Update stock for ${product.name}`} onClick={() => startEdit(product)}><Pencil size={18} /></button>{isAdmin && <button className="icon-button danger-icon" aria-label={`Delete ${product.name}`} onClick={() => deleteItem(product)}><Trash2 size={18} /></button>}</div>
          </article>)}</div>}
      </section>
    </div>
  )
}
