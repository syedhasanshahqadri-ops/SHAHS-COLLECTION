/* =====================================================================
   DATABASE ADAPTER (customer site)
   - With real Firebase settings in js/firebase-config.js -> uses Firestore.
   - Without them (PASTE_ still in the file) -> demo mode: products from js/products.js,
     orders kept only in this browser.
   Firestore collections: shahsProducts (read), shahsOrders (create).
   ===================================================================== */
window.DB = (() => {
  const FB = window.SHAHS_FIREBASE || {}, COL = window.SHAHS_COLLECTIONS || { orders: 'shahsOrders', products: 'shahsProducts' };
  const live = !!(window.firebase && FB.apiKey && !String(FB.apiKey).startsWith('PASTE'));
  let fs = null;
  if (live) { try { if (!firebase.apps.length) firebase.initializeApp(FB); fs = firebase.firestore(); } catch (e) { console.error('Firebase could not start', e); } }

  const staticProducts = () => (window.SHAHS_PRODUCTS || []).map(p => ({ ...p }));

  async function getProducts() {
    if (fs) {
      try {
        const snap = await fs.collection(COL.products).get();
        const list = snap.docs.map(d => d.data()).sort((a, b) => (a.sort ?? 1e15) - (b.sort ?? 1e15));
        if (list.length) return list;           // staff panel has saved products
      } catch (e) { console.warn('Could not read products, using the built-in list', e); }
    }
    return staticProducts();
  }

  async function placeOrder(order) {
    if (fs) { await fs.collection(COL.orders).doc(order.id).set(order); return order; }
    try {
      const list = JSON.parse(localStorage.getItem('shahs_orders_demo') || '[]'); list.push(order);
      localStorage.setItem('shahs_orders_demo', JSON.stringify(list));
    } catch (e) {}
    return order;
  }

  return { getProducts, placeOrder, live: !!fs };
})();
