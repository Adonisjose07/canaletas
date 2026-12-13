import React, { useState } from 'react';
import { ProductType, generateUuidV7 } from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type {
  AttributeEntity,
  AttributeValueEntity,
  CategoryEntity,
  ProductAttributeValueEntity,
  ProductEntity,
} from '../services/db/types.js';

export const CatalogPage: React.FC = () => {
  const { repo, data, refreshLocalData, setBannerMessage } = useApp();
  const [tab, setTab] = useState<'products' | 'categories' | 'attributes' | 'media'>('products');

  // Product form
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState(data.categories[0]?.id ?? '');
  const [prodPrice, setProdPrice] = useState('0');
  const [prodSort, setProdSort] = useState('10');
  const [isDecimal, setIsDecimal] = useState(false);
  const [isGutterFeet, setIsGutterFeet] = useState(false);
  const [copperRequest, setCopperRequest] = useState(false);

  // Category form
  const [catName, setCatName] = useState('');
  const [catSort, setCatSort] = useState('1');

  // Attribute Value form
  const [attrId, setAttrId] = useState(data.attributes[0]?.id ?? '');
  const [attrValName, setAttrValName] = useState('');
  const [attrDelta, setAttrDelta] = useState('0');
  const [attrExtraTag, setAttrExtraTag] = useState('');

  // Product-Attribute link form
  const [pavProdId, setPavProdId] = useState(data.products[0]?.id ?? '');
  const [pavValId, setPavValId] = useState(data.attributeValues[0]?.id ?? '');
  const [pavPriceDelta, setPavPriceDelta] = useState('0');

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = `${prodName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    await repo.saveEntityLocalAndEnqueue<ProductEntity>(
      'products',
      {
        id: generateUuidV7(),
        name: prodName,
        sku: prodSku || null,
        categoryId: prodCategoryId || null,
        productType: ProductType.PHYSICAL,
        slug,
        isActive: true,
        basePrice: Number(prodPrice),
        description: prodName,
        sortOrder: Number(prodSort),
        isDecimal,
        isGutterFeet,
        copperRequest,
        metadata: null,
      },
      true,
    );
    setProdName('');
    setProdSku('');
    await refreshLocalData();
    setBannerMessage('Producto agregado localmente y encolado en sync_outbox.');
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    await repo.saveEntityLocalAndEnqueue<CategoryEntity>(
      'categories',
      {
        id: generateUuidV7(),
        name: catName,
        slug: `${catName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
        sortOrder: Number(catSort),
        bannerStorageKey: null,
        description: null,
      },
      true,
    );
    setCatName('');
    await refreshLocalData();
    setBannerMessage('Categoría guardada en SQLite.');
  };

  const handleCreateAttrValue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attrId) return;
    await repo.saveEntityLocalAndEnqueue<AttributeValueEntity>(
      'attribute_values',
      {
        id: generateUuidV7(),
        attributeId: attrId,
        name: attrValName,
        defaultPriceDelta: Number(attrDelta),
        extraTag: attrExtraTag || null,
        sortOrder: data.attributeValues.length + 1,
        isActive: true,
      },
      true,
    );
    setAttrValName('');
    await refreshLocalData();
    setBannerMessage('Opción de atributo agregada.');
  };

  const handleLinkPav = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pavProdId || !pavValId) return;
    await repo.saveEntityLocalAndEnqueue<ProductAttributeValueEntity>(
      'product_attribute_values',
      {
        id: generateUuidV7(),
        productId: pavProdId,
        attributeValueId: pavValId,
        priceDelta: Number(pavPriceDelta),
      },
      true,
    );
    await refreshLocalData();
    setBannerMessage('Variante vinculada al producto.');
  };

  return (
    <div>
      <div className="page-header">
        <h1>Catálogo, Atributos y Multimedia</h1>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'products' ? 'active' : ''}`} onClick={() => setTab('products')}>
          Productos ({data.products.length})
        </button>
        <button className={`tab-btn ${tab === 'categories' ? 'active' : ''}`} onClick={() => setTab('categories')}>
          Categorías ({data.categories.length})
        </button>
        <button className={`tab-btn ${tab === 'attributes' ? 'active' : ''}`} onClick={() => setTab('attributes')}>
          Atributos & Variantes ({data.attributeValues.length})
        </button>
        <button className={`tab-btn ${tab === 'media' ? 'active' : ''}`} onClick={() => setTab('media')}>
          Galería / Media ({data.productMedia.length})
        </button>
      </div>

      {tab === 'products' && (
        <>
          <form className="card" onSubmit={(e) => void handleCreateProduct(e)}>
            <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Nuevo Producto</h2>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>Nombre *</label>
                <input required value={prodName} onChange={(e) => setProdName(e.target.value)} />
              </div>
              <div className="field">
                <label>SKU</label>
                <input value={prodSku} onChange={(e) => setProdSku(e.target.value)} />
              </div>
              <div className="field">
                <label>Categoría</label>
                <select value={prodCategoryId} onChange={(e) => setProdCategoryId(e.target.value)}>
                  <option value="">Sin categoría</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Precio Base ($)</label>
                <input type="number" step="0.01" required value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} />
              </div>
              <div className="field">
                <label>Sort Order</label>
                <input type="number" value={prodSort} onChange={(e) => setProdSort(e.target.value)} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 12 }}>
              <label><input type="checkbox" checked={isDecimal} onChange={(e) => setIsDecimal(e.target.checked)} /> Permite Decimales</label>
              <label><input type="checkbox" checked={isGutterFeet} onChange={(e) => setIsGutterFeet(e.target.checked)} /> Gutter Feet (Col A Excel)</label>
              <label><input type="checkbox" checked={copperRequest} onChange={(e) => setCopperRequest(e.target.checked)} /> Copper Request</label>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">Crear Producto</button>
          </form>

          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sort</th>
                  <th>Nombre</th>
                  <th>SKU</th>
                  <th>Precio Base</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {data.products.map((p) => (
                  <tr key={p.id}>
                    <td>{p.sortOrder ?? '-'}</td>
                    <td><strong>{p.name}</strong></td>
                    <td>{p.sku ?? '-'}</td>
                    <td>${Number(p.basePrice).toFixed(2)}</td>
                    <td>
                      {p.isGutterFeet && <span className="badge badge-blue" style={{ marginRight: 4 }}>GutterFeet</span>}
                      {p.isDecimal && <span className="badge badge-gray" style={{ marginRight: 4 }}>Decimal</span>}
                      {p.copperRequest && <span className="badge badge-amber">Copper</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'categories' && (
        <>
          <form className="card" onSubmit={(e) => void handleCreateCategory(e)}>
            <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Nueva Categoría</h2>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>Nombre *</label>
                <input required value={catName} onChange={(e) => setCatName(e.target.value)} />
              </div>
              <div className="field">
                <label>Sort Order</label>
                <input type="number" value={catSort} onChange={(e) => setCatSort(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">Crear Categoría</button>
          </form>

          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Sort</th><th>Nombre</th><th>Slug</th></tr>
              </thead>
              <tbody>
                {data.categories.map((c) => (
                  <tr key={c.id}><td>{c.sortOrder}</td><td><strong>{c.name}</strong></td><td><code>{c.slug}</code></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'attributes' && (
        <>
          <div className="form-grid">
            <form className="card" onSubmit={(e) => void handleCreateAttrValue(e)}>
              <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Nuevo Valor de Atributo</h2>
              <div className="field" style={{ marginBottom: 8 }}>
                <label>Atributo</label>
                <select value={attrId} onChange={(e) => setAttrId(e.target.value)}>
                  {data.attributes.map((a: AttributeEntity) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.code})</option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <label>Nombre Valor *</label>
                <input required value={attrValName} onChange={(e) => setAttrValName(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <label>Price Delta Base ($)</label>
                <input type="number" step="0.01" value={attrDelta} onChange={(e) => setAttrDelta(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Extra Tag (ej: oversize)</label>
                <input value={attrExtraTag} onChange={(e) => setAttrExtraTag(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">Agregar Valor</button>
            </form>

            <form className="card" onSubmit={(e) => void handleLinkPav(e)}>
              <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Vincular Atributo a Producto</h2>
              <div className="field" style={{ marginBottom: 8 }}>
                <label>Producto</label>
                <select value={pavProdId} onChange={(e) => setPavProdId(e.target.value)}>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <label>Valor de Atributo</label>
                <select value={pavValId} onChange={(e) => setPavValId(e.target.value)}>
                  {data.attributeValues.map((v) => (
                    <option key={v.id} value={v.id}>{v.name} {v.extraTag ? `[${v.extraTag}]` : ''}</option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Price Delta en Producto ($)</label>
                <input type="number" step="0.01" value={pavPriceDelta} onChange={(e) => setPavPriceDelta(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">Vincular Variante</button>
            </form>
          </div>

          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Producto</th><th>Valor</th><th>Price Delta</th></tr>
              </thead>
              <tbody>
                {data.productAttributeValues.map((pav) => {
                  const p = data.products.find((x) => x.id === pav.productId);
                  const v = data.attributeValues.find((x) => x.id === pav.attributeValueId);
                  return (
                    <tr key={pav.id}>
                      <td>{p?.name ?? pav.productId}</td>
                      <td>{v?.name ?? pav.attributeValueId} {v?.extraTag ? <span className="badge badge-amber">{v.extraTag}</span> : null}</td>
                      <td>+${Number(pav.priceDelta).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'media' && (
        <div className="card">
          <div className="alert alert-info">
            Las imágenes huérfanas heredadas del sistema anterior se conservan con <code>isOrphanedProduct</code> o <code>isOrphanedAttribute</code> para trazabilidad sin pérdida de datos.
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Archivo</th><th>Kind</th><th>Storage Key</th><th>Flags</th></tr>
              </thead>
              <tbody>
                {data.productMedia.length === 0 ? (
                  <tr><td colSpan={4} style={{ color: '#64748b' }}>Sin registros de multimedia locales todavía.</td></tr>
                ) : (
                  data.productMedia.map((m) => (
                    <tr key={m.id}>
                      <td>{m.fileName}</td>
                      <td>{m.mediaKind}</td>
                      <td><code>{m.storageKey}</code></td>
                      <td>{m.isOrphanedProduct ? 'OrphanProd ' : ''}{m.isOrphanedAttribute ? 'OrphanAttr' : ''}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
